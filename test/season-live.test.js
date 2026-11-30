import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../lib/intel.js';

// Four even teams, 5-5 after ten weeks, with weeks 11 and 12 to play.
const teams = [1, 2, 3, 4].map((rid) => ({ rid, w: 5, l: 5, t: 0, pf: 1000 + rid, winNow: 1, bestNow: 130, weeks: Array.from({ length: 10 }, (_, i) => ({ opt: 125 + ((i + rid) % 3) * 5 })) }));
const pair = (w) => [{ roster_id: 1, matchup_id: 1 }, { roster_id: 2, matchup_id: 1 }, { roster_id: 3, matchup_id: 2 }, { roster_id: 4, matchup_id: 2 }].map((m) => ({ ...m, points: w < 11 ? 110 : 0 }));
const raw = { matchups: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, pair(i + 1)])) };
const opts = { week: 11, regEnd: 12, playoffTeams: 2 };

test('season projection: no live week leaves the numbers as they were', () => {
  const base = simulate(teams, raw, opts);
  assert.deepEqual(simulate(teams, raw, { ...opts, live: null }), base);
  assert.deepEqual(simulate(teams, raw, { ...opts, live: { week: 9, sides: { 1: { mean: 200, sd: 0 }, 2: { mean: 0, sd: 0 } } } }), base, 'a live week that is not on the schedule changes nothing');
  assert.ok(Math.abs(base[1].expWins - 6) < 0.25, 'even teams: about one more win from two games');
});

test('season projection: a decided game this week counts as a result', () => {
  const base = simulate(teams, raw, opts);
  const live = { week: 11, sides: { 1: { mean: 140, sd: 0 }, 2: { mean: 90, sd: 0 } } };
  const s = simulate(teams, raw, { ...opts, live });
  assert.ok(s[1].expWins >= 6 && s[1].expWins <= 7, 'the win is banked, week 12 is still open');
  assert.ok(s[2].expWins >= 5 && s[2].expWins <= 6);
  assert.ok(Math.abs(s[1].expWins - base[1].expWins - 0.5) < 0.1, 'a coin flip became a win');
  assert.ok(s[1].playoffOdds > base[1].playoffOdds && s[2].playoffOdds < base[2].playoffOdds);
  assert.equal(s[1].strength, base[1].strength, 'team strength for later weeks is untouched');
});

test('season projection: a live lead moves the odds part of the way', () => {
  const base = simulate(teams, raw, opts);
  const decided = simulate(teams, raw, { ...opts, live: { week: 11, sides: { 1: { mean: 140, sd: 0 }, 2: { mean: 90, sd: 0 } } } });
  const leading = simulate(teams, raw, { ...opts, live: { week: 11, sides: { 1: { mean: 125, sd: 12 }, 2: { mean: 110, sd: 12 } } } });
  assert.ok(leading[1].expWins > base[1].expWins && leading[1].expWins < decided[1].expWins);
  // Only one side of a pairing known: that pairing keeps the season model's odds.
  assert.deepEqual(simulate(teams, raw, { ...opts, live: { week: 11, sides: { 1: { mean: 140, sd: 0 } } } }), base);
});
