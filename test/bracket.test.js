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

import { playBracket } from '../lib/bracket.js';

// Six teams, roster ids equal to seeds. Round one played: 6 beat 3, 4 beat 5. Re-seeded semis: 1 v 6, 2 v 4.
const sleeper = (extra = {}) => [
  { r: 1, m: 1, t1: 3, t2: 6, w: 6, l: 3 }, { r: 1, m: 2, t1: 4, t2: 5, w: 4, l: 5 },
  { r: 2, m: 3, t1: 1, t2: 6, w: null, l: null, ...extra }, { r: 2, m: 4, t1: 2, t2: 4, w: null, l: null },
  { r: 2, m: 5, t1: 3, t2: 5, t1_from: { l: 1 }, t2_from: { l: 2 }, p: 5 },
  { r: 3, m: 6, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 }, p: 1 },
  { r: 3, m: 7, t1: null, t2: null, t1_from: { l: 3 }, t2_from: { l: 4 }, p: 3 },
];
const seedOf = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 };

test('finished games keep their real winner and losers are out', () => {
  const b = playBracket(sleeper(), () => 0.5, { seedOf });
  assert.equal(b.real, true);
  assert.equal(b.round, 2);
  assert.equal(b.rounds.length, 3);
  assert.equal(b.odds[3].champ, 0); assert.equal(b.odds[3].out, true); assert.equal(b.odds[5].out, true);
  assert.equal(b.odds[6].reach[1], 1, 'the 6 seed is in the semifinal, for certain');
  assert.equal(b.odds[1].reach[0], 1, 'a bye counts as being in round one');
  assert.equal(b.rounds[0].filter((g) => g.bye).length, 2);
  assert.equal(b.rounds[0].find((g) => g.m === 1).w, 6);
  // Coin flips from here: each of the four left wins it a quarter of the time.
  for (const rid of [1, 2, 4, 6]) assert.ok(Math.abs(b.odds[rid].champ - 0.25) < 0.04, `seed ${rid}`);
  assert.ok(Math.abs(Object.values(b.odds).reduce((s, o) => s + o.champ, 0) - 1) < 1e-9);
  // The place games never enter it.
  assert.ok(!b.rounds.flat().some((g) => g.m === 5 || g.m === 7));
});

test('a game being played uses its live win chance', () => {
  const b = playBracket(sleeper(), () => 0.5, { seedOf, live: { 6: { win: 0.9, opp: 1 }, 1: { win: 0.1, opp: 6 } } });
  assert.ok(Math.abs(b.odds[6].reach[2] - 0.9) < 0.03, 'the 6 seed reaches the final 90% of the time');
  assert.ok(Math.abs(b.odds[6].champ - 0.45) < 0.04);
  assert.equal(b.rounds[1].find((g) => g.m === 3).live, true);
  assert.equal(b.rounds[1].find((g) => g.m === 4).live, false);
});

test('a result Sleeper has recorded beats the live number', () => {
  const b = playBracket(sleeper({ w: 6, l: 1 }), () => 0.5, { seedOf, live: { 1: { win: 0.99, opp: 6 } } });
  assert.equal(b.odds[6].reach[2], 1); assert.equal(b.odds[1].out, true); assert.equal(b.round, 3);
});

test('no published bracket: nothing to follow', () => {
  assert.equal(playBracket([], () => 0.5), null);
  assert.equal(playBracket([{ r: 1, m: 1, t1: null, t2: null }], () => 0.5), null);
});

import { playoffPlaces } from '../lib/bracket.js';

test('expected playoff places follow results, place games and live odds', () => {
  // Round one played (6 beat 3, 4 beat 5); semis 1 v 6 and 2 v 4 open; 5th-place game 3 v 5 open.
  const even = playoffPlaces(sleeper(), () => 0.5);
  assert.ok(Math.abs(even[1] - 2.5) < 0.15 && Math.abs(even[6] - 2.5) < 0.15, 'semifinalists average 2.5');
  assert.ok(Math.abs(even[3] - 5.5) < 0.15 && Math.abs(even[5] - 5.5) < 0.15, 'round-one losers play for 5th');
  // The 6 seed is a heavy live favourite: he is now expected to finish ahead of the 1 seed.
  const live = playoffPlaces(sleeper(), () => 0.5, { live: { 6: { win: 0.95, opp: 1 }, 1: { win: 0.05, opp: 6 } } });
  assert.ok(live[6] < 2 && live[1] > 3);
  // Everything decided: exact places.
  const done = playoffPlaces([
    { r: 1, m: 1, t1: 3, t2: 6, w: 6, l: 3 }, { r: 1, m: 2, t1: 4, t2: 5, w: 4, l: 5 },
    { r: 2, m: 3, t1: 1, t2: 6, w: 6, l: 1 }, { r: 2, m: 4, t1: 2, t2: 4, w: 2, l: 4 }, { r: 2, m: 5, t1: 3, t2: 5, w: 5, l: 3, p: 5 },
    { r: 3, m: 6, t1: 6, t2: 2, w: 2, l: 6, p: 1 }, { r: 3, m: 7, t1: 1, t2: 4, w: 1, l: 4, p: 3 },
  ], () => 0.5);
  assert.deepEqual(done, { 1: 3, 2: 1, 3: 6, 4: 4, 5: 5, 6: 2 });
  assert.equal(playoffPlaces([], () => 0.5), null);
});
