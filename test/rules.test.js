import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RULES } from '../lib/rules.js';

const rest = JSON.parse(readFileSync(new URL('./fixtures/sleeper/rest.json', import.meta.url), 'utf8'));

test('league rules: every section has rules, and page links are dashboard routes', () => {
  assert.ok(RULES.source.startsWith('https://docs.google.com/document/'));
  assert.ok(RULES.quick.length >= 6);
  for (const s of RULES.sections) {
    assert.ok(s.rules.length, s.id);
    assert.ok(s.page === '' || /^#[a-z]+$/.test(s.page), s.id);
    for (const [t, x] of s.rules) assert.ok(t && x, s.id);
  }
});

// The constitution says picks 1 to 6 go by best possible points for but not which end picks first.
// The order it lists for the 2026 draft settles it: the six 2025 non-playoff teams, lowest max PF first.
test('league rules: the 2026 order in the constitution is the 2025 non-playoff teams by lowest max PF', () => {
  const id = '1263631358337503232'; // the 2025 season
  const names = Object.fromEntries(rest[`/league/${id}/users`].map((u) => [u.user_id, u.display_name]));
  const teams = rest[`/league/${id}/rosters`].map((r) => ({ name: names[r.owner_id], wins: r.settings.wins, fpts: r.settings.fpts, maxPf: r.settings.ppts }));
  const missed = [...teams].sort((a, b) => b.wins - a.wins || b.fpts - a.fpts).slice(6);
  const order = missed.sort((a, b) => a.maxPf - b.maxPf).map((t) => t.name);
  assert.deepEqual(order, ['TheRafiki', 'TheMonkeyChow', 'BallsDeepXOXO', 'kokanee137', 'GerS1', 'Heiseman1981']);
  assert.equal(RULES.draftOrder, 'maxpf');
});
