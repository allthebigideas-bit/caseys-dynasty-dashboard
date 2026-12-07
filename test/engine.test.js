// The waiver engine, driven from arming to claim with no Chrome: an in-memory
// store, the fixture Sleeper adapter, stand-in alarms and power, a clock the
// test moves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../lib/engine.js';
import { fixtureSleeper } from '../lib/sleeper-port.js';
import { memoryStore } from '../lib/store.js';
import { nextWindowStart, leagueKey } from '../lib/util.js';

const UID = leagueKey('L');
const T0 = new Date(2026, 10, 16, 20, 0, 0).getTime(); // a Monday evening, local time
const MIN = 60e3, HOUR = 3600e3;

// Roster 8 belongs to u8 and is co-owned by u9. A and B are free agents; X and Y are on roster 8.
const rosters = () => [
  { roster_id: 8, owner_id: 'u8', co_owners: ['u9'], players: ['X', 'Y', 'Z'] },
  { roster_id: 1, owner_id: 'u1', co_owners: null, players: ['Q'] },
];
const league = { uid: UID, platform: 'sleeper', leagueId: 'L', name: 'Test League', rosterId: 8, ownerUserId: 'u8', waiverDay: 3, rosterPlayers: [{ id: 'X', name: 'Xavier' }, { id: 'Y', name: 'Yuri' }] };
const plan = { drops: ['X', 'OPEN'], targets: [{ id: 'A', name: 'Abe' }, { id: 'B', name: 'Ben' }, { name: 'Nobody Known' }] };

function setup({ login = { token: 't', userId: 'u8', displayName: 'Eight' }, plans = { [UID]: plan }, leagues = { [UID]: league }, claim = null } = {}) {
  const clock = { t: T0 };
  const world = { login, rest: { '/league/L/rosters': rosters() }, waivers: ['w1'] };
  const sleeper = fixtureSleeper({ rest: world.rest, waivers: () => world.waivers, claim });
  sleeper.login = async () => structuredClone(world.login);
  const store = memoryStore({ plans, leagues });
  const alarms = { made: [], async get() { return null; }, async create(name, o) { this.made.push([name, o]); } };
  const power = { awake: null, requestKeepAwake() { this.awake = true; }, releaseKeepAwake() { this.awake = false; } };
  const notes = [];
  const engine = createEngine({ store, sleeper, alarms, power, now: () => clock.t, notify: (title, body) => notes.push(body) });
  const saved = async () => (await store.get('plans'))[UID];
  const logged = async () => (await store.get('log', [])).map((e) => e.msg);
  return { engine, store, sleeper, alarms, power, clock, world, notes, saved, logged };
}

test('engine: arming needs targets, drop spots and a login', async () => {
  await assert.rejects(setup({ plans: { [UID]: { ...plan, targets: [{ name: 'Nobody Known' }] } } }).engine.arm(UID), /at least one target/);
  await assert.rejects(setup({ plans: { [UID]: { ...plan, drops: [] } } }).engine.arm(UID), /at least one drop spot/);
  await assert.rejects(setup({ login: {} }).engine.arm(UID), /No Sleeper login/);
  await assert.rejects(setup({ leagues: {} }).engine.arm(UID), /isn't set up for waiver claims/);
});

test('engine: arming warns when the login expires before the run ends', async () => {
  const { engine, logged } = setup({ login: { token: 't', userId: 'u8', exp: T0 + HOUR } });
  const { warnings } = await engine.arm(UID);
  assert.ok(warnings.some((w) => /login expires/.test(w)));
  assert.ok(warnings.some((w) => /Nobody Known/.test(w)), 'and names targets it could not match');
  assert.ok((await logged()).some((m) => /login expires/.test(m)));
});

test('engine: arming schedules the next waiver window', async () => {
  const { engine, alarms, power, saved } = setup();
  const { run } = await engine.arm(UID);
  assert.equal(run.windowStart, nextWindowStart('00:55', 4, T0, 3), 'the league\'s waiver morning, at the plan\'s start time');
  assert.equal(run.phase, 'waiting');
  assert.deepEqual(run.snapshot.ids, ['w1']);
  assert.deepEqual(alarms.made, [['wv-tick', { periodInMinutes: 1 }]]);
  assert.equal(power.awake, true, 'the computer is kept awake while a run is armed');
  assert.equal((await saved()).run.phase, 'waiting');
});

test('engine: a tick claims once waivers have run, and records the run', async () => {
  const { engine, sleeper, clock, world, saved, logged, power, notes } = setup();
  const { run } = await engine.arm(UID);
  clock.t = run.windowStart - MIN;
  await engine.tick();
  assert.equal((await saved()).run.phase, 'waiting');
  assert.equal(sleeper.claims.length, 0);

  clock.t = run.windowStart + MIN; // window open, no new processed claims yet
  await engine.tick();
  assert.equal((await saved()).run.phase, 'watching');
  assert.equal(sleeper.claims.length, 0);

  world.waivers = ['w1', 'w2']; // the league's waivers have processed
  clock.t += MIN;
  await engine.tick();
  assert.deepEqual(sleeper.claims, [
    { leagueId: 'L', rosterId: 8, addId: 'A', dropId: 'X' },
    { leagueId: 'L', rosterId: 8, addId: 'B', dropId: null },
  ], 'targets in order, into the drop spots in order');
  const p = await saved();
  assert.equal(p.run, null);
  assert.deepEqual(p.lastRun.claimed.map((c) => [c.name, c.dropName]), [['Abe', 'Xavier'], ['Ben', null]]);
  assert.equal(p.lastRun.mode, 'detected');
  assert.equal(p.lastRun.phase, 'done');
  assert.ok((await logged()).some((m) => /Done\. All spots filled\. Added: Abe, Ben\./.test(m)));
  assert.ok(notes.includes('Done. Added: Abe, Ben.'));
  assert.equal(power.awake, false);
});

test('engine: a target someone else rostered is skipped', async () => {
  const { engine, sleeper, clock, world, saved } = setup();
  const { run } = await engine.arm(UID);
  world.rest['/league/L/rosters'][1].players.push('A');
  world.waivers = ['w1', 'w2'];
  clock.t = run.windowStart + MIN;
  await engine.tick();
  assert.deepEqual(sleeper.claims.map((c) => c.addId), ['B']);
  assert.equal((await saved()).lastRun.skipped.A, 'rostered by another team');
});

test('engine: a dry run plans the adds and sends nothing', async () => {
  const { engine, sleeper } = setup();
  assert.deepEqual(await engine.dryRun(UID), ['Add Abe (dropping Xavier)', 'Add Ben (into an open spot)', "Can't find Nobody Known in this league"]);
  assert.equal(sleeper.claims.length, 0);
});

test('engine: disarming clears the run', async () => {
  const { engine, saved, power, logged } = setup();
  await engine.arm(UID);
  await engine.disarm(UID);
  const p = await saved();
  assert.equal(p.run, null);
  assert.equal(p.lastRun.lastMsg, 'Disarmed by you');
  assert.equal(power.awake, false);
  assert.ok((await logged()).includes('Disarmed.'));
});

test('engine: a plan is saved through the engine and comes back', async () => {
  const { engine, saved } = setup({ plans: {} });
  const back = await engine.savePlan(UID, { drops: ['Y'], targets: [{ id: 'B', name: 'Ben' }], startCheck: '01:30' });
  assert.deepEqual(back.drops, ['Y']);
  assert.equal(back.startCheck, '01:30');
  assert.equal(back.giveUpHours, 4, 'fields not sent keep their defaults');
  assert.deepEqual(await saved(), back);
});

test('engine: a plan saved during a run keeps the run\'s progress', async () => {
  const { engine, saved } = setup();
  const { run } = await engine.arm(UID);
  const back = await engine.savePlan(UID, { targets: [{ id: 'B', name: 'Ben' }], run: null, lastRun: { forged: true } });
  assert.deepEqual(back.targets, [{ id: 'B', name: 'Ben' }]);
  assert.equal(back.run.windowStart, run.windowStart, 'the page cannot overwrite a run');
  assert.equal(back.lastRun, null);
  assert.equal((await saved()).run.armedAt, run.armedAt);
});

test('engine: a tick stops the run when the login no longer owns the team', async () => {
  const { engine, sleeper, clock, world, saved, logged } = setup();
  const { run } = await engine.arm(UID);
  world.login = { token: 't2', userId: 'u1', displayName: 'One' }; // someone else logged in overnight
  world.waivers = ['w1', 'w2'];
  clock.t = run.windowStart + MIN;
  await engine.tick();
  assert.equal(sleeper.claims.length, 0, 'nothing is claimed for a team the login does not own');
  const p = await saved();
  assert.equal(p.run, null);
  assert.equal(p.lastRun.lastMsg, 'Stopped: the Sleeper login no longer owns this team.');
  assert.ok((await logged()).some((m) => /no longer owns this team/.test(m)));
});

test('engine: a co-owner can arm, and the run stops once they are removed', async () => {
  const { engine, sleeper, clock, world, saved } = setup({ login: { token: 't', userId: 'u9' }, leagues: { [UID]: { ...league, ownerUserId: 'u9' } } });
  const { run } = await engine.arm(UID);
  world.rest['/league/L/rosters'][0].co_owners = []; // removed from the team overnight
  world.waivers = ['w1', 'w2'];
  clock.t = run.windowStart + MIN;
  await engine.tick();
  assert.equal(sleeper.claims.length, 0);
  assert.match((await saved()).lastRun.lastMsg, /no longer owns this team/);
});

test('engine: a league record with no owner details never opens the gate', async () => {
  const noOwner = { ...league, ownerUserId: undefined };
  await assert.rejects(setup({ leagues: { [UID]: noOwner } }).engine.arm(UID), /no owner details/);
  await assert.rejects(setup({ login: { token: 't', userId: 'u1' } }).engine.arm(UID), /different Sleeper account/);
  // A record that loses its owner details mid-run stops at the next tick.
  const { engine, store, sleeper, clock, world, saved } = setup();
  const { run } = await engine.arm(UID);
  await store.set('leagues', { [UID]: noOwner });
  world.waivers = ['w1', 'w2'];
  clock.t = run.windowStart + MIN;
  await engine.tick();
  assert.equal(sleeper.claims.length, 0);
  assert.match((await saved()).lastRun.lastMsg, /no longer owns this team/);
});
