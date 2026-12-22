import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sideNet, bestAndWorst, swing, verdict, sortTrades } from '../lib/traderank.js';

const two = (id, created, a, b, now, then, pts) => ({
  id, created, rids: [a, b],
  now: { [a]: { got: 5000 + now, gave: 5000 }, [b]: { got: 5000, gave: 5000 + now } },
  then: then == null ? null : { [a]: { got: 4000 + then, gave: 4000 }, [b]: { got: 4000, gave: 4000 + then } },
  pts: pts == null ? null : { [a]: { gained: 100 + pts, lost: 100, net: pts }, [b]: { gained: 100, lost: 100 + pts, net: -pts } },
});
const T = [
  two('t1', 100, 1, 2, 3000, -500, 40),   // team 1 won big in hindsight, lost a little at the time
  two('t2', 200, 3, 4, -1200, null, -90), // team 4 won; no values from the time
  two('t3', 300, 1, 5, 200, 150, null),   // close; nobody has scored yet
];

test('a side\'s result on each measure', () => {
  assert.equal(sideNet(T[0], 1, 'now'), 3000);
  assert.equal(sideNet(T[0], 2, 'now'), -3000);
  assert.equal(sideNet(T[0], 1, 'then'), -500);
  assert.equal(sideNet(T[0], 1, 'pts'), 40);
  assert.equal(sideNet(T[1], 3, 'then'), null, 'no values from the time');
  assert.equal(sideNet(T[2], 1, 'pts'), null, 'no points yet');
});

test('best and worst sides by value today', () => {
  const { best, worst } = bestAndWorst(T, 'now', 2);
  assert.deepEqual(best.map((s) => [s.nt.id, s.rid, s.net]), [['t1', 1, 3000], ['t2', 4, 1200]]);
  assert.deepEqual(worst.map((s) => [s.nt.id, s.rid, s.net]), [['t1', 2, -3000], ['t2', 3, -1200]]);
});

test('by points, and at the time: only trades with those figures count', () => {
  assert.deepEqual(bestAndWorst(T, 'pts').best.map((s) => [s.nt.id, s.rid]), [['t2', 4], ['t1', 1]]);
  const then = bestAndWorst(T, 'then');
  assert.equal(then.sides, 4);
  assert.deepEqual(then.best.map((s) => [s.nt.id, s.rid]), [['t1', 2], ['t3', 1]]);
});

test('swing and verdict of one trade', () => {
  assert.equal(swing(T[0], 'now'), 3000);
  assert.equal(swing(T[1], 'then'), null);
  assert.deepEqual(verdict(T[1], 'now'), { win: { rid: 4, net: 1200 }, lose: { rid: 3, net: -1200 } });
  assert.equal(verdict(T[2], 'pts'), null);
});

test('sorting: newest, most lopsided, closest; trades with no figure go last', () => {
  assert.deepEqual(sortTrades(T, 'new').map((t) => t.id), ['t3', 't2', 't1']);
  assert.deepEqual(sortTrades(T, 'lop', 'now').map((t) => t.id), ['t1', 't2', 't3']);
  assert.deepEqual(sortTrades(T, 'even', 'now').map((t) => t.id), ['t3', 't2', 't1']);
  assert.deepEqual(sortTrades(T, 'lop', 'pts').map((t) => t.id), ['t2', 't1', 't3']);
  assert.deepEqual(sortTrades(T, 'lop', 'then').map((t) => t.id), ['t1', 't3', 't2']);
});

test('a three-team trade: winner and loser are the ends', () => {
  const nt = { id: 'x', rids: [1, 2, 3], now: { 1: { got: 900, gave: 100 }, 2: { got: 300, gave: 500 }, 3: { got: 100, gave: 700 } } };
  assert.deepEqual(verdict(nt), { win: { rid: 1, net: 800 }, lose: { rid: 3, net: -600 } });
  assert.equal(swing(nt), 700);
});
