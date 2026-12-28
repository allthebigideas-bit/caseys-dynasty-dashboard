import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftLabHtml } from '../dossier/draftlab-view.js';

const player = (c, rk, p, extra = {}) => ({ c, n: `P${c}-${rk}`, p, id: null, nfl: rk, tm: 'AAA', adp: rk, rk, lo: rk, hi: rk + 2, pct: 1, src: c >= 2024 ? 'sleeper' : 'est', v: 0, br: 40, ranks: [40], hit: 0, star: 0, seen: 3, val: 100 - rk, mkt: 90 - rk, mult: 1.1, mr: rk, age: 21, wt: 200, ht: 72, forty: 4.5, cs: 3, dom: 0.2, recg: 2, ypc: 5, qbr: 5, ...extra });
const players = [2023, 2024].flatMap((c) => Array.from({ length: 48 }, (_, i) => player(c, i + 1, ['QB', 'RB', 'WR', 'TE'][i % 4], i === 0 ? { hit: 1, star: 0, v: 300, br: 2, ranks: [23, 9, 2] } : i === 1 ? { hit: 1, star: 1, v: 200, br: 4, ranks: [36, 4, 30] } : i === 20 ? { hit: 1, v: 120, br: 9, ranks: [9, 40, 40] } : {})));
// Pick 1 is a QB who went QB23, QB9, QB2: a top-5 season backed by a starter-level one (a star, though the study file says not).
// Pick 2 is an RB who went RB36, RB4, RB30: one big season and no other starter-level one (a comet, though the study file says star). Pick 21 is a plain hit.
const rows = [{ label: 'A', n: 10, hit: 0.5, star: 0.2, value: 50 }];
const study = {
  format: '12 teams, 4 rounds, one quarterback', scoring: 'PPR', classes: [2023, 2024], realAdp: [2024], drafts: { 2024: 20 }, seasonThrough: 2026, complete: 2025, trainMax: 2023,
  start: { QB: 12, RB: 24, WR: 36, TE: 12 }, star: { QB: 5, RB: 12, WR: 12, TE: 5 },
  base: { QB: rows, RB: rows, WR: rows, TE: rows }, patterns: [{ pos: 'QB', title: 'Runners', note: 'Note.', scope: 'Round 1', rows }],
  backtest: { classes: [{ cls: 2023, model: 200, adp: 180, hits: 1.5, adpHits: 1.4, src: 'est' }, { cls: 2024, model: 150, adp: 150, hits: 1.2, adpHits: 1.2, src: 'sleeper' }], edge: 0.06, lo: -0.01, hi: 0.2, won: 1, of: 2, realEdge: 0, realYears: [2024], hits: 1.35, adpHits: 1.3, bySlot: [{ slot: 1, model: 300, adp: 280 }] },
  model: { cap: 1.2, nudges: [{ pos: 'QB', key: 'f_qb_rush_g', perSd: 1.24 }, { pos: 'WR', key: 'c_seasons', perSd: 0.76 }], tilt: { RB: 1.1, WR: 1.2, TE: 0.8 } },
  players,
};
const h = { esc: (s) => String(s), posTag: (p) => `<i>${p}</i>`, pngBtn: () => '<button>PNG</button>' };

test('every Draft lab tab renders', () => {
  for (const tab of ['average', 'totals', 'rounds', 'hits', 'patterns', 'model', 'board', 'report', 'nonsense']) {
    const html = draftLabHtml(study, { tab, cls: null }, h);
    assert.ok(html.includes('Draft lab') && !html.includes('undefined') && !html.includes('NaN'), tab);
  }
});

test('a class that has not played three seasons is never called a miss', () => {
  const recent = draftLabHtml(study, { tab: 'average', cls: 2024 }, h), old = draftLabHtml(study, { tab: 'average', cls: 2023 }, h);
  assert.ok(recent.includes('Too early') && !recent.includes('>Miss<'));
  assert.ok(old.includes('>Miss<') && old.includes('>Star<'));
  assert.equal(old.split('>Star<').length - 1, 1, 'a star season backed by a starter-level one makes a star');
  assert.equal(old.split('>Comet<').length - 1, 1, 'a star season alone makes a comet, whatever the study file says');
});

test('a zero edge reads as 0%, not minus zero', () => {
  assert.ok(draftLabHtml(study, { tab: 'model', cls: null }, h).includes('<b>0%</b>'));
});

test('ten-year totals count every pick once across star, hit, miss and too early', () => {
  const html = draftLabHtml(study, { tab: 'totals', cls: null }, h);
  assert.ok(html.includes('<b>96</b>'), '96 picks studied');
  // 2023 is settled: 1 star, 1 comet, 1 hit, 45 misses. 2024 is not: 1 star, 1 comet, 1 hit, 45 too early.
  assert.ok(html.includes('<b>2 <small>2%</small></b><span>stars'));
  assert.ok(html.includes('<b>2 <small>2%</small></b><span>comets'));
  assert.ok(html.includes('<b>2 <small>2%</small></b><span>other hits'));
  assert.ok(html.includes('<b>45 <small>47%</small></b><span>misses'));
  assert.ok(html.includes('<b>45 <small>47%</small></b><span>too early'));
});

test('the report leads with the newest class, ranked by the model, then explains itself', () => {
  const html = draftLabHtml(study, { tab: 'report', cls: null }, h);
  const at = (s) => html.indexOf(s);
  assert.ok(at('2024 rookie draft board') > 0, 'lead page is the newest class');
  const order = ['2024 rookie draft board', 'Why each player is ranked where he is', 'How the model ranks a class', 'The patterns the model leans on', 'What a rookie pick has been worth', 'Ten years of rookie drafts', 'Five rules for draft night'];
  assert.deepEqual([...order].sort((a, b) => at(a) - at(b)), order, 'ranking first, then backwards to the evidence');
  assert.ok(order.every((s) => at(s) > 0));
  assert.ok(html.includes('data-action="labPrint"'));
  assert.ok(html.includes('art-banner') && html.includes('page-art'), 'each section wears the theme artwork');
  assert.ok(!html.includes('undefined') && !html.includes('NaN'));
});

test('the report says plainly when the model has not beaten the room', () => {
  const weak = { ...study, backtest: { ...study.backtest, edge: -0.02, lo: -0.1, hi: 0.05, realEdge: -0.03 } };
  assert.ok(draftLabHtml(weak, { tab: 'report' }, h).includes('has not beaten the room'));
});

test('the report ends with an appendix: one page per class, every pick with its result', () => {
  const html = draftLabHtml(study, { tab: 'report', cls: null }, h);
  const pages = html.split('<section class="rp-page rp-apx">').slice(1);
  assert.equal(pages.length, study.classes.length);
  assert.ok(html.indexOf('rp-apx') > html.indexOf('Five rules for draft night'), 'after the report proper');
  study.classes.forEach((c, i) => {
    assert.ok(pages[i].includes(`The average ${c} rookie draft`), 'oldest class first');
    assert.ok(pages[i].includes(`Appendix · ${i + 1} of ${study.classes.length}`));
    assert.equal(pages[i].split('class="rp-pick ap"').length - 1, 48, 'all 48 picks');
    assert.equal(pages[i].split('<h3 class="rp-rh ap">').length - 1, 4, 'four rounds');
  });
  assert.equal(pages[0].split('class="rp-out star"').length - 1, 1, 'the one star in the 2023 class');
  assert.equal(pages[0].split('class="rp-out comet"').length - 1, 1, 'and its one comet');
});
