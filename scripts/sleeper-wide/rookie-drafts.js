// Rookie drafts across Sleeper. Starts from the dynasty leagues in the Sleeper-wide sample,
// follows each league back through its earlier seasons, and keeps every finished short draft
// (six rounds or fewer: a rookie draft, not a startup) it finds along the way.
//
//   node scripts/sleeper-wide/rookie-drafts.js --seeds out/records.jsonl --out drafts [--minutes 20]
//
// Files in --out, rewritten each run:
//   drafts.jsonl    one draft per line: { d, l, s, r, n, ty, sf, tep, ppr, t, p: [player ids in pick order] }
//   players.json    the players those drafts picked: id → [name, position, rookie season, height, weight, college, birth date]
//   state.json      league seasons already walked, so a run carries on from the last
//
// Only Sleeper's public read API is used, well under its 1,000 calls a minute.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { sleeperClient } from './crawl.js';

const MAX_BACK = 9; // seasons to follow a league back

// One draft as a compact record, or null when it isn't a finished short draft.
export function draftRecord(lg, dr, picks) {
  const st = dr.settings || {};
  if (dr.status !== 'complete' || !(st.rounds >= 2 && st.rounds <= 6)) return null;
  const p = (picks || []).filter((x) => x && x.player_id).sort((a, b) => a.pick_no - b.pick_no).map((x) => String(x.player_id));
  if (p.length < st.rounds * (st.teams || 12) * 0.8) return null;
  const pos = lg.roster_positions || [];
  const sc = lg.scoring_settings || {};
  return {
    d: dr.draft_id, l: lg.league_id, s: Number(dr.season || lg.season), r: st.rounds, n: st.teams || (lg.settings || {}).num_teams || lg.total_rosters,
    ty: dr.type === 'snake' ? 's' : dr.type === 'linear' ? 'l' : 'o',
    sf: pos.includes('SUPER_FLEX') || pos.filter((x) => x === 'QB').length > 1 ? 1 : 0,
    tep: sc.bonus_rec_te || 0, ppr: sc.rec ?? 0, t: dr.start_time || 0, p,
  };
}

// The league a seed became the next season, found through one of its managers' leagues
// (Sleeper only points backwards). Null when it wasn't renewed.
async function successor(get, id, season) {
  const users = (await get(`/league/${id}/users`)) || [];
  for (const u of users.slice(0, 2)) {
    const next = ((await get(`/user/${u.user_id}/leagues/nfl/${season + 1}`)) || []).find((l) => l.previous_league_id === id);
    if (next) return next.league_id;
  }
  return null;
}

// Walk every seed league back through its seasons, and forward to this season's league when the
// seed is last season's. state: { drafts: Map(draft id → record), seen: Set(league ids), ahead: Set(seed ids looked ahead from) }.
// seeds: [{ id, s }] or plain ids.
export async function collect(state, seeds, { get, season = 0, deadline = Infinity, log = () => {} }) {
  const stats = { leagues: 0, drafts: 0, seeds: 0 };
  state.ahead ||= new Set();
  for (const sd of seeds) {
    if (Date.now() >= deadline) break;
    const seed = typeof sd === 'string' ? sd : sd.id;
    let id = seed;
    if (typeof sd !== 'string' && sd.s < season && !state.ahead.has(seed)) {
      try { id = (await successor(get, seed, sd.s)) || seed; } catch (e) { log(`league ${seed}: ${e.message}`); }
      state.ahead.add(seed);
    }
    for (let back = 0; id && id !== '0' && back < MAX_BACK; back++) {
      if (state.seen.has(id)) break; // this league and everything before it has been walked
      let lg;
      try {
        lg = await get(`/league/${id}`);
        if (!lg) { state.seen.add(id); break; }
        const drafts = (await get(`/league/${id}/drafts`)) || [];
        for (const dr of drafts) {
          const st = dr.settings || {};
          if (state.drafts.has(dr.draft_id) || dr.status !== 'complete' || !(st.rounds >= 2 && st.rounds <= 6)) continue;
          const rec = draftRecord(lg, dr, await get(`/draft/${dr.draft_id}/picks`));
          if (rec) { state.drafts.set(rec.d, rec); stats.drafts++; }
        }
      } catch (e) { log(`league ${id}: ${e.message}`); break; }
      state.seen.add(id);
      stats.leagues++;
      id = lg.previous_league_id;
    }
    stats.seeds++;
    if (stats.seeds % 100 === 0) log(`${stats.seeds} leagues followed back, ${stats.leagues} seasons read, ${stats.drafts} drafts kept`);
  }
  return stats;
}

// The players the drafts picked, cut down from Sleeper's full player list.
export function playerTable(all, drafts, season) {
  const ids = new Set();
  for (const d of drafts) for (const id of d.p) ids.add(id);
  const out = {};
  for (const id of ids) {
    const p = all[id];
    if (!p) continue;
    out[id] = [p.full_name || `${p.first_name || ''} ${p.last_name || ''}`.trim(), p.position || '', p.years_exp != null ? season - p.years_exp : null, p.height || '', p.weight || '', p.college || '', p.birth_date || ''];
  }
  return out;
}

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  return out;
}

async function main() {
  const a = args(process.argv.slice(2));
  const dir = a.out || 'drafts';
  const state = { drafts: new Map(), seen: new Set(), ahead: new Set() };
  try { for (const line of (await readFile(`${dir}/drafts.jsonl`, 'utf8')).split('\n')) if (line.trim()) { const r = JSON.parse(line); state.drafts.set(r.d, r); } } catch { /* first run */ }
  try { const st = JSON.parse(await readFile(`${dir}/state.json`, 'utf8')); state.seen = new Set(st.seen || []); state.ahead = new Set(st.ahead || []); } catch { /* first run */ }
  // Seeds: dynasty leagues of twelve from the Sleeper-wide sample, newest season first.
  const seeds = (await readFile(a.seeds || 'out/records.jsonl', 'utf8')).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l))
    .filter((r) => r.ty === 2 && r.n === 12).sort((x, y) => y.s - x.s).map((r) => ({ id: r.id, s: r.s }));
  const client = sleeperClient();
  const nfl = await client.get('/state/nfl');
  const season = Number(nfl.league_season || nfl.season);
  // Still to do: seeds never walked, and last season's seeds not yet looked ahead from.
  const todo = seeds.filter((r) => !state.seen.has(r.id) || (r.s < season && !state.ahead.has(r.id)));
  const started = Date.now();
  const before = state.drafts.size;
  const run = await collect(state, todo, { get: client.get, season, deadline: started + Number(a.minutes || 20) * 60e3, log: (m) => console.log(m) });
  const all = (await client.get('/players/nfl')) || {};
  const drafts = [...state.drafts.values()];
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/drafts.jsonl`, drafts.map((r) => JSON.stringify(r)).join('\n') + '\n');
  await writeFile(`${dir}/players.json`, JSON.stringify(playerTable(all, drafts, season)));
  await writeFile(`${dir}/state.json`, JSON.stringify({ at: new Date().toISOString(), seen: [...state.seen], ahead: [...state.ahead], left: todo.length - run.seeds }));
  const bySeason = {};
  for (const d of drafts) bySeason[d.s] = (bySeason[d.s] || 0) + 1;
  console.log(`\n${before} → ${drafts.length} drafts (${run.drafts} added) from ${run.leagues} league seasons, ${todo.length - run.seeds} seed leagues left, ${client.calls()} Sleeper calls in ${Math.round((Date.now() - started) / 1000)}s`);
  console.log('Drafts by season:', JSON.stringify(bySeason));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e); process.exit(1); });
