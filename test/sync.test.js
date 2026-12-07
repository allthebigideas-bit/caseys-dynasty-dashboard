import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSync } from '../lib/sync.js';
import { fixtureSleeper } from '../lib/sleeper-port.js';
import { memoryStore } from '../lib/store.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`fixtures/sleeper/${name}`, import.meta.url)));
const rest = fixture('rest.json');
const gql = fixture('gql.json');
const { leagueId, loginId, rivalId, username } = fixture('league.json');

// In the test league the login (Pooptoad) has roster 8 and the rival roster 1.
const LOGIN_ROSTER = 8;
const RIVAL_ROSTER = 1;

const login = { userId: loginId, displayName: username };

function setup({ login: who = login, settings = {}, rest: recorded = rest } = {}) {
  const sleeper = fixtureSleeper({ login: who, rest: recorded, gql });
  const store = memoryStore({ dossierSettings: settings });
  return { sleeper, store, sync: createSync({ sleeper, store }) };
}

test('sync: by default the viewed team is the login\'s team', async () => {
  const { sync } = setup();
  const raw = await sync.syncLeague();
  assert.equal(raw.me.userId, loginId);
  assert.equal(raw.me.rosterId, LOGIN_ROSTER);
  assert.equal(raw.me.viaLogin, true);
  assert.equal(String(raw.league.league_id), leagueId);
});

test('sync: a team picked in Settings is the viewed team', async () => {
  const { sync } = setup({ settings: { leagueId, teamUserId: rivalId } });
  const raw = await sync.syncLeague();
  assert.equal(raw.me.userId, rivalId);
  assert.equal(raw.me.rosterId, RIVAL_ROSTER);
  assert.equal(raw.me.viaLogin, false);
  assert.equal(raw.me.loginId, loginId);
});

test('sync: logged out, the team comes from the username in Settings', async () => {
  const { sync } = setup({ login: {}, settings: { username } });
  const raw = await sync.syncLeague();
  assert.equal(raw.me.rosterId, LOGIN_ROSTER);
  assert.equal(raw.me.loginId, null);
});

test('sync: offers are fetched for the own team', async () => {
  const { sync, sleeper } = setup();
  const raw = await sync.syncLeague();
  assert.ok(sleeper.calls.includes(`trades:${leagueId}`));
  assert.equal(raw.gql.ok, true);
  assert.equal(raw.gql.trades.length, gql[`trades:${leagueId}`].length);
});

test('sync: viewing as, offers are never asked for', async () => {
  const { sync, sleeper } = setup({ settings: { leagueId, teamUserId: rivalId } });
  const raw = await sync.syncLeague();
  assert.ok(!sleeper.calls.includes(`trades:${leagueId}`));
  assert.equal(raw.gql.skipped, true);
  assert.match(raw.gql.error, /Offers only show for the team that belongs/);
});

test('sync: logged out, offers are never asked for', async () => {
  const { sync, sleeper } = setup({ login: {}, settings: { username } });
  const raw = await sync.syncLeague();
  assert.ok(!sleeper.calls.includes(`trades:${leagueId}`));
  assert.equal(raw.gql.skipped, true);
  assert.match(raw.gql.error, /Log in to sleeper\.com/);
});

test('sync: the trade block loads whoever the viewed team is', async () => {
  const { sync } = setup({ settings: { leagueId, teamUserId: rivalId } });
  const raw = await sync.syncLeague();
  assert.equal(raw.block.ok, true);
  assert.deepEqual(raw.block.items.map((p) => p.player_id), gql[`leaguePlayers:${leagueId}`].map((p) => p.player_id));
});

test('sync: the own team\'s league is registered for waivers', async () => {
  const { sync, store } = setup();
  await sync.syncLeague();
  const rec = (await store.get('leagues', {}))[`sleeper:${leagueId}`];
  assert.equal(rec.rosterId, LOGIN_ROSTER);
  assert.equal(rec.ownerUserId, loginId);
  assert.equal(rec.leagueId, leagueId);
});

test('sync: viewing as or logged out, no league is registered for waivers', async () => {
  for (const opts of [{ settings: { leagueId, teamUserId: rivalId } }, { login: {}, settings: { username } }]) {
    const { sync, store } = setup(opts);
    await sync.syncLeague();
    assert.deepEqual(await store.get('leagues', {}), {});
  }
});

test('sync: the synced league is saved as the league in Settings', async () => {
  const { sync } = setup();
  await sync.syncLeague();
  assert.equal((await sync.settings()).leagueId, leagueId);
});

test('sync: a co-owner\'s picked team is the own team', async () => {
  // The rival's roster with the login added as a co-owner.
  const path = `/league/${leagueId}/rosters`;
  const rosters = rest[path].map((r) => (r.roster_id === RIVAL_ROSTER ? { ...r, co_owners: [loginId] } : r));
  const { sync, sleeper, store } = setup({ settings: { leagueId, teamUserId: rivalId }, rest: { ...rest, [path]: rosters } });
  const raw = await sync.syncLeague();
  assert.equal(raw.me.rosterId, RIVAL_ROSTER);
  assert.ok(sleeper.calls.includes(`trades:${leagueId}`));
  const rec = (await store.get('leagues', {}))[`sleeper:${leagueId}`];
  assert.equal(rec.rosterId, RIVAL_ROSTER);
  assert.equal(rec.ownerUserId, loginId);
});

// ---- syncValues: everything it touches comes from what createSync is given ----

test('sync values: storage, Sleeper and the value sites all come through createSync', async () => {
  const season = Number(rest['/state/nfl'].season), week = Number(rest['/state/nfl'].week);
  const row = (id, pts) => ({ player_id: id, stats: { gp: 9, pts_ppr: pts, rec_yd: pts * 6, off_snp: 40 }, player: { position: 'WR' } });
  const stats = {
    [`projections:${season}:${week}`]: { 7543: { stats: { pts_ppr: 18 } } },
    [`stats:stats:${season}`]: [row('7543', 150)],
    [`stats:stats:${season - 1}`]: [row('7543', 210)],
    [`stats:projections:${season}`]: [row('7543', 240)],
    ...Object.fromEntries(Array.from({ length: week - 1 }, (_, i) => [`wkstats:${season}:${i + 1}`, [row('7543', 14 + i)]])),
  };
  const sleeper = fixtureSleeper({ login, rest: { ...rest, ...stats }, gql, players: { 7543: ['Seven', 'WR', 'KC', 25, '', 3, 1, null] } });
  const store = memoryStore({ dossierSettings: {} });
  const asked = [];
  const site = (name, data) => async (...args) => { asked.push(name); assert.equal(args[args.length - 1].store ?? store, store, `${name} is handed this sync's store`); return data; };
  const at = 1_800_000_000_000;
  const sources = {
    loadCrosswalk: site('crosswalk', { data: [], at }),
    loadKtc: site('ktc', { data: [], at }),
    loadFantasyCalc: site('fc', { data: [], at }),
    loadDpValues: site('dp', { data: { players: [], picks: [] }, at }),
    loadWeeklyEcr: site('fp', { data: { rows: [], source: 'stub', week }, at }),
    loadHistory: site('history', { byDate: {}, snaps: {} }),
    loadDraftIntel: site('draft', { classes: {} }),
    loadFpRookies: async () => { asked.push('rookies'); return { players: [], source: 'stub' }; },
  };
  const sync = createSync({ sleeper, store, sources });
  const raw = await sync.syncLeague();
  // No `chrome` exists under node: a step that went around the store would fail here.
  const out = await sync.syncValues(raw);
  const failed = Object.entries(out.status).filter(([, s]) => !s.ok).map(([k, s]) => `${k}: ${s.error}`);
  assert.deepEqual(failed.filter((f) => !f.startsWith('vot:')), [], 'every step ran');
  assert.ok(['crosswalk', 'ktc', 'fc', 'fp', 'history', 'draft', 'rookies'].every((n) => asked.includes(n)));

  for (const key of ['playersDict', `projections:${season}:${week}`, `stats:stats:${season}`, `stats:stats:${season - 1}`, `stats:projections:${season}`, `wkstats:${season}:1`, `wkstats:${season}:${week - 1}`]) {
    assert.ok(sleeper.calls.includes(key), `${key} was asked of the Sleeper port`);
  }
  assert.equal(out.prod.cur[7543][0], 9, 'games played, from the season stats the port served');
  assert.ok(out.prod.cur[7543][1] > 0, 'scored with the league\'s own settings');
  assert.deepEqual(out.proj, { 7543: { stats: { pts_ppr: 18 } } });
  // What it keeps, it keeps in the store it was given.
  assert.equal((await store.get('dossier:book')).status.prod.ok, true);
  assert.deepEqual(Object.keys((await store.get('dossier:weekly')).weeks).map(Number), Array.from({ length: week - 1 }, (_, i) => i + 1));
  assert.ok(await store.get(`src:proj:${season}:${week}`), 'projections are cached there');
  assert.ok(await store.get(`src:wkstats:${season}:1`), 'and each week of stats');
});
