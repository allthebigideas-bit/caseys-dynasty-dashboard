import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ktcVerdict, tradeVerdict, rosterNorm, rosterShare, rosterP, ROSTER_P, fcAdjustment, gainPct, letterGrade } from '../lib/ktcmath.js';

test('letterGrade: an even trade is a B', () => {
  assert.equal(letterGrade(5000, 5000), 'B');
});

test('letterGrade: band edges', () => {
  // edge = (r - g) / (r + g), so r = 135, g = 65 gives exactly 0.35.
  assert.equal(letterGrade(135, 65), 'A+');
  assert.equal(letterGrade(122, 78), 'A');
  assert.equal(letterGrade(113, 87), 'A-');
  assert.equal(letterGrade(105, 95), 'B+');
  assert.equal(letterGrade(95, 105), 'B-');
  assert.equal(letterGrade(87, 113), 'C');
  assert.equal(letterGrade(78, 122), 'D');
  assert.equal(letterGrade(65, 135), 'F');
});

test('letterGrade mirrors: winning side and losing side', () => {
  assert.equal(letterGrade(9000, 1000), 'A+');
  assert.equal(letterGrade(1000, 9000), 'F');
});

test('gainPct survives an empty trade', () => {
  assert.equal(gainPct(0, 0), 0);
});

test('fcAdjustment: credit goes to the side sending fewer pieces', () => {
  assert.deepEqual(fcAdjustment([5000], [5000]), [0, 0]);
  const [a1, a2] = fcAdjustment([8000], [4000, 4000]);
  assert.ok(a1 > 0);
  assert.equal(a2, 0);
  assert.deepEqual(fcAdjustment([], [4000]), [0, 0]);
});

test('ktcVerdict: a 1-for-1 of equal value is fair with no adjustment', () => {
  const v = ktcVerdict([6000], [6000], 6000);
  assert.equal(v.fair, true);
  assert.equal(v.total1, v.total2);
});

test('ktcVerdict: a star beats a pile of depth', () => {
  const v = ktcVerdict([9000], [3000, 3000, 3000], 9000);
  assert.ok(v.adj1 > 0, 'the one-star side gets the package adjustment');
  assert.ok(v.total1 > v.raw1);
});

// ---- which trade maths ---------------------------------------------------------------

test('roster-spot maths: one piece keeps its value, four equal pieces count as 62% of their sum', () => {
  assert.equal(Math.round(rosterNorm([5451])), 5451);
  assert.equal(Math.round(rosterNorm([2500, 2500, 2500, 2500])), 6150); // 10,000 * 4^(1/1.54) / 4
  assert.equal(Math.round(rosterShare(4) * 100), 62);
  assert.equal(Math.round(rosterShare(2) * 100), 78);
  assert.equal(rosterShare(1), 1);
});

test('roster-spot maths: a harder setting takes more off, and p = 1 is the plain sum', () => {
  const pieces = [3960, 1882, 1687, 21];
  assert.ok(rosterNorm(pieces, 2) < rosterNorm(pieces, 1.54));
  assert.ok(rosterNorm(pieces, 1.54) < rosterNorm(pieces, 1.25));
  assert.equal(Math.round(rosterNorm(pieces, 1)), 7550);
});

test('rosterP: anything outside 1 to 3 falls back to the standard setting', () => {
  assert.equal(rosterP(1.7), 1.7);
  assert.equal(rosterP('2'), 2);
  for (const bad of [undefined, null, 'x', 0.5, 9, NaN]) assert.equal(rosterP(bad), ROSTER_P);
});

test('tradeVerdict: one star for four pieces, three ways', () => {
  const star = [5451], pieces = [3960, 1882, 1687, 21]; // the pieces sum to 7,550
  const sum = tradeVerdict(star, pieces, 9999, { method: 'sum' });
  assert.deepEqual([sum.total1, sum.total2, sum.adj1, sum.adj2, sum.fair], [5451, 7550, 0, 0, false]);
  const roster = tradeVerdict(star, pieces, 9999, { method: 'roster' });
  assert.equal(roster.total1, 5451, 'the single piece is untouched');
  assert.equal(roster.adj1, 0);
  assert.equal(roster.total2, 5345);
  assert.equal(roster.adj2, 5345 - 7550, 'the adjustment is what came off the pieces');
  assert.equal(roster.fair, true, 'within 5% once roster spots are counted');
  assert.equal(roster.method, 'roster');
});

test('tradeVerdict: KTC is the default, and matches ktcVerdict', () => {
  const a = [5451], b = [3960, 1882, 1687, 21];
  const { method, ...rest } = tradeVerdict(a, b, 9999);
  assert.equal(method, 'ktc');
  assert.deepEqual(rest, ktcVerdict(a, b, 9999));
  assert.equal(tradeVerdict(a, b, 9999, { method: 'nonsense' }).method, 'ktc');
});

test('tradeVerdict: a one-for-one swap is the same by the plain sum and the roster-spot maths', () => {
  const s = tradeVerdict([1504], [2328], 9999, { method: 'sum' });
  const r = tradeVerdict([1504], [2328], 9999, { method: 'roster' });
  assert.deepEqual([r.total1, r.total2], [s.total1, s.total2]);
});
