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
