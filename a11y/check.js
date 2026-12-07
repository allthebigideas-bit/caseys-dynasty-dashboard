// Accessibility check: loads the unpacked extension in Chromium, serves every
// Sleeper request from the recorded test league, opens each main page and runs
// axe-core (WCAG 2 A and AA rules) on it.
//
//   npm run test:a11y            fail on anything not in a11y/baseline.json
//   npm run test:a11y -- --list  print what was found, as a new baseline
//
// a11y/baseline.json lists the rules each page already breaks, so the check
// fails only when a page gets worse. Fix a rule, delete its line.
//
// Needs the dev dependencies (playwright, axe-core) and Playwright's Chromium:
// `npm install && npx playwright install chromium`. `npm test` needs neither.

import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import axe from 'axe-core';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = (name) => JSON.parse(readFileSync(join(REPO, 'test/fixtures/sleeper', name)));
const rest = fixture('rest.json');
const { leagueId, loginId, username } = fixture('league.json');
const baseline = JSON.parse(readFileSync(join(REPO, 'a11y/baseline.json')));
const PAGES = ['overview', 'season', 'gameday', 'valuetime', 'ledger', 'managers', 'manager/1', 'summary', 'trades', 'demand', 'block', 'form', 'positions', 'rising', 'draft', 'startsit', 'waivers', 'movers', 'picks', 'tree', 'lopsided', 'branches', 'compare', 'market', 'wide', 'settings'];
const THEMES = ['light', 'dark'];

// The recorded league has no player list: make one from the IDs it mentions,
// taking each position from the lineup slot the player was started in.
const hash = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const slots = rest[`/league/${leagueId}`].roster_positions.filter((s) => s !== 'BN');
const posOf = {}, ids = new Set();
for (const [path, body] of Object.entries(rest)) {
  if (path.includes('/matchups/') && Array.isArray(body)) for (const m of body) {
    (m.starters || []).forEach((sid, i) => { if (sid && sid !== '0' && slots[i] && slots[i] !== 'FLEX') posOf[sid] ||= slots[i]; });
    for (const sid of m.players || []) ids.add(sid);
  }
  if (path.endsWith('/rosters')) for (const r of body) for (const sid of r.players || []) ids.add(sid);
}
const players = {};
for (const id of ids) {
  const def = /^[A-Z]{2,3}$/.test(id);
  const pos = def ? 'DEF' : posOf[id] || ['RB', 'WR', 'WR', 'TE'][hash(id) % 4];
  players[id] = { full_name: def ? `${id} Defense` : `Player ${id}`, position: pos, fantasy_positions: [pos], team: def ? id : 'KC', age: 22 + (hash(id) % 10), years_exp: hash(id) % 8, active: true };
}

const profile = mkdtempSync(join(tmpdir(), 'cdd-a11y-'));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: 'chromium', headless: true, viewport: { width: 1440, height: 1000 },
  args: [`--disable-extensions-except=${REPO}`, `--load-extension=${REPO}`],
});
await ctx.route('**/*', (route) => {
  const u = new URL(route.request().url());
  const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  if (u.protocol === 'chrome-extension:') return route.continue();
  if (u.host === 'api.sleeper.app') {
    const path = u.pathname.replace(/^\/v1/, '');
    if (path === '/players/nfl') return json(players);
    if (path in rest) return json(rest[path]);
    return path.includes('/trending/') ? json([]) : route.fulfill({ status: 404, body: 'null' });
  }
  if (u.host === 'api.sleeper.com') return json([]);
  if (u.host === 'site.api.espn.com') return json({ events: [] });
  return route.abort(); // no other site is reached
});

const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const base = worker.url().replace('background.js', 'dossier/dossier.html');
const page = await ctx.newPage();
await page.goto(base);
await page.evaluate(([id, name]) => chrome.storage.local.set({ 'gate:unlockedAt': Date.now(), settings: { sleeper: { userId: id, displayName: name } } }), [loginId, username]);
await page.goto(`${base}#season`);
await page.reload();
await page.waitForSelector('table.t.season', { timeout: 180000 });

const found = {};
for (const theme of THEMES) {
  await page.evaluate((t) => localStorage.setItem('cdd-theme', t), theme);
  await page.reload();
  await page.waitForSelector('#view', { timeout: 60000 });
  for (const route of PAGES) {
    const name = `${theme} #${route}`;
    await page.goto(`${base}#${route}`);
    await page.waitForTimeout(2000);
    await page.evaluate(axe.source);
    const res = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } }));
    found[name] = Object.fromEntries(res.violations.map((v) => [v.id, { impact: v.impact, nodes: v.nodes.length, help: v.help, first: String((v.nodes[0] || {}).target || '') }]));
  }
}
await ctx.close();
rmSync(profile, { recursive: true, force: true });

if (process.argv.includes('--list')) {
  console.log(JSON.stringify(Object.fromEntries(Object.entries(found).filter(([, v]) => Object.keys(v).length).map(([p, v]) => [p, Object.keys(v).sort()]))));
  process.exit(0);
}
let worse = 0, fixed = 0;
for (const [name, rules] of Object.entries(found)) {
  const known = new Set(baseline[name] || []);
  for (const [id, v] of Object.entries(rules)) {
    if (known.has(id)) continue;
    worse++;
    console.error(`NEW  ${name}: ${id} (${v.impact}, ${v.nodes} element${v.nodes === 1 ? '' : 's'}, first: ${v.first}): ${v.help}`);
  }
  for (const id of known) if (!rules[id]) { fixed++; console.log(`fixed ${name}: ${id} no longer fails; remove it from a11y/baseline.json`); }
}
const total = Object.values(found).reduce((a, v) => a + Object.keys(v).length, 0);
console.log(`${PAGES.length} pages in ${THEMES.length} themes checked: ${total} rule failures, ${worse} not in the baseline, ${fixed} fixed since it was written.`);
process.exit(worse ? 1 : 0);
