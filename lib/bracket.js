// Projected playoff bracket: the projected seeds played out many times.
//
// seeds: rids in seed order (index 0 = 1st seed), already cut to the playoff teams.
// winP(a, b): chance team a beats team b in one game.
// reseed: true when the league re-seeds each round (top seed left plays the lowest),
// false for a fixed bracket (Sleeper's default: 1 plays the winner of 4 v 5).
//
// Returns the bracket size, its rounds (each a list of matches, each with the chance of
// every team appearing on side a or side b), and each team's chance to reach every round
// and to win the title.

// Standard bracket order for size P (a power of two): 1, P, P/2+... so 1 and 2 meet last.
export function bracketOrder(P) {
  let o = [1, 2];
  while (o.length < P) { const n = o.length * 2 + 1; o = o.flatMap((s) => [s, n - s]); }
  return o;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function projectBracket(seeds, winP, { reseed = false, runs = 4000, seed = 7 } = {}) {
  const n = seeds.length;
  if (n < 2) return null;
  const P = 2 ** Math.ceil(Math.log2(n));
  const R = Math.log2(P);
  const order = bracketOrder(P);
  const rand = rng(seed);
  const seedOf = Object.fromEntries(seeds.map((r, i) => [r, i + 1]));
  // occ[r][m] = { a: {rid: count}, b: {rid: count} }
  const occ = Array.from({ length: R }, (_, r) => Array.from({ length: P >> (r + 1) }, () => ({ a: {}, b: {} })));
  const reach = Object.fromEntries(seeds.map((r) => [r, Array(R + 1).fill(0)]));
  const cache = new Map();
  const p = (a, b) => { const key = `${a}|${b}`; if (!cache.has(key)) cache.set(key, winP(a, b)); return cache.get(key); };
  for (let run = 0; run < runs; run++) {
    let slots = order.map((s) => (s <= n ? seeds[s - 1] : null));
    for (let r = 0; r < R; r++) {
      if (reseed && r > 0) {
        const alive = slots.filter((x) => x != null).sort((x, y) => seedOf[x] - seedOf[y]);
        const lo = alive.length;
        const paired = [];
        for (let i = 0; i < lo / 2; i++) paired.push(alive[i], alive[lo - 1 - i]);
        slots = paired;
      }
      const next = [];
      for (let m = 0; m < slots.length / 2; m++) {
        const a = slots[2 * m], b = slots[2 * m + 1];
        const o = occ[r][m];
        if (a != null) { o.a[a] = (o.a[a] || 0) + 1; reach[a][r]++; }
        if (b != null) { o.b[b] = (o.b[b] || 0) + 1; reach[b][r]++; }
        next.push(a == null ? b : b == null ? a : rand() < p(a, b) ? a : b);
      }
      slots = next;
    }
    reach[slots[0]][R]++;
  }
  const norm = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / runs]));
  return {
    size: P,
    rounds: occ.map((ms) => ms.map((o) => ({ a: norm(o.a), b: norm(o.b) }))),
    odds: Object.fromEntries(seeds.map((r) => [r, { seed: seedOf[r], reach: reach[r].map((v) => v / runs), champ: reach[r][R] / runs }])),
  };
}

// ---- who actually plays whom in a playoff week ---------------------------------------------------
// Sleeper's weekly matchups can pair teams wrongly once the playoffs start (the matchup ids there
// don't follow the bracket), so playoff weeks take their pairings from Sleeper's bracket instead,
// and from the final seeds when Sleeper hasn't published the bracket yet.

// The playoff round a week belongs to (1 = first round), or null in the regular season.
// playoff_round_type: 0 = a week per round, 1 = two-week final, 2 = two weeks per round.
export function playoffRound(settings = {}, week) {
  const start = settings.playoff_week_start || 15;
  if (!(week >= start)) return null;
  const n = week - start;
  if (settings.playoff_round_type === 2) return Math.floor(n / 2) + 1;
  if (settings.playoff_round_type === 1) {
    const rounds = Math.ceil(Math.log2(settings.playoff_teams || 6));
    return Math.min(n + 1, rounds);
  }
  return n + 1;
}

// Pairs [ridA, ridB] for one round from Sleeper's winners and losers brackets
// (entries { r, m, t1, t2, … } with roster ids). Null when the winners bracket
// doesn't name both teams of any game in that round yet.
export function bracketPairs(winners, losers, round) {
  const games = (list) => (Array.isArray(list) ? list : []).filter((g) => g && g.r === round && Number.isInteger(g.t1) && Number.isInteger(g.t2)).map((g) => [g.t1, g.t2]);
  const w = games(winners);
  if (!w.length) return null;
  const seen = new Set(w.flat());
  return [...w, ...games(losers).filter(([a, b]) => !seen.has(a) && !seen.has(b))];
}

// First-round pairs from the final seeds (rids, 1st seed first): 3 v 6 and 4 v 5 with six
// teams, the top seeds on a bye. Later rounds depend on results, so only round 1 is answered.
export function seedPairs(seeds, round) {
  if (round !== 1 || !seeds || seeds.length < 2) return null;
  const n = seeds.length, order = bracketOrder(2 ** Math.ceil(Math.log2(n)));
  const pairs = [];
  for (let i = 0; i < order.length; i += 2) if (order[i] <= n && order[i + 1] <= n) pairs.push([seeds[order[i] - 1], seeds[order[i + 1] - 1]]);
  return pairs;
}

// Final regular-season seeds from the weekly results: wins, then points for.
export function seedsFromMatchups(matchups, regEnd, playoffTeams) {
  const t = {};
  for (let w = 1; w <= regEnd; w++) {
    const by = {};
    for (const m of matchups[w] || []) {
      (t[m.roster_id] ||= { rid: m.roster_id, w: 0, pf: 0 }).pf += m.points || 0;
      if (m.matchup_id != null) (by[m.matchup_id] ||= []).push(m);
    }
    for (const p of Object.values(by)) {
      if (p.length !== 2) continue;
      const [a, b] = p, d = (a.points || 0) - (b.points || 0);
      t[a.roster_id].w += d > 0 ? 1 : d === 0 ? 0.5 : 0;
      t[b.roster_id].w += d < 0 ? 1 : d === 0 ? 0.5 : 0;
    }
  }
  return Object.values(t).sort((a, b) => b.w - a.w || b.pf - a.pf).slice(0, playoffTeams).map((x) => x.rid);
}

// The week's matchups with the pairings replaced: paired teams share an id, everyone else
// (byes, teams whose bracket game isn't known) has none.
export function withPlayoffPairs(matchups, pairs) {
  const id = {};
  pairs.forEach(([a, b], i) => { id[a] = i + 1; id[b] = i + 1; });
  return (matchups || []).map((m) => ({ ...m, matchup_id: id[m.roster_id] ?? null }));
}

// One call for both steps: Sleeper's bracket first, the seeds second, untouched otherwise.
export function playoffMatchups(matchups, { round, winners, losers, seeds }) {
  if (!round) return { matchups, source: null };
  const fromSleeper = bracketPairs(winners, losers, round);
  const pairs = fromSleeper || seedPairs(seeds, round);
  return pairs ? { matchups: withPlayoffPairs(matchups, pairs), source: fromSleeper ? 'bracket' : 'seeds' } : { matchups, source: null };
}

// ---- the bracket as it actually stands ------------------------------------------------------------
// Once the playoffs start, the bracket is Sleeper's own (winners_bracket: { r, m, t1, t2, w, l,
// t1_from: { w | l: game }, t2_from, p }): finished games keep their real winner, the games being
// played use the live win chance, and only what is still open is simulated.
//
// winners: Sleeper's winners bracket. winP(a, b): chance a beats b in a game not yet started.
// live: { rid: { win, opp } }, this week's live win chance against that opponent, when a game is on.
// seedOf: { rid: seed }.
//
// Returns the same shape as projectBracket, with each match also carrying its real winner (w), the
// Sleeper game number (m) and whether it is live; odds[rid].out marks a team that has lost.
// Null when the bracket isn't published yet or can't be followed.
export function playBracket(winners, winP, { live = {}, seedOf = {}, runs = 4000, seed = 7 } = {}) {
  const int = Number.isInteger;
  const lost = (g) => (g.t1_from && g.t1_from.l != null) || (g.t2_from && g.t2_from.l != null);
  // The title path: the final and every game feeding it. Consolation games (place games, anything fed by a loser) are left out.
  const games = (Array.isArray(winners) ? winners : []).filter((g) => g && int(g.r) && int(g.m) && !lost(g) && (g.p == null || g.p === 1)).sort((a, b) => a.r - b.r || a.m - b.m);
  if (!games.length || !games.some((g) => g.r === 1 && int(g.t1) && int(g.t2))) return null;
  const R = Math.max(...games.map((g) => g.r));
  const src = (g, k) => (int(g[k]) ? { rid: g[k] } : g[`${k}_from`] && g[`${k}_from`].w != null ? { from: g[`${k}_from`].w } : null);
  if (games.some((g) => !src(g, 't1') || !src(g, 't2'))) return null;
  const rand = rng(seed);
  const occ = Object.fromEntries(games.map((g) => [g.m, { a: {}, b: {} }]));
  const reach = {}, champ = {};
  const cache = new Map();
  const p = (a, b) => { const key = `${a}|${b}`; if (!cache.has(key)) cache.set(key, winP(a, b)); return cache.get(key); };
  const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };
  for (let run = 0; run < runs; run++) {
    const won = {};
    for (const g of games) {
      const s1 = src(g, 't1'), s2 = src(g, 't2');
      const a = s1.rid ?? won[s1.from], b = s2.rid ?? won[s2.from];
      if (a == null || b == null) return null;
      bump(occ[g.m].a, a); bump(occ[g.m].b, b);
      for (const rid of [a, b]) { (reach[rid] ||= Array(R + 1).fill(0))[g.r - 1]++; }
      const lv = live[a] && live[a].opp === b && live[a].win != null ? live[a].win : null;
      won[g.m] = int(g.w) ? g.w : rand() < (lv != null ? lv : p(a, b)) ? a : b;
    }
    const final = games.find((g) => g.r === R);
    bump(champ, won[final.m]);
  }
  const norm = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / runs]));
  const first = {};                                       // the round each team enters in
  for (const g of games) for (const k of ['t1', 't2']) if (int(g[k]) && !(g[k] in first)) first[g[k]] = g.r;
  const out = new Set(games.filter((g) => int(g.l)).map((g) => g.l));
  const rounds = Array.from({ length: R }, (_, i) => games.filter((g) => g.r === i + 1).map((g) => {
    const a = int(g.t1) ? g.t1 : null, b = int(g.t2) ? g.t2 : null;
    return { m: g.m, a: norm(occ[g.m].a), b: norm(occ[g.m].b), w: int(g.w) ? g.w : null, live: !int(g.w) && a != null && b != null && !!(live[a] && live[a].opp === b && live[a].win != null) };
  }));
  // Teams that enter later had a bye in the rounds before.
  for (const [rid, r] of Object.entries(first)) for (let i = r - 1; i >= 1; i--) rounds[i - 1].push({ m: null, a: { [rid]: 1 }, b: {}, w: null, live: false, bye: true });
  const odds = {};
  for (const rid of Object.keys(reach)) {
    const r = reach[rid].map((v) => v / runs);
    for (let i = 0; i < (first[rid] || 1) - 1; i++) r[i] = 1;     // on a bye, he is "in" that round
    r[R] = (champ[rid] || 0) / runs;
    odds[rid] = { seed: seedOf[rid] ?? null, reach: r, champ: r[R], out: out.has(Number(rid)) };
  }
  return { size: 2 ** R, rounds, odds, real: true, round: Math.min(R, 1 + Math.max(0, ...games.filter((g) => int(g.w)).map((g) => g.r))) };
}

// Where each playoff team is expected to finish (1 = champion), from Sleeper's bracket: real
// results where games are played, the live win chance for games being played, winP for the rest.
// Place games count (a game marked p decides places p and p + 1); a team with no place game left
// shares the places below the last one decided. Used for next year's draft order.
// Returns { rid: expected place } or null when the bracket can't be followed.
export function playoffPlaces(winners, winP, { live = {}, runs = 2000, seed = 11 } = {}) {
  const int = Number.isInteger;
  const games = (Array.isArray(winners) ? winners : []).filter((g) => g && int(g.r) && int(g.m)).sort((a, b) => a.r - b.r || a.m - b.m);
  if (!games.some((g) => g.r === 1 && int(g.t1) && int(g.t2))) return null;
  const src = (g, k) => { const f = g[`${k}_from`]; return int(g[k]) ? { rid: g[k] } : f && f.w != null ? { m: f.w, k: 'w' } : f && f.l != null ? { m: f.l, k: 'l' } : null; };
  if (games.some((g) => !src(g, 't1') || !src(g, 't2'))) return null;
  const teams = [...new Set(games.flatMap((g) => [g.t1, g.t2]).filter(int))];
  const rand = rng(seed);
  const total = Object.fromEntries(teams.map((r) => [r, 0]));
  for (let run = 0; run < runs; run++) {
    const res = {}, place = {};
    for (const g of games) {
      const s1 = src(g, 't1'), s2 = src(g, 't2');
      const a = s1.rid ?? (res[s1.m] || {})[s1.k], b = s2.rid ?? (res[s2.m] || {})[s2.k];
      if (a == null || b == null) return null;
      const lv = live[a] && live[a].opp === b && live[a].win != null ? live[a].win : null;
      const w = int(g.w) ? g.w : rand() < (lv != null ? lv : winP(a, b)) ? a : b;
      res[g.m] = { w, l: w === a ? b : a };
      if (int(g.p)) { place[w] = g.p; place[res[g.m].l] = g.p + 1; }
    }
    const used = new Set(Object.values(place));
    const open = teams.map((_, i) => i + 1).filter((p) => !used.has(p));
    const share = open.length ? open.reduce((s, p) => s + p, 0) / open.length : teams.length;
    for (const r of teams) total[r] += place[r] ?? share;
  }
  return Object.fromEntries(teams.map((r) => [r, total[r] / runs]));
}
