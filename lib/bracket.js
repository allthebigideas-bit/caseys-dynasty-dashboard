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
// Once the playoffs start, the bracket is played forward from what has really happened: games
// already decided keep their winner, games being played use the live win chance, and only what
// is still open is simulated. The pairings follow the league's own rule (fixed bracket, or
// re-seeded each round) from the final seeds, so nothing depends on how Sleeper lays out rounds
// that haven't been set yet.

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// Every playoff game already decided, as { "ridA|ridB": winner }: from Sleeper's brackets where
// they record a winner, and from the scores of playoff weeks already finished (one week a round).
export function playoffResults({ winners = [], losers = [], matchups = {}, settings = {}, week = 0 } = {}) {
  const int = Number.isInteger, out = {};
  for (const g of [...(Array.isArray(winners) ? winners : []), ...(Array.isArray(losers) ? losers : [])]) if (g && int(g.t1) && int(g.t2) && int(g.w)) out[pairKey(g.t1, g.t2)] = g.w;
  if (!settings.playoff_round_type) {
    const start = settings.playoff_week_start || 15;
    for (let w = start; w < week; w++) {
      const by = {};
      for (const m of matchups[w] || []) if (m.matchup_id != null) (by[m.matchup_id] ||= []).push(m);
      for (const p of Object.values(by)) {
        if (p.length !== 2) continue;
        const [a, b] = p, key = pairKey(a.roster_id, b.roster_id);
        if (!(key in out) && (a.points || 0) !== (b.points || 0) && (a.points || 0) + (b.points || 0) > 0) out[key] = a.points > b.points ? a.roster_id : b.roster_id;
      }
    }
  }
  return out;
}

// seeds: rids in seed order (the playoff teams). winP(a, b): chance a beats b in a game not yet
// started. results: playoffResults(). live: { rid: { win, opp } }, this week's live win chance.
//
// Returns the same shape as projectBracket, plus: each match's real winner (w) and whether it is
// live; odds[rid].out for a team that has lost; places[rid], the place it is expected to finish
// (1 = champion; a round's two losers play off for the higher place); and round, the round now on.
export function playBracket(seeds, winP, { reseed = false, results = {}, live = {}, runs = 4000, seed = 7 } = {}) {
  const n = seeds.length;
  if (n < 2) return null;
  const P = 2 ** Math.ceil(Math.log2(n)), R = Math.log2(P), order = bracketOrder(P);
  const rand = rng(seed);
  const seedOf = Object.fromEntries(seeds.map((r, i) => [r, i + 1]));
  const occ = Array.from({ length: R }, (_, r) => Array.from({ length: P >> (r + 1) }, () => ({ a: {}, b: {} })));
  const reach = Object.fromEntries(seeds.map((r) => [r, Array(R + 1).fill(0)]));
  const placeSum = Object.fromEntries(seeds.map((r) => [r, 0])), knownOut = Object.fromEntries(seeds.map((r) => [r, 0]));
  const cache = new Map();
  const p = (a, b) => { const key = `${a}|${b}`; if (!cache.has(key)) cache.set(key, winP(a, b)); return cache.get(key); };
  const liveP = (a, b) => (live[a] && live[a].opp === b && live[a].win != null ? live[a].win : live[b] && live[b].opp === a && live[b].win != null ? 1 - live[b].win : null);
  const decide = (a, b) => { const known = results[pairKey(a, b)]; if (known === a || known === b) return { w: known, known: true }; const lv = liveP(a, b); return { w: rand() < (lv != null ? lv : p(a, b)) ? a : b, known: false }; };
  for (let run = 0; run < runs; run++) {
    let slots = order.map((s) => (s <= n ? seeds[s - 1] : null));
    const lost = [];
    for (let r = 0; r < R; r++) {
      if (reseed && r > 0) {
        const alive = slots.filter((x) => x != null).sort((x, y) => seedOf[x] - seedOf[y]);
        slots = []; for (let i = 0; i < alive.length / 2; i++) slots.push(alive[i], alive[alive.length - 1 - i]);
      }
      const next = []; lost[r] = [];
      for (let m = 0; m < slots.length / 2; m++) {
        const a = slots[2 * m], b = slots[2 * m + 1], o = occ[r][m];
        if (a != null) { o.a[a] = (o.a[a] || 0) + 1; reach[a][r]++; }
        if (b != null) { o.b[b] = (o.b[b] || 0) + 1; reach[b][r]++; }
        if (a == null || b == null) { next.push(a ?? b); continue; }
        const d = decide(a, b), l = d.w === a ? b : a;
        if (d.known) knownOut[l]++;
        lost[r].push(l); next.push(d.w);
      }
      slots = next;
    }
    reach[slots[0]][R]++;
    // places: champion, runner-up, then each earlier round's losers (two of them play off)
    placeSum[slots[0]] += 1;
    let at = 2;
    for (let r = R - 1; r >= 0; r--) {
      let L = lost[r];
      if (L.length === 2) { const w = decide(L[0], L[1]).w; L = w === L[0] ? L : [L[1], L[0]]; } else L = [...L].sort((x, y) => seedOf[x] - seedOf[y]);
      for (const rid of L) placeSum[rid] += at++;
    }
  }
  const norm = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / runs]));
  const sure = (c) => { const e = Object.entries(c); return e.length === 1 ? Number(e[0][0]) : null; };
  const rounds = occ.map((ms) => ms.map((o) => {
    const a = sure(o.a), b = sure(o.b), known = a != null && b != null ? results[pairKey(a, b)] : null;
    return { a: norm(o.a), b: norm(o.b), w: known === a || known === b ? known : null, live: a != null && b != null && known == null && liveP(a, b) != null };
  }));
  const decided = (ms) => ms.every((mt) => mt.w != null || !Object.keys(mt.a).length || !Object.keys(mt.b).length);
  let round = 1; while (round < R && decided(rounds[round - 1])) round++;
  return {
    size: P, rounds, real: true, round,
    odds: Object.fromEntries(seeds.map((r) => [r, { seed: seedOf[r], reach: reach[r].map((v) => v / runs), champ: reach[r][R] / runs, out: knownOut[r] === runs }])),
    places: Object.fromEntries(seeds.map((r) => [r, placeSum[r] / runs])),
  };
}
