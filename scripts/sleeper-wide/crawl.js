// Nightly Sleeper-wide sample. Walks outward from one league (its managers,
// their other leagues, those leagues' managers, and so on), turns every
// finished league season it meets into a compact record, and writes the
// summary the dashboard reads.
//
//   node scripts/sleeper-wide/crawl.js --out out [--max-new 600] [--minutes 25] [--seed <league id>]
//
// Files in --out, all rewritten each run:
//   sleeper-wide.json   the summary (lib/wide.js studies), read by the dashboard
//   records.jsonl       one league season per line, so a run adds to the last
//   frontier.json       managers still to visit, and leagues already ruled out
//
// Only Sleeper's public read API is used, well under its 1,000 calls a minute.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { leagueRecord, eligible, seasonDone, studies, activityOf } from '../../lib/wide.js';

const API = 'https://api.sleeper.app/v1';
const SEED_LEAGUE = '1313340828264960001'; // Casey's Dynasty League
const MAX_RECORDS = 10000;
const MAX_FRONTIER = 4000;
const MAX_RULED_OUT = 60000;

// At most `perSecond` request starts a second, with retries on 429 and 5xx.
export function sleeperClient(fetchFn = fetch, { perSecond = 10, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let next = 0, calls = 0;
  const get = async (path) => {
    for (let attempt = 0; ; attempt++) {
      const now = Date.now();
      const at = Math.max(now, next);
      next = at + 1000 / perSecond;
      if (at > now) await wait(at - now);
      calls++;
      let res;
      try { res = await fetchFn(API + path); } catch (e) { if (attempt >= 3) throw e; await wait(2000 * (attempt + 1)); continue; }
      if (res.ok) return res.json();
      if (res.status === 404) return null;
      if ((res.status === 429 || res.status >= 500) && attempt < 3) { await wait(5000 * (attempt + 1)); continue; }
      throw new Error(`Sleeper ${res.status} for ${path}`);
    }
  };
  return { get, calls: () => calls };
}

const pickRandom = (arr, rnd) => arr.splice(Math.floor(rnd() * arr.length), 1)[0];

// One run. state: { records: Map(id → record), frontier: [user ids], ruledOut: Set(league ids) }.
export async function crawl(state, { get, seed = SEED_LEAGUE, maxNew = 600, deadline = Infinity, rnd = Math.random, log = () => {} }) {
  const nfl = await get('/state/nfl');
  const season = Number(nfl.league_season || nfl.season);
  const seasons = [season - 1, season];
  if (!state.frontier.length) {
    const users = (await get(`/league/${seed}/users`)) || [];
    state.frontier.push(...users.map((u) => u.user_id));
  }
  const stats = { added: 0, ruledOut: 0, inProgress: 0, users: 0 };
  const visitLeague = async (lg) => {
    const id = lg.league_id;
    if (state.records.has(id) || state.ruledOut.has(id)) return;
    if (!eligible(lg)) { state.ruledOut.add(id); stats.ruledOut++; return; }
    if (!seasonDone(lg)) { stats.inProgress++; return; } // look again another night
    const st = lg.settings || {};
    const [rosters, users, drafts, prevRosters] = await Promise.all([
      get(`/league/${id}/rosters`), get(`/league/${id}/users`),
      st.type === 0 ? get(`/league/${id}/drafts`) : null,
      lg.previous_league_id && lg.previous_league_id !== '0' ? get(`/league/${lg.previous_league_id}/rosters`) : null,
    ]);
    if (!leagueRecord(lg, rosters, users)) { state.ruledOut.add(id); stats.ruledOut++; return; }
    // Pickups and trades come from the regular season's transactions, a call per week.
    const regEnd = Math.min(18, (st.playoff_week_start || 15) - 1);
    const weeks = await Promise.all(Array.from({ length: regEnd }, (_, i) => get(`/league/${id}/transactions/${i + 1}`)));
    const rec = leagueRecord(lg, rosters, users, { drafts, prevRosters, activity: activityOf(weeks.flat().filter(Boolean)) });
    if (rec) { state.records.set(id, rec); stats.added++; } else { state.ruledOut.add(id); stats.ruledOut++; }
    // A few of its managers lead on to leagues not seen yet.
    const pool = (users || []).map((u) => u.user_id);
    for (let i = 0; i < 3 && pool.length; i++) state.frontier.push(pickRandom(pool, rnd));
  };
  while (state.frontier.length && stats.added < maxNew && Date.now() < deadline) {
    const user = pickRandom(state.frontier, rnd);
    stats.users++;
    for (const s of seasons) {
      const leagues = (await get(`/user/${user}/leagues/nfl/${s}`)) || [];
      for (const lg of leagues) {
        if (stats.added >= maxNew || Date.now() >= deadline) break;
        try { await visitLeague(lg); } catch (e) { log(`league ${lg.league_id}: ${e.message}`); }
      }
    }
    if (stats.users % 25 === 0) log(`${stats.users} managers visited, ${stats.added} league seasons added, ${state.frontier.length} managers waiting`);
  }
  if (state.frontier.length > MAX_FRONTIER) state.frontier = state.frontier.sort(() => rnd() - 0.5).slice(0, MAX_FRONTIER);
  return { season, ...stats };
}

async function readState(dir) {
  const state = { records: new Map(), frontier: [], ruledOut: new Set() };
  try {
    for (const line of (await readFile(`${dir}/records.jsonl`, 'utf8')).split('\n')) if (line.trim()) { const r = JSON.parse(line); state.records.set(r.id, r); }
  } catch { /* first run */ }
  try {
    const f = JSON.parse(await readFile(`${dir}/frontier.json`, 'utf8'));
    state.frontier = f.frontier || [];
    state.ruledOut = new Set(f.ruledOut || []);
  } catch { /* first run */ }
  return state;
}

async function writeState(dir, state, summary) {
  await mkdir(dir, { recursive: true });
  // Newest seasons win when the sample is full.
  const records = [...state.records.values()].sort((a, b) => b.s - a.s).slice(0, MAX_RECORDS);
  await writeFile(`${dir}/records.jsonl`, records.map((r) => JSON.stringify(r)).join('\n') + '\n');
  await writeFile(`${dir}/frontier.json`, JSON.stringify({ frontier: state.frontier, ruledOut: [...state.ruledOut].slice(-MAX_RULED_OUT) }));
  await writeFile(`${dir}/sleeper-wide.json`, JSON.stringify(summary, null, 1) + '\n');
}

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  return out;
}

async function main() {
  const a = args(process.argv.slice(2));
  const dir = a.out || 'out';
  const state = await readState(dir);
  const before = state.records.size;
  const client = sleeperClient();
  const started = Date.now();
  const run = await crawl(state, {
    get: client.get, seed: a.seed || SEED_LEAGUE, maxNew: Number(a['max-new'] || 600),
    deadline: started + Number(a.minutes || 25) * 60e3, log: (m) => console.log(m),
  });
  const records = [...state.records.values()];
  const summary = { at: new Date().toISOString(), seed: a.seed || SEED_LEAGUE, ...studies(records) };
  await writeState(dir, state, summary);
  console.log(`\n${before} → ${records.length} league seasons (${run.added} added, ${run.ruledOut} ruled out, ${run.inProgress} still in progress), ${client.calls()} Sleeper calls in ${Math.round((Date.now() - started) / 1000)}s`);
  console.log(JSON.stringify({ counts: summary.counts, commish: summary.commish, activity: summary.activity, lineups: summary.lineups, schedule: { ...summary.schedule, byPf: summary.schedule.byPf.slice(0, 3) }, nextYearDynasty: summary.nextYear.dynasty.filter((g) => g.n).slice(0, 12), draftSlot: summary.draftSlot.slice(0, 3) }, null, 1));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e); process.exit(1); });
