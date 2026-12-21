// The league model, built from the recorded test league. Each test checks one
// outcome; nothing here compares the whole model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSync } from '../lib/sync.js';
import { fixtureSleeper } from '../lib/sleeper-port.js';
import { memoryStore } from '../lib/store.js';
import { buildModel } from '../lib/intel.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`fixtures/sleeper/${name}`, import.meta.url)));
const rest = fixture('rest.json');
const gql = fixture('gql.json');
const { leagueId, loginId, rivalId, username } = fixture('league.json');
const LOGIN_ROSTER = 8, RIVAL_ROSTER = 1;
const NOW = Date.parse('2026-11-17T12:00:00Z'); // the day the fixtures were recorded

async function rawFor(settings = {}) {
  const sleeper = fixtureSleeper({ login: { userId: loginId, displayName: username }, rest, gql });
  return createSync({ sleeper, store: memoryStore({ dossierSettings: settings }) }).syncLeague();
}

// Made-up values: every player gets a fixed number from his ID, every pick a
// number from its round, so a trade's value can be worked out by hand.
const hash = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const valueOf = (sid) => 1000 + (hash(sid) % 6000);
function bookAndDict(raw) {
  const ids = new Set(raw.rosters.flatMap((r) => r.players || []));
  for (const t of raw.gql.trades || []) for (const sid of Object.keys(t.adds || {})) ids.add(sid);
  const book = { players: {}, picks: {}, fcToKtc: 1, primary: 'KeepTradeCut', ktcTop: 9999 };
  const dict = {};
  for (const sid of ids) {
    book.players[sid] = [valueOf(sid), null, null, null, null, null, null, null];
    dict[sid] = [`Player ${sid}`, ['QB', 'RB', 'WR', 'TE'][hash(sid) % 4], 'KC', 25, null, 3, 1];
  }
  for (const y of [2026, 2027, 2028, 2029]) for (const r of [1, 2, 3, 4]) for (const tier of ['early', 'mid', 'late']) book.picks[`${y} ${r} ${tier}`] = [6000 - r * 1200, null];
  return { book, dict };
}
const model = (raw, extra = {}) => buildModel(raw, { ...bookAndDict(raw), now: NOW, ...extra });

test('model: "me" is the viewed team', async () => {
  const m = model(await rawFor());
  assert.equal(m.me, LOGIN_ROSTER);
  assert.deepEqual(m.teams.filter((t) => t.isMe).map((t) => t.userId), [loginId]);
});

test('model: while viewing as, "me" is the viewed team, not the login', async () => {
  const m = model(await rawFor({ leagueId, teamUserId: rivalId }));
  assert.equal(m.me, RIVAL_ROSTER);
  assert.deepEqual(m.teams.filter((t) => t.isMe).map((t) => t.userId), [rivalId]);
  assert.equal(m.teams.find((t) => t.rid === LOGIN_ROSTER).isMe, false, "the login's own team is just another team");
});

test('model: the team list has every roster under its owner\'s name', async () => {
  const raw = await rawFor();
  const m = model(raw);
  assert.deepEqual(m.teams.map((t) => t.rid).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const names = Object.fromEntries(rest[`/league/${leagueId}/users`].map((u) => [u.user_id, u.display_name]));
  for (const r of rest[`/league/${leagueId}/rosters`]) {
    const t = m.teams.find((x) => x.rid === r.roster_id);
    assert.equal(t.userId, r.owner_id);
    assert.equal(t.name, names[r.owner_id]);
  }
  assert.equal(m.teams.find((t) => t.rid === LOGIN_ROSTER).name, username);
});

test('model: a trade is valued from what each side received', async () => {
  const m = model(await rawFor());
  // One player each way, plus 50 of waiver budget, between rosters 2 and 5.
  const t = m.leagueTrades.find((x) => x.id === '1428233437059256321');
  assert.deepEqual(t.rids, [2, 5]);
  assert.deepEqual(t.recv[2].map((a) => a.id), ['7543']);
  assert.deepEqual(t.recv[5].map((a) => a.id), ['7567']);
  assert.equal(t.recv[2][0].v, valueOf('7543'));
  assert.equal(t.now[2].raw, valueOf('7543'));
  assert.equal(t.now[5].raw, valueOf('7567'));
  assert.equal(t.now[5].got, t.now[2].gave, "one side's haul is the other side's cost");
  assert.equal(t.winner, t.now[5].got > t.now[2].got ? 5 : 2);
});

test('model: a traded pick belongs to the team that holds it now', async () => {
  const raw = await rawFor();
  const m = model(raw);
  const moved = raw.tradedPicks.filter((p) => Number(p.season) > Number(raw.league.season) && p.owner_id !== p.roster_id);
  assert.ok(moved.length > 0, 'the test league has traded future picks');
  for (const p of moved) {
    const is = (x) => x.season === Number(p.season) && x.round === p.round && x.orig === p.roster_id;
    const holder = m.teams.find((t) => t.rid === p.owner_id).picks.filter(is);
    assert.equal(holder.length, 1, `${p.season} round ${p.round} from roster ${p.roster_id} is with roster ${p.owner_id}`);
    assert.equal(holder[0].traded, true);
    assert.equal(m.teams.find((t) => t.rid === p.roster_id).picks.filter(is).length, 0, 'and no longer with the team it started with');
  }
});

test('model: a trade is snapshotted once', async () => {
  const raw = await rawFor();
  const first = model(raw);
  const id = '1428233437059256321';
  assert.deepEqual(first.snapUpdates[id].vals, { 'p:7543': valueOf('7543'), 'p:7567': valueOf('7567') }, 'a new trade comes back with the values on the day');
  const again = model(raw, { snaps: first.snapUpdates });
  assert.deepEqual(again.snapUpdates, {}, 'a trade already snapshotted is not returned again');
});

test('model: the trade block leaves out a pick its lister has since traded away', async () => {
  const listed = gql[`leaguePlayers:${leagueId}`];
  const stale = listed.find((p) => p.player_id === '10,2027,2'); // roster 5 listed it, then traded it to roster 6
  assert.equal(stale.settings.otb, 5);
  const m = model(await rawFor());
  assert.deepEqual(m.block.map((b) => [b.rid, b.id]), [[6, '10219'], [2, '10229'], [9, '10213']], 'newest listing first');
  assert.ok(!m.block.some((b) => b.kind === 'pick'));
});

test('model: in the playoffs, playoff teams pick in reverse order of their playoff finish', async () => {
  const raw = await rawFor();
  const before = model(raw);
  const next = Math.min(...before.picks.map((p) => p.season)); // next year's draft
  const slotOf = (m) => Object.fromEntries(m.picks.filter((p) => p.season === next && p.round === 1).map((p) => [p.orig, p.slot]));
  const was = slotOf(before);
  const order = Object.entries(was).sort((a, b) => a[1] - b[1]).map(([rid]) => Number(rid));
  const out = order.slice(0, 6), [s6, s5, s4, s3, s2, s1] = order.slice(6); // playoff teams, worst projected finish first
  // The bottom seed wins it all; the top seed loses its first game and then the third-place game.
  raw.brackets = { winners: [
    { r: 1, m: 1, t1: s3, t2: s6, w: s6, l: s3 }, { r: 1, m: 2, t1: s4, t2: s5, w: s4, l: s5 },
    { r: 2, m: 3, t1: s1, t2: s6, w: s6, l: s1 }, { r: 2, m: 4, t1: s2, t2: s4, w: s2, l: s4 }, { r: 2, m: 5, t1: s3, t2: s5, w: s3, l: s5, p: 5 },
    { r: 3, m: 6, t1: s6, t2: s2, w: s6, l: s2, p: 1 }, { r: 3, m: 7, t1: s1, t2: s4, w: s4, l: s1, p: 3 },
  ], losers: [] };
  const m = model(raw);
  assert.equal(m.draftOrderFrom, 'playoffs');
  const now = slotOf(m);
  assert.deepEqual(out.map((rid) => now[rid]), out.map((rid) => was[rid]), 'teams that missed the playoffs keep their picks');
  assert.deepEqual([s5, s3, s1, s4, s2, s6].map((rid) => now[rid]), [7, 8, 9, 10, 11, 12], '6th place picks 7th, the champion picks last');
});
