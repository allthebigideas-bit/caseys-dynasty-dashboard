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
  raw.nfl = { ...raw.nfl, week: 18 }; // the playoffs are over
  const before = model(raw);
  const next = Math.min(...before.picks.map((p) => p.season)); // next year's draft
  const slotOf = (m) => Object.fromEntries(m.picks.filter((p) => p.season === next && p.round === 1).map((p) => [p.orig, p.slot]));
  const [s1, s2, s3, s4, s5, s6] = [...before.teams].sort((a, b) => b.w - a.w || b.pf - a.pf).slice(0, 6).map((t) => t.rid);
  const missed = before.teams.map((t) => t.rid).filter((rid) => ![s1, s2, s3, s4, s5, s6].includes(rid));
  // The bottom seed wins it all (the league re-seeds: 1 v 6 and 2 v 4 in the semifinals);
  // the top seed loses its semifinal and then the third-place game.
  const game = (a, b, w) => ({ r: 1, m: 1, t1: a, t2: b, w, l: w === a ? b : a });
  raw.brackets = { winners: [game(s3, s6, s6), game(s4, s5, s4), game(s1, s6, s6), game(s2, s4, s2), game(s3, s5, s3), game(s6, s2, s6), game(s1, s4, s4)], losers: [] };
  const m = model(raw);
  assert.equal(m.draftOrderFrom, 'playoffs');
  const was = slotOf(before), now = slotOf(m);
  assert.deepEqual(missed.map((rid) => now[rid]), missed.map((rid) => was[rid]), 'teams that missed the playoffs keep their picks');
  assert.deepEqual(missed.map((rid) => now[rid]).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([s5, s3, s1, s4, s2, s6].map((rid) => now[rid]), [7, 8, 9, 10, 11, 12], '6th place picks 7th, the champion picks last');
});

test('model: league trades are graded with the trade maths picked, KTC\'s adjustment by default', async () => {
  const raw = await rawFor();
  const ktc = model(raw), roster = model(raw, { prefs: { tradeMath: { method: 'roster', p: 1.54 } } }), plain = model(raw, { prefs: { tradeMath: { method: 'sum' } } });
  const two = (m) => m.leagueTrades.filter((t) => t.rids.length === 2 && t.now);
  assert.ok(two(ktc).length > 0);
  assert.ok(two(ktc).every((t) => t.now.math === 'ktc'));
  assert.ok(two(roster).every((t) => t.now.math === 'roster'));
  for (const t of two(roster)) {
    const p = plain.leagueTrades.find((x) => x.id === t.id);
    for (const r of t.rids) {
      assert.equal(t.now[r].raw, p.now[r].got, 'the pieces are worth the same before the maths');
      assert.ok(t.now[r].got <= t.now[r].raw, 'roster spots never add value');
      assert.equal(t.now[r].adj, t.now[r].got - t.now[r].raw);
      if (t.recv[r].filter((a) => a.v > 0).length === 1) assert.equal(t.now[r].got, t.now[r].raw, 'one piece keeps its value');
    }
  }
  assert.ok(two(roster).some((t) => t.rids.some((r) => t.now[r].adj < 0)), 'some deal has a side with several pieces');
});

test('model: a traded pick that has been used carries the player it became', async () => {
  const m = model(await rawFor());
  const used = m.leagueTrades.flatMap((t) => t.rids.flatMap((r) => t.recv[r])).filter((a) => a.kind === 'pick' && a.became);
  assert.ok(used.length > 0, 'the fixture has trades of picks since drafted');
  for (const a of used) {
    assert.match(a.no, /^\d\.\d\d$/, 'its slot');
    assert.ok(a.becameName, 'the name the trade pages show in "became ..."');
  }
});

test('model: starter points from trades count playoff weeks, for teams that had a game', async () => {
  const base = await rawFor();
  const gained = (raw) => { const m = model(raw); return m.leagueTrades.reduce((t, nt) => t + nt.rids.reduce((u, r) => u + ((nt.pts && nt.pts[r] && nt.pts[r].gained) || 0), 0), 0); };
  const last = Math.max(...Object.keys(base.matchups).map(Number).filter((w) => (base.matchups[w] || []).some((x) => x.points > 0) && w < base.nfl.week));
  const at = (week15) => { const raw = structuredClone(base); raw.nfl.week = 16; if (week15) raw.matchups[15] = week15; return raw; };
  const game = structuredClone(base.matchups[last]).map((x, i) => ({ ...x, matchup_id: Math.floor(i / 2) + 1 }));
  const without = gained(at(null)), withPlayoffs = gained(at(game));
  assert.ok(withPlayoffs > without, `a playoff week adds starter points (${without} -> ${withPlayoffs})`);
  assert.equal(gained(at(game.map((x) => ({ ...x, matchup_id: null })))), without, 'a week with no game adds nothing');
});

test('sync: during the NFL playoffs every fantasy week counts as finished', async () => {
  const post = structuredClone(rest);
  post['/state/nfl'] = { ...post['/state/nfl'], season_type: 'post', week: 1 };
  const sleeper = fixtureSleeper({ login: { userId: loginId, displayName: username }, rest: post, gql });
  const raw = await createSync({ sleeper, store: memoryStore({ dossierSettings: {} }) }).syncLeague();
  assert.equal(raw.nfl.week, 18);
  assert.ok(model(raw).teams.some((t) => t.pf > 0), 'the regular season is still there');
});
