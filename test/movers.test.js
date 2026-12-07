import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStore } from '../lib/store.js';
import { rankMovers, freeAgentMovers, alertText, seriesOf, refresh, check, RULE, POLL_MS, trendingUrl } from '../lib/movers.js';

// A (RB) is surging, B (WR) is steady at the top of the day's list, C (TE) is
// surging but owned, D is a kicker in a league with no kicker slot.
const lists = {
  [trendingUrl('add', 3)]: [{ player_id: 'A', count: 6000 }, { player_id: 'B', count: 5000 }, { player_id: 'C', count: 4000 }, { player_id: 'D', count: 3000 }, { player_id: 'E', count: 200 }],
  [trendingUrl('add', 24)]: [{ player_id: 'B', count: 40000 }, { player_id: 'A', count: 9000 }, { player_id: 'C', count: 8000 }, { player_id: 'D', count: 3500 }],
  [trendingUrl('drop', 24)]: [{ player_id: 'B', count: 700 }],
};
const fetchFn = (calls = []) => async (url) => { calls.push(url); return { ok: true, json: async () => lists[url] || [] }; };
const dict = { A: ['Al Runner', 'RB', 'SEA'], B: ['Bo Catch', 'WR', 'DEN'], C: ['Cy End', 'TE', 'NYG'], D: ['Di Boot', 'K', 'CHI'], E: ['Ed Deep', 'WR', ''] };
const league = { league_id: 'L1', roster_positions: ['QB', 'RB', 'WR', 'TE', 'FLEX', 'BN'] };
const rosters = [{ roster_id: 1, owner_id: 'u1', players: ['C'] }, { roster_id: 2, owner_id: 'u2', players: ['X'] }];
const raw = { league, rosters, me: { rosterId: 1 } };
const sleeper = (now = rosters) => ({ getAuth: async () => ({ token: 't', userId: 'u1' }), playersDict: async () => dict, leagueRosters: async () => now });
const own = () => 'own';
const T0 = 1_800_000_000_000;

test('movers: pace is the last 3 hours against the day', async () => {
  const snap = await refresh({ st: memoryStore(), fetchFn: fetchFn(), now: T0 });
  const rows = rankMovers(snap);
  assert.deepEqual(rows.map((r) => r.sid), ['A', 'B', 'C', 'D', 'E']);
  const [a, b, , , e] = rows;
  assert.ok(Math.abs(a.pace - (6000 / 3) / (9000 / 24)) < 1e-9);
  assert.equal(a.moving, true);
  assert.equal(b.moving, false, 'top of the day but at his average pace');
  assert.equal(b.d24, 700);
  assert.equal(e.a24, 200, 'off the 24-hour list: counted as at least his 3-hour adds');
  assert.equal(e.pace, 8);
  assert.equal(e.moving, false, `fewer than ${RULE.minAdds} adds`);
});

test('movers: free agents are unrostered players at positions the league uses', async () => {
  const snap = await refresh({ st: memoryStore(), fetchFn: fetchFn(), now: T0 });
  const fa = freeAgentMovers(rankMovers(snap), { rosters, league, dict });
  assert.deepEqual(fa.map((r) => r.sid), ['A'], 'C is rostered, D is a kicker, B and E are not moving');
  const t = alertText(fa, dict);
  assert.equal(t.title, 'Moving: Al Runner (RB, SEA)');
  assert.match(t.body, /6\.0k adds across Sleeper in the last 3 hours, 5\.3x his day's pace/);
});

test('movers: snapshots are reused while fresh and kept for two days', async () => {
  const st = memoryStore(), calls = [];
  await refresh({ st, fetchFn: fetchFn(calls), now: T0 });
  await refresh({ st, fetchFn: fetchFn(calls), now: T0 + 5 * 60e3 });
  assert.equal(calls.length, 3, 'one snapshot is three requests; the second call reused it');
  await refresh({ st, fetchFn: fetchFn(calls), now: T0 + POLL_MS });
  await refresh({ st, fetchFn: fetchFn(calls), now: T0 + 49 * 3600e3 });
  const hist = await st.get('movers:hist');
  assert.equal(hist.length, 1, 'snapshots older than two days are dropped');
  assert.deepEqual(seriesOf([{ a3: { A: 1 } }, { a3: {} }, { a3: { A: 9 } }], 'A'), [1, 0, 9]);
});

test('movers: the own team is told once about a free agent that starts to move', async () => {
  const st = memoryStore({ 'dossier:raw': raw });
  const sent = [];
  const deps = { st, fetchFn: fetchFn(), notify: (title, body) => sent.push({ title, body }), sleeper: sleeper(), ownTeam: own };
  const r1 = await check({ ...deps, now: T0 });
  assert.deepEqual(r1.alerted, ['A']);
  assert.equal(sent.length, 1);
  assert.equal((await st.get('alerts:feed'))[0].kind, 'mover');
  // Same snapshot again, then a new snapshot inside the quiet period: no repeat.
  await check({ ...deps, now: T0 + 60e3 });
  const r3 = await check({ ...deps, now: T0 + POLL_MS });
  assert.deepEqual(r3.alerted, []);
  assert.equal(sent.length, 1);
  const r4 = await check({ ...deps, now: T0 + RULE.quietMs + POLL_MS });
  assert.deepEqual(r4.alerted, ['A'], 'still moving three days later: worth saying again');
});

test('movers: quiet when he was just claimed, alerts are off, or the team is not the login\'s', async () => {
  const sent = [];
  const notify = (title) => sent.push(title);
  const claimed = [...rosters, { roster_id: 3, owner_id: 'u3', players: ['A'] }];
  const r1 = await check({ st: memoryStore({ 'dossier:raw': raw }), fetchFn: fetchFn(), notify, sleeper: sleeper(claimed), ownTeam: own, now: T0 });
  assert.deepEqual(r1.alerted, [], 'today\'s rosters have him');
  const r2 = await check({ st: memoryStore({ 'dossier:raw': raw, 'movers:alerts': { on: false, at: 0, told: {} } }), fetchFn: fetchFn(), notify, sleeper: sleeper(), ownTeam: own, now: T0 });
  assert.equal(r2.quiet, 'alerts are off');
  const r3 = await check({ st: memoryStore({ 'dossier:raw': raw }), fetchFn: fetchFn(), notify, sleeper: sleeper(), ownTeam: () => 'other', now: T0 });
  assert.equal(r3.quiet, 'not the own team');
  const st = memoryStore({ 'dossier:raw': raw });
  const r4 = await check({ st, fetchFn: fetchFn(), notify, sleeper: { ...sleeper(), getAuth: async () => ({ token: null }) }, ownTeam: own, now: T0 });
  assert.equal(r4.quiet, 'not the own team');
  assert.equal(sent.length, 0);
  assert.ok(await st.get('movers:last'), 'the snapshot is still taken for the page');
});
