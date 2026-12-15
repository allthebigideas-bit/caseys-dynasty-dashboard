import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collect, draftRecord, playerTable } from '../scripts/sleeper-wide/rookie-drafts.js';

const picks = (n) => Array.from({ length: n }, (_, i) => ({ pick_no: n - i, round: 1, player_id: String(100 + n - i) }));
const league = (id, prev, extra = {}) => ({ league_id: id, season: '2025', previous_league_id: prev, roster_positions: ['QB', 'RB', 'WR', 'TE', 'FLEX'], scoring_settings: { rec: 1, bonus_rec_te: 0.5 }, settings: { num_teams: 12 }, ...extra });
const draft = (id, rounds, status = 'complete') => ({ draft_id: id, season: '2025', status, type: 'linear', start_time: 5, settings: { rounds, teams: 12 } });

test('a finished four-round draft becomes a record in pick order', () => {
  const r = draftRecord(league('L1', '0'), draft('D1', 4), picks(48));
  assert.equal(r.r, 4); assert.equal(r.n, 12); assert.equal(r.sf, 0); assert.equal(r.tep, 0.5); assert.equal(r.ty, 'l');
  assert.deepEqual(r.p.slice(0, 2), ['101', '102']);
  assert.equal(draftRecord(league('L1', '0', { roster_positions: ['QB', 'SUPER_FLEX'] }), draft('D1', 4), picks(48)).sf, 1);
});

test('startups, unfinished and half-empty drafts are left out', () => {
  assert.equal(draftRecord(league('L1', '0'), draft('D1', 25), picks(300)), null);
  assert.equal(draftRecord(league('L1', '0'), draft('D1', 4, 'drafting'), picks(48)), null);
  assert.equal(draftRecord(league('L1', '0'), draft('D1', 4), picks(10)), null);
});

test('a league is followed back through its seasons, once', async () => {
  const api = {
    '/league/L3': league('L3', 'L2'), '/league/L2': league('L2', 'L1'), '/league/L1': league('L1', '0'),
    '/league/L3/drafts': [draft('D3', 4)], '/league/L2/drafts': [draft('D2', 4)], '/league/L1/drafts': [draft('D1', 25)],
    '/draft/D3/picks': picks(48), '/draft/D2/picks': picks(48),
  };
  const calls = [];
  const get = async (p) => { calls.push(p); return api[p] ?? null; };
  const state = { drafts: new Map(), seen: new Set() };
  const run = await collect(state, ['L3', 'L2'], { get });
  assert.deepEqual([...state.drafts.keys()].sort(), ['D2', 'D3']);
  assert.equal(run.leagues, 3);
  assert.equal(calls.filter((c) => c === '/league/L2').length, 1, 'the second seed was already walked');
  assert.ok(!calls.includes('/draft/D1/picks'), 'the startup draft is never read');
});

test('player table keeps only drafted players, with their rookie season', () => {
  const t = playerTable({ 101: { full_name: 'A B', position: 'WR', years_exp: 1, height: '73', weight: '200', college: 'X', birth_date: '2003-01-01' }, 999: { full_name: 'Z' } }, [{ p: ['101'] }], 2026);
  assert.deepEqual(t, { 101: ['A B', 'WR', 2025, '73', '200', 'X', '2003-01-01'] });
});

test("last season's seed is followed forward to this season's league", async () => {
  const api = {
    '/league/L2/users': [{ user_id: 'U1' }], '/user/U1/leagues/nfl/2026': [{ league_id: 'L3', previous_league_id: 'L2' }],
    '/league/L3': league('L3', 'L2'), '/league/L2': league('L2', '0'),
    '/league/L3/drafts': [draft('D3', 4)], '/league/L2/drafts': [draft('D2', 4)],
    '/draft/D3/picks': picks(48), '/draft/D2/picks': picks(48),
  };
  const get = async (p) => api[p] ?? null;
  const state = { drafts: new Map(), seen: new Set() };
  await collect(state, [{ id: 'L2', s: 2025 }], { get, season: 2026 });
  assert.deepEqual([...state.drafts.keys()].sort(), ['D2', 'D3']);
  assert.ok(state.ahead.has('L2'));
});
