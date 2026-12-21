// Mock draft: walk the draft order and give each team a prospect from the
// board, the way drafts in this format have actually gone.
//
// Three things decide a pick:
// - Talent. The board says who is best. Quarterbacks are also weighed against
//   where the 1st, 2nd, 3rd... QB has gone in real drafts of this format
//   (draftHistory): in a one-quarterback league the first QB usually goes
//   around the end of round one, whatever a general ranking says.
// - Pace. Past drafts set a range for how many of each position are gone by
//   each pick. A pick that would push a position past that range (a third or
//   fourth QB in round one) is held back, so the player slides; a position
//   that every past draft had started on by now gets a nudge.
// - Need. A position where the team ranks near the bottom of the league
//   counts for more than one where it is stacked, and drafting a position
//   fills some of that need for the team's later picks. The first three picks
//   barely look at need: elite prospects go early to anyone.
//
// Without a history (the study hasn't loaded), talent is the board as given
// and pace is ignored.

const POS = ['QB', 'RB', 'WR', 'TE'];
// How much of a prospect's expected pick is his board rank; the rest is where his position's
// n-th player usually goes. Only quarterbacks lean on history: they are where a general board
// and a one-QB draft differ most. Tried heavier settings on six past classes: they fix a board
// that ranks QBs too early, but drag a board that is already right toward the average draft.
export const BOARD_WEIGHT = { QB: 0.8, RB: 1, WR: 1, TE: 1 };
// Pace is a guard rail, not a template. Backs, receivers and tight ends get one of slack: one
// past the most ever seen by this pick is a small discount (edge), further past it a big one
// (over). Quarterbacks get none. Fewer than every past draft had by now: a nudge for each one
// short (due, up to dueMax).
export const PACE = { slack: { QB: 0, RB: 1, WR: 1, TE: 1 }, edge: 0.8, over: 0.3, due: 1.3, dueMax: 2.5 };
const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);

/**
 * How past rookie drafts went by position, from the Draft lab study's players
 * ({ c: class year, p: position, rk: rank in that class's average draft, src }).
 * Classes with real draft data are used when there are enough of them.
 *
 * @returns {{ classes:number[], picks:number,
 *   slot: Object<string, number[]>,   // slot.QB[0] = average pick of the first QB taken
 *   cum: Object<string, {mean:number[], max:number[], min:number[]}> } | null}
 *   cum.QB.mean[k-1] = average number of QBs taken through pick k
 */
export function draftHistory(players, { picks = 48, minReal = 4 } = {}) {
  const by = {};
  for (const p of players || []) if (p && POS.includes(p.p) && p.rk >= 1 && p.rk <= picks) (by[p.c] ||= []).push(p);
  let years = Object.keys(by).map(Number).filter((c) => by[c].length >= picks * 0.9).sort((a, b) => a - b);
  const real = years.filter((c) => by[c].every((p) => p.src !== 'est'));
  if (real.length >= minReal) years = real;
  if (!years.length) return null;
  const slot = {}, cum = {};
  for (const pos of POS) {
    const lists = years.map((c) => by[c].filter((p) => p.p === pos).map((p) => p.rk).sort((a, b) => a - b));
    const out = [];
    for (let i = 0; ; i++) {
      const have = lists.filter((l) => l.length > i).map((l) => l[i]);
      if (have.length < Math.max(1, Math.ceil(years.length / 2))) break;
      out.push(Math.max(mean(have), i ? out[i - 1] + 0.5 : 1));
    }
    slot[pos] = out;
    const counts = years.map((c) => { const a = Array(picks).fill(0); for (const p of by[c]) if (p.p === pos) for (let k = Math.ceil(p.rk); k <= picks; k++) a[k - 1]++; return a; });
    cum[pos] = { mean: [], max: [], min: [] };
    for (let k = 0; k < picks; k++) { const col = counts.map((a) => a[k]); cum[pos].mean.push(mean(col)); cum[pos].max.push(Math.max(...col)); cum[pos].min.push(Math.min(...col)); }
  }
  return { classes: years, picks, slot, cum };
}

// The pick a position's n-th player usually goes at (extended past what history covers).
function slotFor(history, pos, n) {
  const s = history.slot[pos] || [];
  if (n <= s.length) return s[n - 1];
  if (!s.length) return null;
  const step = s.length > 1 ? Math.max(1, (s[s.length - 1] - s[0]) / (s.length - 1)) : 6;
  return s[s.length - 1] + step * (n - s.length);
}

/**
 * The board in the order the draft is expected to go: each prospect's board rank blended
 * with where the n-th player at his position has gone in past drafts.
 * @returns {Array<object>} prospects with boardRank, posOrd, expected (pick) and marketRank, best first
 */
export function marketBoard(board, history, { weight = BOARD_WEIGHT } = {}) {
  const ord = {};
  const rows = (board || []).map((p, i) => ({ ...p, boardRank: i + 1 })).filter((p) => POS.includes(p.pos)).map((p) => {
    const posOrd = (ord[p.pos] = (ord[p.pos] || 0) + 1);
    const hs = history ? slotFor(history, p.pos, posOrd) : null;
    const w = weight[p.pos] ?? 1;
    return { ...p, posOrd, expected: hs == null ? p.boardRank : w * p.boardRank + (1 - w) * hs };
  });
  rows.sort((a, b) => a.expected - b.expected || a.boardRank - b.boardRank);
  rows.forEach((p, i) => { p.marketRank = i + 1; });
  return rows;
}

/**
 * @param {object} o
 * @param {Array<{rid:number}>} o.order          picks in draft order
 * @param {Array<{name:string, pos:string}>} o.board  prospects, best first
 * @param {Object<number, Object<string, number>>} o.posRank  each team's league rank at QB/RB/WR/TE (1 = best room)
 * @param {number} o.teams                        number of teams (for scaling ranks)
 * @param {object} [o.history]                    draftHistory(): how past drafts went by position
 * @param {number} [o.bpaPicks=3]                 opening picks where need hardly counts (without a history: pure best available)
 * @param {number} [o.window=7]                   how many available prospects a team weighs
 * @returns {Array<{player:object|null, boardRank:number|null, reason:'bpa'|'need'|'value'|null, needPos:string|null, needRank:number|null, held:string[], slid:boolean}>}
 *   held: positions the team passed on because too many had already gone for this point of a draft
 *   slid: this player was passed on that way at an earlier pick
 */
export function mockDraft({ order, board, posRank, teams, history = null, bpaPicks = 3, window = 7 }) {
  const avail = marketBoard(board, history);
  const n = Math.max(2, teams || 12);
  const rank = {};
  for (const [rid, r] of Object.entries(posRank || {})) rank[rid] = { ...r };
  const talent = (x) => Math.exp(-(x - 1) / 14);
  const need = (rid, pos) => {
    const r = rank[rid] && rank[rid][pos];
    if (r == null) return 1;
    return 0.7 + 0.6 * Math.max(0, Math.min(1, (r - 1) / (n - 1))); // best room 0.7, worst room 1.3
  };
  const worst = (rid) => {
    const r = rank[rid] || {};
    return POS.filter((p) => r[p] != null).sort((a, b) => r[b] - r[a])[0] || null;
  };
  const taken = { QB: 0, RB: 0, WR: 0, TE: 0 };
  const pace = (pos, k) => {
    if (!history || k > history.picks) return { f: 1, over: false, short: 0 };
    const c = history.cum[pos], slack = PACE.slack[pos] ?? 1;
    const past = taken[pos] + 1 - c.max[k - 1], over = past > slack;
    const short = Math.max(0, c.min[k - 1] - slack - taken[pos]); // how far behind every past draft
    const f = Math.min(PACE.dueMax, PACE.due ** short);
    return { f: over ? f * PACE.over : past > 0 ? f * PACE.edge : f, over, short };
  };
  const slid = new Set();
  return order.map((pk, i) => {
    if (!avail.length) return { player: null, boardRank: null, reason: null, needPos: null, needRank: null, held: [], slid: false };
    const early = i < bpaPicks;
    let pickIdx = 0, reason = 'bpa';
    const held = [];
    if (history || !early) {
      const cands = avail.slice(0, window);
      // A position well behind every past draft: its best player gets a look even from further down.
      for (const pos of POS) {
        if (pace(pos, i + 1).short < 2 || cands.some((c) => c.pos === pos)) continue;
        const j = avail.findIndex((c, x) => x < window * 2 && c.pos === pos);
        if (j >= 0) cands.push(avail[j]);
      }
      let best = -1, bestC = null;
      cands.forEach((c, j) => {
        const pc = pace(c.pos, i + 1);
        if (pc.over) { slid.add(c); if (!held.includes(c.pos)) held.push(c.pos); }
        const sc = talent(history ? c.expected : c.boardRank) * (early ? need(pk.rid, c.pos) ** 0.25 : need(pk.rid, c.pos)) * pc.f;
        if (sc > best) { best = sc; bestC = c; }
      });
      pickIdx = avail.indexOf(bestC);
      if (pickIdx > 0) reason = early ? 'bpa' : avail[pickIdx].pos === worst(pk.rid) ? 'need' : 'value';
    }
    const player = avail.splice(pickIdx, 1)[0];
    taken[player.pos]++;
    // Drafting a position fills part of the hole for this team's later picks.
    if (rank[pk.rid] && rank[pk.rid][player.pos] != null) rank[pk.rid][player.pos] = Math.max(1, rank[pk.rid][player.pos] - Math.ceil(n / 3));
    const r0 = posRank && posRank[pk.rid] ? posRank[pk.rid][player.pos] : null;
    return { player, boardRank: player.boardRank, reason, needPos: reason === 'bpa' ? null : player.pos, needRank: r0, held: held.filter((p) => p !== player.pos), slid: slid.has(player) };
  });
}

// Positions taken in each round of a mock, beside what a round usually holds.
// Returns [{ round, mock: {QB,RB,WR,TE}, usual: {QB,...}|null, most: {...}|null }].
export function mockMix(picks, teams, history) {
  const n = Math.max(1, teams || 12), rounds = [];
  picks.forEach((x, i) => {
    const r = Math.floor(i / n);
    rounds[r] ||= { round: r + 1, mock: { QB: 0, RB: 0, WR: 0, TE: 0 }, usual: null };
    if (x && x.player && rounds[r].mock[x.player.pos] != null) rounds[r].mock[x.player.pos]++;
  });
  for (const row of rounds) {
    const a = (row.round - 1) * n, b = row.round * n;
    if (!history || b > history.picks) continue;
    row.usual = Object.fromEntries(POS.map((pos) => [pos, history.cum[pos].mean[b - 1] - (a ? history.cum[pos].mean[a - 1] : 0)]));
  }
  return rounds;
}
