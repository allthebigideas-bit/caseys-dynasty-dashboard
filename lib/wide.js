// Sleeper-wide studies: what a few thousand finished league seasons say about
// winning. The nightly job (scripts/sleeper-wide) turns each league season into
// a compact record with leagueRecord and summarises them with studies; the
// dashboard reads that summary and sets one league beside it with teamStats.
//
// Everything is regular season: record, points for and against, best-possible
// points, pickups and trades, who the commissioners are, last season's standing
// and the draft slot.

export const LEAGUE_TYPES = { 0: 'redraft', 1: 'keeper', 2: 'dynasty' };

const num = (whole, dec) => (Number(whole) || 0) + (Number(dec) || 0) / 100;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (v, d = 3) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

// Position of each item when sorted by cmp, 1 first.
function ranks(items, cmp) {
  const order = items.map((_, i) => i).sort((a, b) => cmp(items[a], items[b]));
  const out = new Array(items.length);
  order.forEach((idx, pos) => { out[idx] = pos + 1; });
  return out;
}

const winPct = (t) => { const g = t.w + t.l + t.t; return g ? (t.w + t.t / 2) / g : 0; };
const byStanding = (a, b) => winPct(b) - winPct(a) || b.pf - a.pf;

// One team's season from a Sleeper roster.
function teamOf(r) {
  const s = r.settings || {};
  return {
    rid: r.roster_id, owner: r.owner_id || null, co: r.co_owners || [],
    w: s.wins || 0, l: s.losses || 0, t: s.ties || 0,
    pf: num(s.fpts, s.fpts_decimal), pa: num(s.fpts_against, s.fpts_against_decimal),
    max: num(s.ppts, s.ppts_decimal),
  };
}

// Pickups (players added off waivers or as free agents) and trades per roster,
// from a league's transactions. Sleeper's own total_moves on a roster is not
// kept up, so the count comes from here.
export function activityOf(transactions) {
  const out = {};
  const at = (rid) => (out[rid] ||= { pickups: 0, trades: 0 });
  for (const t of transactions || []) {
    if (!t || t.status !== 'complete') continue;
    if (t.type === 'trade') for (const rid of t.roster_ids || []) at(rid).trades++;
    else if (t.type === 'waiver' || t.type === 'free_agent') for (const rid of Object.values(t.adds || {})) at(rid).pickups++;
  }
  return out;
}

// Regular-season games can't differ by more than one between teams; when they
// do, the records include playoff games and say nothing clean about the season.
function evenGames(teams) {
  const g = teams.map((t) => t.w + t.l + t.t);
  return Math.min(...g) >= 8 && Math.max(...g) - Math.min(...g) <= 1;
}

// Has the regular season finished? Taken from the league object alone, so the
// job can skip a league in progress before asking for anything else.
export function seasonDone(league) {
  const st = league.settings || {};
  const regEnd = (st.playoff_week_start || 15) - 1;
  return league.status === 'complete' || (st.last_scored_leg || 0) >= regEnd;
}

// Worth a record at all: a head-to-head NFL league of an ordinary size.
export function eligible(league) {
  const st = league.settings || {};
  const n = league.total_rosters;
  return league.sport === 'nfl' && n >= 8 && n <= 14 && st.best_ball !== 1 && LEAGUE_TYPES[st.type] != null;
}

// Draft slot per roster for a finished snake draft of ten rounds or more.
function slots(league, drafts, teams) {
  const d = (drafts || []).find((x) => x.draft_id === league.draft_id) || (drafts || [])[0];
  if (!d || d.status !== 'complete' || d.type !== 'snake' || ((d.settings || {}).rounds || 0) < 10) return {};
  const out = {};
  if (d.slot_to_roster_id) for (const [slot, rid] of Object.entries(d.slot_to_roster_id)) out[rid] = Number(slot);
  else if (d.draft_order) for (const t of teams) if (t.owner && d.draft_order[t.owner]) out[t.rid] = d.draft_order[t.owner];
  return out;
}

// The compact record of one finished league season, or null when the league
// can't be used. Teams are arrays to keep ten thousand of them small:
// [wins, losses, ties, points for, points against, best-possible points,
//  pickups, commissioner, draft slot, last season's standing, trades].
// activity is activityOf the season's transactions.
export function leagueRecord(league, rosters, users, { prevRosters = null, drafts = null, activity = {} } = {}) {
  if (!eligible(league) || !seasonDone(league) || !Array.isArray(rosters) || rosters.length !== league.total_rosters) return null;
  const teams = rosters.map(teamOf);
  if (teams.some((t) => !t.owner) || !evenGames(teams) || !teams.some((t) => t.pf > 0)) return null;
  const st = league.settings || {};
  const commish = new Set((users || []).filter((u) => u.is_owner).map((u) => u.user_id));
  const slot = st.type === 0 ? slots(league, drafts, teams) : {};
  let prev = {};
  if (Array.isArray(prevRosters) && prevRosters.length === teams.length) {
    const pt = prevRosters.map(teamOf);
    if (pt.every((t) => t.owner) && evenGames(pt)) {
      const pr = ranks(pt, byStanding);
      pt.forEach((t, i) => { prev[t.owner] = pr[i]; });
    }
  }
  return {
    id: league.league_id, s: Number(league.season), ty: st.type, n: teams.length, pt: st.playoff_teams || 0,
    t: teams.map((t) => [t.w, t.l, t.t, round(t.pf, 2), round(t.pa, 2), round(t.max, 2), (activity[t.rid] || {}).pickups || 0,
      commish.has(t.owner) || t.co.some((c) => commish.has(c)) ? 1 : 0, slot[t.rid] || 0, prev[t.owner] || 0, (activity[t.rid] || {}).trades || 0]),
  };
}

// Each team of a record with its standing and its ranks inside the league.
export function teamRows(rec) {
  const teams = rec.t.map(([w, l, t, pf, pa, max, pickups, commish, slot, prev, trades]) => ({ w, l, t, pf, pa, max, pickups, commish: !!commish, slot, prev, trades: trades || 0 }));
  const standing = ranks(teams, byStanding);
  const pfRank = ranks(teams, (a, b) => b.pf - a.pf);
  const paRank = ranks(teams, (a, b) => a.pa - b.pa); // 1 = fewest points against, the easiest schedule
  const pickupRank = ranks(teams, (a, b) => b.pickups - a.pickups);
  const hasMax = teams.every((t) => t.max > 0 && t.max >= t.pf * 0.99);
  const effRank = hasMax ? ranks(teams, (a, b) => b.pf / b.max - a.pf / a.max) : null;
  const moved = new Set(teams.map((t) => t.pickups)).size > 1; // all alike: nothing to rank
  return teams.map((t, i) => ({
    ...t, winPct: winPct(t), standing: standing[i], pfRank: pfRank[i], paRank: paRank[i],
    playoff: rec.pt > 0 ? standing[i] <= rec.pt : null, topHalf: standing[i] <= rec.n / 2,
    pickupRank: moved ? pickupRank[i] : null, eff: hasMax ? t.pf / t.max : null, effRank: effRank ? effRank[i] : null,
  }));
}

// Which quarter of the league a rank falls in: 1 = top quarter.
export const quarter = (rank, n) => Math.min(4, Math.ceil((rank / n) * 4));
const third = (rank, n) => Math.min(3, Math.ceil((rank / n) * 3));

function group(rows, extra = () => ({})) {
  return { n: rows.length, winPct: round(mean(rows.map((r) => r.winPct))), topHalf: round(mean(rows.map((r) => (r.topHalf ? 1 : 0)))), ...extra(rows) };
}

// The summary the dashboard shows. Rank-by-rank tables use 12-team leagues,
// where "top half" is the usual six playoff spots.
export function studies(records) {
  const all = [], twelve = [];
  const counts = { leagues: records.length, teams: 0, bySeason: {}, byType: {} };
  for (const rec of records) {
    const rows = teamRows(rec).map((r) => ({ ...r, ty: rec.ty, n: rec.n }));
    counts.teams += rows.length;
    counts.bySeason[rec.s] = (counts.bySeason[rec.s] || 0) + 1;
    counts.byType[LEAGUE_TYPES[rec.ty]] = (counts.byType[LEAGUE_TYPES[rec.ty]] || 0) + 1;
    all.push(...rows);
    if (rec.n === 12) twelve.push(...rows);
  }
  const playoffRows = (rows) => rows.filter((r) => r.playoff != null);
  const withPlayoff = (rows) => ({ playoff: round(mean(playoffRows(rows).map((r) => (r.playoff ? 1 : 0)))) });

  // Commissioners against everyone else.
  const commish = ['Commissioners', 'Everyone else'].map((label, i) => {
    const rows = all.filter((r) => r.commish === (i === 0));
    return { label, ...group(rows, (x) => ({ ...withPlayoff(x), pickups: round(mean(x.map((r) => r.pickups)), 1), trades: round(mean(x.map((r) => r.trades)), 1), eff: round(mean(x.filter((r) => r.eff != null).map((r) => r.eff))) })) };
  });

  // Pickups: the most active quarter of each league against the least.
  const active = all.filter((r) => r.pickupRank != null);
  const activity = [1, 2, 3, 4].map((q) => {
    const rows = active.filter((r) => quarter(r.pickupRank, r.n) === q);
    return { label: ['Most active quarter', 'Second quarter', 'Third quarter', 'Least active quarter'][q - 1], ...group(rows, (x) => ({ ...withPlayoff(x), pickups: round(mean(x.map((r) => r.pickups)), 1) })) };
  });

  // Lineups: share of the best-possible points a team actually scored.
  const withEff = all.filter((r) => r.effRank != null);
  const lineups = [1, 2, 3, 4].map((q) => {
    const rows = withEff.filter((r) => quarter(r.effRank, r.n) === q);
    return { label: ['Best lineup setters', 'Second quarter', 'Third quarter', 'Worst lineup setters'][q - 1], ...group(rows, (x) => ({ ...withPlayoff(x), eff: round(mean(x.map((r) => r.eff))) })) };
  });

  // Schedule: how far the standings drift from the scoring table.
  const byPf = Array.from({ length: 12 }, (_, i) => ({ rank: i + 1, ...group(twelve.filter((r) => r.pfRank === i + 1)) }));
  const expect = Object.fromEntries(byPf.map((g) => [g.rank, g.winPct || 0]));
  const games = 14; // the effect is stated for a 14-game season, whatever each league played
  const bySchedule = [1, 2, 3].map((q) => {
    const rows = twelve.filter((r) => third(r.paRank, 12) === q);
    return { label: ['Easiest third of schedules', 'Middle third', 'Hardest third'][q - 1], n: rows.length, wins: round(mean(rows.map((r) => (r.winPct - expect[r.pfRank]) * games)), 2) };
  });
  const top6 = twelve.filter((r) => r.pfRank <= 6), bottom6 = twelve.filter((r) => r.pfRank > 6);
  const schedule = {
    byPf, bySchedule, games,
    topScorersOut: round(mean(top6.map((r) => (r.topHalf ? 0 : 1)))),
    lowScorersIn: round(mean(bottom6.map((r) => (r.topHalf ? 1 : 0)))),
  };

  // Last season's standing against this season, dynasty and redraft apart.
  const nextYear = {};
  for (const [key, types] of [['dynasty', [2]], ['redraft', [0]]]) {
    const rows = twelve.filter((r) => types.includes(r.ty) && r.prev);
    nextYear[key] = Array.from({ length: 12 }, (_, i) => ({ rank: i + 1, ...group(rows.filter((r) => r.prev === i + 1)) }));
  }

  // Draft slot in redraft snake drafts.
  const drafted = twelve.filter((r) => r.ty === 0 && r.slot >= 1 && r.slot <= 12);
  const draftSlot = Array.from({ length: 12 }, (_, i) => ({ slot: i + 1, ...group(drafted.filter((r) => r.slot === i + 1)) }));

  return { counts, commish, activity, lineups, schedule, nextYear, draftSlot };
}

// One league set beside the sample: every team's standing, scoring rank,
// schedule rank, pickups, trades and lineup efficiency, from the dashboard's
// own data. The league need not be finished.
export function teamStats(league, rosters, users, prevRosters = null, transactions = null) {
  const teams = (rosters || []).map(teamOf);
  const commish = new Set((users || []).filter((u) => u.is_owner).map((u) => u.user_id));
  const prev = {};
  if (Array.isArray(prevRosters) && prevRosters.length) {
    const pt = prevRosters.map(teamOf);
    const pr = ranks(pt, byStanding);
    pt.forEach((t, i) => { if (t.owner) prev[t.owner] = pr[i]; });
  }
  const st = (league && league.settings) || {};
  const act = activityOf(transactions);
  const rec = { n: teams.length, pt: st.playoff_teams || 0, t: teams.map((t) => [t.w, t.l, t.t, t.pf, t.pa, t.max, (act[t.rid] || {}).pickups || 0, commish.has(t.owner) || t.co.some((c) => commish.has(c)) ? 1 : 0, 0, prev[t.owner] || 0, (act[t.rid] || {}).trades || 0]) };
  return teamRows(rec).map((r, i) => ({ ...r, rid: teams[i].rid }));
}
