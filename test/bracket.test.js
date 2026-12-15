import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bracketOrder, projectBracket } from '../lib/bracket.js';

test('standard bracket order keeps 1 and 2 apart', () => {
  assert.deepEqual(bracketOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual(bracketOrder(4), [1, 4, 2, 3]);
});

test('six teams: top two get byes, 1 meets the 4/5 winner', () => {
  const b = projectBracket([1, 2, 3, 4, 5, 6], () => 0.5, { runs: 2000 });
  assert.equal(b.size, 8);
  assert.equal(b.rounds[0].length, 4);
  // Round 1: seed 1 has a bye, 4 plays 5.
  assert.deepEqual(Object.keys(b.rounds[0][0].a), ['1']);
  assert.deepEqual(Object.keys(b.rounds[0][0].b), []);
  assert.deepEqual([Object.keys(b.rounds[0][1].a), Object.keys(b.rounds[0][1].b)], [['4'], ['5']]);
  // Semis: seed 1 against the 4/5 winner.
  assert.deepEqual(Object.keys(b.rounds[1][0].b).sort(), ['4', '5']);
  assert.equal(b.odds[1].reach[1], 1);
  const champ = Object.values(b.odds).reduce((s, o) => s + o.champ, 0);
  assert.ok(Math.abs(champ - 1) < 1e-9);
  // Coin flips: a bye team wins it 1/4 of the time, a wild card 1/8.
  assert.ok(Math.abs(b.odds[1].champ - 0.25) < 0.04);
  assert.ok(Math.abs(b.odds[6].champ - 0.125) < 0.04);
});

test('re-seeding sends the top seed against the lowest one left', () => {
  // Lower seeds always win round one: 5 and 6 survive, so 1 plays 6.
  const b = projectBracket([1, 2, 3, 4, 5, 6], (a, x) => (a > x ? 1 : 0), { reseed: true, runs: 50 });
  assert.deepEqual([Object.keys(b.rounds[1][0].a), Object.keys(b.rounds[1][0].b)], [['1'], ['6']]);
});

import { playoffRound, bracketPairs, seedPairs, seedsFromMatchups, playoffMatchups } from '../lib/bracket.js';

test('playoff round from the week', () => {
  const st = { playoff_week_start: 15, playoff_teams: 6, playoff_round_type: 0 };
  assert.equal(playoffRound(st, 14), null);
  assert.equal(playoffRound(st, 15), 1);
  assert.equal(playoffRound(st, 17), 3);
  assert.equal(playoffRound({ ...st, playoff_round_type: 2 }, 16), 1);
  assert.equal(playoffRound({ ...st, playoff_round_type: 1 }, 18), 3);
});

test('playoff week pairings follow the bracket, not the weekly matchup ids', () => {
  // Sleeper's weekly ids pair 6 with 1 and leave 3 with 4: wrong for a six-team bracket.
  const wk = [1, 2, 3, 4, 5, 6, 7, 8].map((rid) => ({ roster_id: rid, matchup_id: { 1: 1, 6: 1, 3: 2, 4: 2, 2: 3, 5: 3, 7: 4, 8: 4 }[rid], points: 0 }));
  const winners = [{ r: 1, m: 1, t1: 3, t2: 6 }, { r: 1, m: 2, t1: 4, t2: 5 }, { r: 2, m: 3, t1: 1, t2: null, t2_from: { w: 1 } }];
  const losers = [{ r: 1, m: 1, t1: 7, t2: 8 }];
  const { matchups, source } = playoffMatchups(wk, { round: 1, winners, losers, seeds: [1, 2, 3, 4, 5, 6] });
  const id = Object.fromEntries(matchups.map((m) => [m.roster_id, m.matchup_id]));
  assert.equal(source, 'bracket');
  assert.equal(id[3], id[6]); assert.equal(id[4], id[5]); assert.equal(id[7], id[8]);
  assert.notEqual(id[3], id[4]);
  assert.equal(id[1], null); assert.equal(id[2], null);
  // Round 2 isn't known yet and the seeds can't say: left as Sleeper gave it.
  assert.equal(playoffMatchups(wk, { round: 2, winners, losers, seeds: [1, 2, 3, 4, 5, 6] }).source, null);
});

test('before Sleeper publishes the bracket, round one comes from the seeds', () => {
  assert.equal(bracketPairs([], [], 1), null);
  assert.deepEqual(seedPairs([11, 22, 33, 44, 55, 66], 1).map((p) => p.sort()), [[44, 55], [33, 66]]);
  const wk = [11, 22, 33, 44, 55, 66].map((rid) => ({ roster_id: rid, matchup_id: 9, points: 0 }));
  const { matchups, source } = playoffMatchups(wk, { round: 1, winners: [], losers: [], seeds: [11, 22, 33, 44, 55, 66] });
  assert.equal(source, 'seeds');
  const id = Object.fromEntries(matchups.map((m) => [m.roster_id, m.matchup_id]));
  assert.equal(id[33], id[66]); assert.equal(id[44], id[55]); assert.equal(id[11], null);
});

test('seeds from results: wins, then points for', () => {
  const wkA = [{ roster_id: 1, matchup_id: 1, points: 100 }, { roster_id: 2, matchup_id: 1, points: 90 }, { roster_id: 3, matchup_id: 2, points: 120 }, { roster_id: 4, matchup_id: 2, points: 80 }];
  assert.deepEqual(seedsFromMatchups({ 1: wkA }, 1, 3), [3, 1, 2]);
});
