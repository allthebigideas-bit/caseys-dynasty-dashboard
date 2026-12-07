import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leagueRecord, teamRows, studies, teamStats, seasonDone, eligible, quarter, activityOf } from '../lib/wide.js';
import { crawl, sleeperClient } from '../scripts/sleeper-wide/crawl.js';

const rest = JSON.parse(readFileSync(new URL('./fixtures/sleeper/rest.json', import.meta.url)));
const { leagueId } = JSON.parse(readFileSync(new URL('./fixtures/sleeper/league.json', import.meta.url)));
const now = rest[`/league/${leagueId}`];
const lastId = now.previous_league_id;
const last = rest[`/league/${lastId}`];

// A made-up 12-team league: team i scores 1500 - 40i. roster(i, over) builds one roster.
const roster = (i, over = {}) => ({ roster_id: i + 1, owner_id: `u${i}`, co_owners: null, settings: { wins: 12 - i, losses: 2 + i, ties: 0, fpts: 1500 - 40 * i, fpts_decimal: 50, fpts_against: 1300, fpts_against_decimal: 0, ppts: 1800 - 40 * i, total_moves: 0, ...over } });
// Team i made 24 - 2i pickups; the top two teams traded with each other once.
const txns = [
  ...Array.from({ length: 12 }, (_, i) => Array.from({ length: 24 - 2 * i }, (_, k) => ({ type: k % 2 ? 'waiver' : 'free_agent', status: 'complete', roster_ids: [i + 1], adds: { [`p${i}-${k}`]: i + 1 }, drops: null }))).flat(),
  { type: 'trade', status: 'complete', roster_ids: [1, 2], adds: { a: 1, b: 2 }, drops: { a: 2, b: 1 } },
  { type: 'waiver', status: 'failed', roster_ids: [12], adds: { z: 12 } },
  { type: 'commissioner', status: 'complete', roster_ids: [12], adds: { y: 12 } },
];
const activity = activityOf(txns);
const league = (over = {}, st = {}) => ({ league_id: 'L', season: '2025', sport: 'nfl', status: 'complete', total_rosters: 12, draft_id: 'D', settings: { type: 0, playoff_teams: 6, playoff_week_start: 15, best_ball: 0, ...st }, ...over });
const users = [{ user_id: 'u0', is_owner: true }, { user_id: 'u5', is_owner: false }];

test('wide: last season of the recorded league becomes a record', () => {
  assert.equal(seasonDone(now), false, 'this season is still being played');
  const rec = leagueRecord(last, rest[`/league/${lastId}/rosters`], rest[`/league/${lastId}/users`], { drafts: rest[`/league/${lastId}/drafts`] });
  assert.equal(rec.n, 12);
  assert.equal(rec.ty, 2);
  assert.equal(rec.s, 2025);
  const rows = teamRows(rec);
  assert.deepEqual(rows.map((r) => r.standing).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.ok(rows.some((r) => r.commish), 'a commissioner owns a team');
  assert.ok(rows.every((r) => r.slot === 0), 'draft slots are only kept for redraft snake drafts');
  assert.ok(rows.every((r) => r.pf > 0 && r.pa > 0));
});

test('wide: leagues that can\'t be compared are left out', () => {
  const rs = Array.from({ length: 12 }, (_, i) => roster(i));
  assert.ok(leagueRecord(league(), rs, users));
  assert.equal(eligible(league({}, { best_ball: 1 })), false);
  assert.equal(eligible(league({ total_rosters: 32 })), false);
  assert.equal(leagueRecord(league({ status: 'in_season' }, { last_scored_leg: 9 }), rs, users), null, 'regular season not finished');
  assert.ok(leagueRecord(league({ status: 'in_season' }, { last_scored_leg: 14 }), rs, users), 'regular season done, playoffs under way');
  assert.equal(leagueRecord(league(), [...rs.slice(0, 11), { ...rs[11], owner_id: null }], users), null, 'a team with no manager');
  assert.equal(leagueRecord(league(), [roster(0, { wins: 15, losses: 2 }), ...rs.slice(1)], users), null, 'records that include playoff games');
});

test('wide: ranks, draft slot and last season\'s standing', () => {
  const rs = Array.from({ length: 12 }, (_, i) => roster(i));
  // Last season the order was reversed: u11 won it.
  const prevRosters = Array.from({ length: 12 }, (_, i) => roster(i, { wins: 2 + i, losses: 12 - i }));
  const drafts = [{ draft_id: 'D', status: 'complete', type: 'snake', settings: { rounds: 15 }, slot_to_roster_id: Object.fromEntries(rs.map((r, i) => [12 - i, r.roster_id])) }];
  assert.deepEqual(activity[1], { pickups: 24, trades: 1 });
  assert.deepEqual(activity[12], { pickups: 2, trades: 0 }, 'failed claims and commissioner moves are not pickups');
  const rows = teamRows(leagueRecord(league(), rs, users, { prevRosters, drafts, activity }));
  assert.equal(rows[0].standing, 1);
  assert.equal(rows[0].pfRank, 1);
  assert.equal(rows[0].commish, true);
  assert.equal(rows[0].slot, 12);
  assert.equal(rows[0].prev, 12);
  assert.equal(rows[0].pickupRank, 1);
  assert.equal(rows[0].pickups, 24);
  assert.equal(rows[1].trades, 1);
  assert.equal(teamRows(leagueRecord(league(), rs, users))[0].pickupRank, null, 'no transactions: nothing to rank');
  assert.equal(rows[5].playoff, true);
  assert.equal(rows[6].playoff, false);
  assert.ok(Math.abs(rows[0].eff - 1500.5 / 1800) < 1e-9);
  assert.deepEqual([1, 3, 4, 6, 7, 9, 10, 12].map((r) => quarter(r, 12)), [1, 1, 2, 2, 3, 3, 4, 4]);
  // An auction draft has no slots worth keeping.
  assert.equal(teamRows(leagueRecord(league(), rs, users, { drafts: [{ ...drafts[0], type: 'auction' }] }))[0].slot, 0);
});

test('wide: the summary', () => {
  const rs = Array.from({ length: 12 }, (_, i) => roster(i));
  const prevRosters = Array.from({ length: 12 }, (_, i) => roster(i, { wins: 2 + i, losses: 12 - i }));
  const drafts = [{ draft_id: 'D', status: 'complete', type: 'snake', settings: { rounds: 15 }, slot_to_roster_id: Object.fromEntries(rs.map((r, i) => [i + 1, r.roster_id])) }];
  const redraft = leagueRecord(league(), rs, users, { prevRosters, drafts, activity });
  const dynasty = leagueRecord(league({ league_id: 'M' }, { type: 2 }), rs, users, { prevRosters, activity });
  const s = studies([redraft, dynasty]);
  assert.deepEqual(s.counts, { leagues: 2, teams: 24, bySeason: { 2025: 2 }, byType: { redraft: 1, dynasty: 1 } });
  const [commish, rest2] = s.commish;
  assert.equal(commish.n, 2);
  assert.equal(commish.playoff, 1);
  assert.ok(commish.winPct > rest2.winPct);
  assert.equal(rest2.n, 22);
  assert.equal(commish.pickups, 24);
  assert.equal(commish.trades, 1);
  assert.equal(s.activity[0].n, 6);
  assert.equal(s.activity[0].pickups, 22);
  assert.equal(s.schedule.games, 14);
  assert.ok(s.activity[0].winPct > s.activity[3].winPct, 'in this made-up league the busiest teams are the best');
  assert.ok(s.lineups[0].eff > s.lineups[3].eff);
  assert.equal(s.schedule.byPf[0].topHalf, 1);
  assert.equal(s.schedule.topScorersOut, 0);
  assert.equal(s.schedule.lowScorersIn, 0);
  assert.equal(s.nextYear.dynasty[11].n, 1);
  assert.equal(s.nextYear.dynasty[11].topHalf, 1, 'last season\'s 12th finished top half');
  assert.equal(s.nextYear.redraft[0].topHalf, 0);
  assert.equal(s.draftSlot[0].n, 1);
  assert.equal(s.draftSlot[0].topHalf, 1);
});

test('wide: one league set beside the sample works mid-season', () => {
  const season = Object.entries(rest).filter(([k]) => k.startsWith(`/league/${leagueId}/transactions/`)).flatMap(([, v]) => v || []);
  const rows = teamStats(now, rest[`/league/${leagueId}/rosters`], rest[`/league/${leagueId}/users`], rest[`/league/${lastId}/rosters`], season);
  assert.ok(rows.some((r) => r.pickups > 0), 'pickups counted from the season\'s transactions');
  assert.equal(rows.length, 12);
  assert.ok(rows.every((r) => r.rid >= 1 && r.pfRank >= 1 && r.paRank >= 1));
  assert.ok(rows.some((r) => r.prev >= 1), 'last season\'s standing carried over by manager');
  assert.equal(rows.filter((r) => r.playoff).length, 6);
});

test('wide: the nightly job walks from the seed league and keeps finished seasons', async () => {
  const seen = [];
  const get = async (path) => {
    seen.push(path);
    if (path === '/state/nfl') return rest['/state/nfl'];
    // Give every manager last season's league as well as whatever was recorded.
    if (/^\/user\/\d+\/leagues\/nfl\/2025$/.test(path)) return [last];
    if (/^\/user\/\d+\/leagues\/nfl\/2026$/.test(path)) return rest[path] || [now];
    return rest[path] ?? null;
  };
  const state = { records: new Map(), frontier: [], ruledOut: new Set() };
  const run = await crawl(state, { get, seed: leagueId, maxNew: 5, rnd: () => 0.5 });
  assert.equal(run.season, 2026);
  assert.equal(run.added, 1);
  assert.ok(run.inProgress >= 1, 'this season is left for another night');
  assert.equal(state.records.get(lastId).n, 12);
  assert.equal(seen.filter((p) => p === `/league/${lastId}/rosters`).length, 1, 'a league already recorded is not fetched again');
  assert.equal(seen.filter((p) => p.startsWith(`/league/${lastId}/transactions/`)).length, 14, 'one call per regular-season week');
  assert.equal(state.ruledOut.has(leagueId), false, 'a league in progress is not ruled out for good');
});

test('wide: the Sleeper client retries a rate limit and treats 404 as nothing there', async () => {
  let n = 0;
  const fetchFn = async (url) => {
    n++;
    if (url.endsWith('/missing')) return { ok: false, status: 404 };
    return n === 1 ? { ok: false, status: 429 } : { ok: true, status: 200, json: async () => ({ url }) };
  };
  const c = sleeperClient(fetchFn, { perSecond: 1000, wait: async () => {} });
  assert.deepEqual(await c.get('/x'), { url: 'https://api.sleeper.app/v1/x' });
  assert.equal(await c.get('/missing'), null);
  assert.equal(c.calls(), 3);
});
