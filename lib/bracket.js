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
