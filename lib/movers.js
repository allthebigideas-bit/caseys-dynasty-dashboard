// Pickup movers: players whose Sleeper-wide adds are speeding up.
//
// Sleeper publishes how many times each player was added or dropped across all
// its leagues in the last N hours. A snapshot holds adds in the last 3 hours,
// adds in the last 24 and drops in the last 24. A player's pace is his last
// 3 hours against his own 24-hour average: 1 is steady, 8 means every add of
// the day came in the last 3 hours. Snapshots are kept for two days so the page
// can chart each mover. The background takes one every 20 minutes and
// notifies the own team when a free agent in its league starts to move.

import { chromeStore } from './store.js';
import { fetchJSON } from './net.js';

export const RECENT_H = 3;
export const POLL_MS = 20 * 60e3;
const TOP = 200; // players per list from Sleeper
const HIST_MS = 48 * 3600e3;
const HIST_TOP = 60; // players kept per stored snapshot

// A player is moving when he is among the most added of the last 3 hours, with
// enough adds to mean something, at 1.5 times his day's pace or better.
export const RULE = { rank: 25, minAdds: 1500, pace: 1.5, quietMs: 72 * 3600e3, perAlert: 3 };

export const trendingUrl = (kind, hours, limit = TOP) => `https://api.sleeper.app/v1/players/nfl/trending/${kind}?lookback_hours=${hours}&limit=${limit}`;

// getJson(url) resolves to the parsed response; the default gives up after 25 seconds.
export async function fetchSnapshot(getJson = fetchJSON, now = Date.now()) {
  const get = async (kind, hours) => Object.fromEntries(((await getJson(trendingUrl(kind, hours))) || []).map((x) => [String(x.player_id), Number(x.count) || 0]));
  const [a3, a24, d24] = await Promise.all([get('add', RECENT_H), get('add', 24), get('drop', 24)]);
  return { at: now, a3, a24, d24 };
}

// One row per player added in the last 3 hours, most added first.
export function rankMovers(snap) {
  if (!snap || !snap.a3) return [];
  const rows = Object.entries(snap.a3).filter(([, n]) => n > 0).map(([sid, a3]) => {
    const a24 = Math.max(snap.a24[sid] || 0, a3); // off the 24-hour list: at least what the 3-hour list saw
    return { sid, a3, a24, d24: snap.d24[sid] || 0, pace: (a3 / RECENT_H) / (a24 / 24) };
  }).sort((x, y) => y.a3 - x.a3);
  rows.forEach((r, i) => {
    r.rank = i + 1;
    r.moving = r.rank <= RULE.rank && r.a3 >= RULE.minAdds && r.pace >= RULE.pace;
  });
  return rows;
}

// The positions a league rosters, from its lineup slots.
export function leaguePositions(league) {
  const slots = (league && league.roster_positions) || [];
  return new Set(['QB', 'RB', 'WR', 'TE', ...(slots.includes('K') ? ['K'] : []), ...(slots.includes('DEF') ? ['DEF'] : [])]);
}

// Movers nobody in the league has rostered. dict is the Sleeper players map
// (name, position, team, ...).
export function freeAgentMovers(rows, { rosters, league, dict }) {
  const rostered = new Set((rosters || []).flatMap((r) => r.players || []));
  const posOk = leaguePositions(league);
  return rows.filter((r) => r.moving && !rostered.has(r.sid) && dict[r.sid] && posOk.has(dict[r.sid][1]));
}

const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
const who = (dict, sid) => { const d = dict[sid]; return `${d[0]} (${d[1]}${d[2] ? `, ${d[2]}` : ''})`; };

export function alertText(rows, dict) {
  if (rows.length === 1) {
    const r = rows[0];
    return {
      title: `Moving: ${who(dict, r.sid)}`,
      body: `${compact(r.a3)} adds across Sleeper in the last ${RECENT_H} hours, ${r.pace.toFixed(1)}x his day's pace. He's a free agent in your league.`,
    };
  }
  return {
    title: `${rows.length} free agents are moving`,
    body: rows.map((r) => `${who(dict, r.sid)}: ${compact(r.a3)} adds in ${RECENT_H}h, ${r.pace.toFixed(1)}x pace`).join('. ') + '.',
  };
}

// A mover's 3-hour adds across the stored snapshots, oldest first.
export function seriesOf(hist, sid) {
  return (hist || []).map((h) => h.a3[sid] || 0);
}

function trimmed(snap) {
  const top = Object.entries(snap.a3).sort((a, b) => b[1] - a[1]).slice(0, HIST_TOP);
  return { at: snap.at, a3: Object.fromEntries(top) };
}

// Take a snapshot unless the stored one is recent. Returns the latest snapshot.
export async function refresh({ st = chromeStore, getJson = fetchJSON, now = Date.now(), force = false, maxAge = POLL_MS - 60e3 } = {}) {
  const last = await st.get('movers:last', null);
  if (!force && last && now - last.at < maxAge) return last;
  const snap = await fetchSnapshot(getJson, now);
  await st.set('movers:last', snap);
  await st.update('movers:hist', (h) => [...(h || []).filter((x) => now - x.at < HIST_MS), trimmed(snap)], []);
  return snap;
}

// Background step: snapshot, then tell the own team about free agents that have
// started to move. deps: st (storage), getJson, notify(title, body), sleeper
// ({ getAuth, playersDict, leagueRosters }), ownTeam.
export async function check(deps) {
  const { st = chromeStore, getJson = fetchJSON, notify, sleeper, ownTeam, now = Date.now() } = deps;
  const snap = await refresh({ st, getJson, now });
  const state = (await st.get('movers:alerts', null)) || { on: true, at: 0, told: {} };
  if (state.at >= snap.at) return { ok: true, alerted: [] };
  const done = async (res, told = state.told) => { await st.set('movers:alerts', { ...state, at: snap.at, told }); return res; };
  if (state.on === false) return done({ ok: true, alerted: [], quiet: 'alerts are off' });
  const raw = await st.get('dossier:raw', null);
  if (!raw) return done({ ok: true, alerted: [], quiet: 'no league yet' });
  const auth = await sleeper.getAuth();
  // Alerts are about the logged-in owner's team (see the own-team gate).
  if (!auth.token || ownTeam({ rosters: raw.rosters, rosterId: raw.me.rosterId }, auth) !== 'own') return done({ ok: true, alerted: [], quiet: 'not the own team' });
  const told = Object.fromEntries(Object.entries(state.told || {}).filter(([, at]) => now - at < RULE.quietMs));
  const dict = await sleeper.playersDict();
  const fresh = (rows) => rows.filter((r) => !told[r.sid]);
  let rows = fresh(freeAgentMovers(rankMovers(snap), { rosters: raw.rosters, league: raw.league, dict }));
  if (!rows.length) return done({ ok: true, alerted: [] }, told);
  // Someone may have claimed him since the last sync: ask Sleeper for today's rosters.
  const rosters = await sleeper.leagueRosters(raw.league.league_id).catch(() => null);
  if (Array.isArray(rosters) && rosters.length) rows = fresh(freeAgentMovers(rankMovers(snap), { rosters, league: raw.league, dict }));
  rows = rows.slice(0, RULE.perAlert);
  if (!rows.length) return done({ ok: true, alerted: [] }, told);
  const { title, body } = alertText(rows, dict);
  notify(title, body);
  await st.update('alerts:feed', (f) => [{ at: now, kind: 'mover', title, body }, ...(f || [])].slice(0, 100), []);
  for (const r of rows) told[r.sid] = now;
  return done({ ok: true, alerted: rows.map((r) => r.sid) }, told);
}
