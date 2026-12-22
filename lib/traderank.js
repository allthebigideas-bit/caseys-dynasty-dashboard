// Ranking finished trades: who came out ahead, and by how much.
//
// A side's result is measured one of three ways:
//   'now'  value it received minus value it gave, at today's values (hindsight)
//   'then' the same at the values when the trade was made (only trades we have those for)
//   'pts'  starter points since: scored by the players it received, minus by the players it sent
// Value is in KTC points and already includes KTC's adjustment for uneven deals.

export const MEASURES = ['now', 'then', 'pts'];

// One side's result on a measure, or null when the trade has no such figure.
export function sideNet(nt, rid, measure = 'now') {
  if (measure === 'pts') { const p = nt.pts && nt.pts[rid]; return p && (p.gained || p.lost) ? p.net : null; }
  const g = measure === 'then' ? nt.then : nt.now;
  const s = g && g[rid];
  return s && (s.got || s.gave) ? s.got - s.gave : null;
}

// Every side of every trade with a figure: [{ nt, rid, net }].
export function tradeSides(trades, measure = 'now') {
  const out = [];
  for (const nt of trades || []) for (const rid of nt.rids || []) { const net = sideNet(nt, rid, measure); if (net != null) out.push({ nt, rid, net }); }
  return out;
}

// The n best and n worst sides. A side appears in at most one list.
export function bestAndWorst(trades, measure = 'now', n = 5) {
  const sides = tradeSides(trades, measure);
  const best = sides.filter((s) => s.net > 0).sort((a, b) => b.net - a.net || (b.nt.created || 0) - (a.nt.created || 0)).slice(0, n);
  const worst = sides.filter((s) => s.net < 0).sort((a, b) => a.net - b.net || (b.nt.created || 0) - (a.nt.created || 0)).slice(0, n);
  return { best, worst, sides: sides.length };
}

// How far apart the best and worst side of one trade ended up (half the gap, so a two-team
// trade's swing equals the winner's gain). Null when fewer than two sides have a figure.
export function swing(nt, measure = 'now') {
  const nets = (nt.rids || []).map((rid) => sideNet(nt, rid, measure)).filter((x) => x != null);
  if (nets.length < 2) return null;
  return (Math.max(...nets) - Math.min(...nets)) / 2;
}

// The trade's winner and loser on a measure: { win: { rid, net }, lose: { rid, net } } or null.
export function verdict(nt, measure = 'now') {
  const rows = (nt.rids || []).map((rid) => ({ rid, net: sideNet(nt, rid, measure) })).filter((x) => x.net != null);
  if (rows.length < 2) return null;
  rows.sort((a, b) => b.net - a.net);
  return rows[0].net === rows[rows.length - 1].net ? null : { win: rows[0], lose: rows[rows.length - 1] };
}

// order: 'new' (newest first), 'lop' (most lopsided first), 'even' (closest first).
// Trades without a figure on the measure go last, newest first.
export function sortTrades(trades, order = 'new', measure = 'now') {
  const byDate = (a, b) => (b.created || 0) - (a.created || 0);
  const list = [...(trades || [])];
  if (order === 'new') return list.sort(byDate);
  const sw = new Map(list.map((nt) => [nt, swing(nt, measure)]));
  return list.sort((a, b) => {
    const x = sw.get(a), y = sw.get(b);
    if (x == null || y == null) return (x == null) - (y == null) || byDate(a, b);
    return (order === 'even' ? x - y : y - x) || byDate(a, b);
  });
}
