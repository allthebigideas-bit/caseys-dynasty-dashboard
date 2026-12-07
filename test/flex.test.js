import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flexFilters, posMatches } from '../lib/startsit.js';

test('flex filters: one option per flex type the league starts', () => {
  const league = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX', 'BN', 'BN', 'IR', 'TAXI'];
  assert.deepEqual(flexFilters(league), [
    { value: 'FLEX', label: 'W/R/T', positions: ['RB', 'WR', 'TE'] },
    { value: 'SUPER_FLEX', label: 'Q/W/R/T', positions: ['QB', 'RB', 'WR', 'TE'] },
  ]);
  assert.deepEqual(flexFilters(['QB', 'RB', 'WR', 'WRRB_FLEX', 'REC_FLEX']).map((f) => f.label), ['W/R', 'W/T']);
  assert.deepEqual(flexFilters(['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'BN']), [], 'no flex slots: no new options');
  assert.deepEqual(flexFilters(['QB', 'BN', 'FLEX'].filter((s) => s !== 'FLEX').concat(['BN'])), [], 'a bench slot is not a flex slot');
  assert.deepEqual(flexFilters(undefined), []);
});

test('flex filters: an option matches exactly the positions its slot accepts', () => {
  const all = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
  const passing = (filter) => all.filter((p) => posMatches(filter, p));
  assert.deepEqual(passing('ALL'), all);
  assert.deepEqual(passing('WR'), ['WR']);
  assert.deepEqual(passing('FLEX'), ['RB', 'WR', 'TE']);
  assert.deepEqual(passing('WRRB_FLEX'), ['RB', 'WR']);
  assert.deepEqual(passing('REC_FLEX'), ['WR', 'TE']);
  assert.deepEqual(passing('SUPER_FLEX'), ['QB', 'RB', 'WR', 'TE']);
  assert.deepEqual(passing('NOPE'), []);
});
