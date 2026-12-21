import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mockDraft } from '../lib/mock.js';

const board = [
  { name: 'A', pos: 'WR' }, { name: 'B', pos: 'QB' }, { name: 'C', pos: 'RB' }, { name: 'D', pos: 'QB' },
  { name: 'E', pos: 'WR' }, { name: 'F', pos: 'TE' }, { name: 'G', pos: 'RB' }, { name: 'H', pos: 'WR' },
];
const flat = { QB: 6, RB: 6, WR: 6, TE: 6 };

test('opening picks are best available', () => {
  const r = mockDraft({ order: [{ rid: 1 }, { rid: 2 }], board, posRank: { 1: { ...flat, WR: 1 }, 2: { ...flat, QB: 1 } }, teams: 12 });
  assert.deepEqual(r.map((x) => x.player.name), ['A', 'B']);
  assert.equal(r[1].reason, 'bpa');
});

test('a team stacked at QB passes on a QB for its weakest position', () => {
  const order = [{ rid: 9 }, { rid: 9 }, { rid: 9 }, { rid: 4 }];
  // rid 4 has the best QB room and the worst RB room: B (QB) is next on the board but C (RB) fits.
  const r = mockDraft({ order, board, posRank: { 9: flat, 4: { QB: 1, RB: 12, WR: 6, TE: 6 } }, teams: 12, bpaPicks: 0 });
  assert.equal(r[3].player.pos, 'RB');
  assert.equal(r[3].reason, 'need');
});

test('need never reaches past the window', () => {
  const order = [{ rid: 4 }];
  const r = mockDraft({ order, board, posRank: { 4: { QB: 1, RB: 1, WR: 1, TE: 12 } }, teams: 12, bpaPicks: 0, window: 3 });
  assert.notEqual(r[0].player.pos, 'TE');
});

test('every prospect is used once', () => {
  const order = Array.from({ length: 8 }, (_, i) => ({ rid: (i % 4) + 1 }));
  const r = mockDraft({ order, board, posRank: {}, teams: 4 });
  assert.equal(new Set(r.map((x) => x.player.name)).size, 8);
});

// ---- drafting the way past drafts went ----------------------------------------------------------
import fs from 'node:fs';
import { draftHistory, marketBoard, mockMix } from '../lib/mock.js';

// Three made-up classes of 24 picks. The first QB goes 10th, 11th or 12th; the second around 20.
const pastClass = (c, qbAt) => Array.from({ length: 24 }, (_, i) => ({ c, rk: i + 1, src: 'sleeper', p: qbAt.includes(i + 1) ? 'QB' : (i + 1) % 8 === 0 ? 'TE' : i % 2 ? 'WR' : 'RB' }));
const past = [...pastClass(2021, [10, 20]), ...pastClass(2022, [11, 19]), ...pastClass(2023, [12, 21])];
const H = draftHistory(past, { picks: 24, minReal: 3 });
const order24 = Array.from({ length: 24 }, (_, i) => ({ rid: (i % 12) + 1 }));
// A general board that loves quarterbacks: four of the top six.
const qbBoard = Array.from({ length: 30 }, (_, i) => ({ name: `P${i + 1}`, pos: [0, 2, 3, 5, 18, 26].includes(i) ? 'QB' : i % 9 === 8 ? 'TE' : i % 2 ? 'WR' : 'RB' }));

test('history: where each position goes, and how many are gone by each pick', () => {
  assert.deepEqual(H.classes, [2021, 2022, 2023]);
  assert.equal(H.slot.QB[0], 11);
  assert.equal(H.slot.QB[1], 20);
  assert.deepEqual([H.cum.QB.max[8], H.cum.QB.max[11], H.cum.QB.min[11], H.cum.QB.max[23]], [0, 1, 1, 2]);
  assert.ok(Math.abs(H.cum.QB.mean[10] - 2 / 3) < 1e-9);
});

test('history: classes with estimated order are left out when enough real ones exist', () => {
  const h = draftHistory([...past, ...pastClass(2019, [1, 2]).map((p) => ({ ...p, src: 'est' }))], { picks: 24, minReal: 3 });
  assert.deepEqual(h.classes, [2021, 2022, 2023]);
  assert.deepEqual(draftHistory(past, { picks: 24, minReal: 4 }).classes, [2021, 2022, 2023], 'too few real ones: use what there is');
  assert.equal(draftHistory([], {}), null);
});

test('without a history the board is walked as given: four quarterbacks in round one', () => {
  const r = mockDraft({ order: order24, board: qbBoard, posRank: {}, teams: 12 });
  assert.equal(r.slice(0, 12).filter((x) => x.player.pos === 'QB').length, 4);
  assert.equal(r[0].player.name, 'P1');
});

test('with a history quarterbacks wait for the point past drafts took them', () => {
  const r = mockDraft({ order: order24, board: qbBoard, posRank: {}, teams: 12, history: H });
  const qbPicks = r.map((x, i) => (x.player.pos === 'QB' ? i + 1 : 0)).filter(Boolean);
  assert.ok(qbPicks[0] >= 10, `first QB at ${qbPicks[0]}`);
  assert.equal(r.slice(0, 12).filter((x) => x.player.pos === 'QB').length, 1, 'no past draft had two in round one');
  assert.equal(r.find((x) => x.player.pos === 'QB').player.name, 'P1', 'the best QB is still the first QB');
  assert.ok(r[0].held.includes('QB'), 'the first pick passed on a quarterback');
  assert.equal(r.find((x) => x.player.name === 'P1').slid, true, 'and that quarterback is marked as having slid');
  assert.equal(r[0].slid, false);
  assert.equal(new Set(r.map((x) => x.player.name)).size, 24);
});

test('need still decides between prospects the pace allows', () => {
  const posRank = Object.fromEntries(order24.slice(0, 12).map((o) => [o.rid, { ...flat }]));
  posRank[5] = { QB: 6, RB: 1, WR: 6, TE: 12 };
  const r = mockDraft({ order: order24, board: qbBoard, posRank, teams: 12, history: H });
  assert.notEqual(r[4].player.pos, 'RB', 'the team with the best RB room does not take a back');
});

test('market board: a quarterback ranked first is expected later than first', () => {
  const mb = marketBoard(qbBoard, H);
  const qb1 = mb.find((p) => p.name === 'P1');
  assert.ok(qb1.expected > 2 && qb1.marketRank > 1);
  assert.equal(mb.find((p) => p.name === 'P2').expected, 2, 'backs and receivers keep their board rank');
});

test('mix: positions a round of the mock took, beside the usual', () => {
  const r = mockDraft({ order: order24, board: qbBoard, posRank: {}, teams: 12, history: H });
  const mix = mockMix(r, 12, H);
  assert.equal(mix.length, 2);
  assert.equal(Object.values(mix[0].mock).reduce((a, b) => a + b, 0), 12);
  assert.equal(mix[0].usual.QB, 1);
  assert.equal(mix[1].usual.QB, 1);
  assert.equal(mockMix(r, 12, null)[0].usual, null);
});

test('page state: no key is declared twice (a second one silently replaces the first)', () => {
  const src = fs.readFileSync(new URL('../dossier/dossier.js', import.meta.url), 'utf8');
  const a = src.indexOf('const S = {'), b = src.indexOf('\n};', a);
  const top = src.slice(a, b).split('\n').filter((l) => /^  [a-zA-Z_]/.test(l)).flatMap((l) => { const out = []; let depth = 0, tok = ''; for (const ch of l.trim()) { if ('{[('.includes(ch)) depth++; else if ('}])'.includes(ch)) depth--; else if (ch === ':' && depth === 0) { const m = /([a-zA-Z_]\w*)\s*$/.exec(tok); if (m) out.push(m[1]); tok = ''; continue; } else if (ch === ',' && depth === 0) { tok = ''; continue; } tok += ch; } return out; });
  assert.ok(top.length > 10);
  assert.deepEqual(top.filter((k, i) => top.indexOf(k) !== i), []);
});
