// The page script is one long file that no test loads (it needs the browser), so a helper
// deleted by mistake only shows up when someone opens the page that calls it. This reads the
// source and checks that every camelCase function it calls is declared or imported there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

export function undeclaredCalls(src) {
  const declared = new Set();
  const add = (list) => { for (const n of String(list || '').split(',')) { const t = n.trim().replace(/^\.\.\./, '').replace(/^[\[{]\s*|\s*[\]}]$/g, '').split(/\s+as\s+/).pop().split(':').pop().split('=')[0].trim(); if (/^[A-Za-z_$][\w$]*$/.test(t)) declared.add(t); } };
  for (const m of src.matchAll(/(?:function\s*\*?\s*|const\s+|let\s+|var\s+|class\s+)([A-Za-z_$][\w$]*)/g)) declared.add(m[1]);
  for (const m of src.matchAll(/import\s*\{([^}]*)\}/g)) add(m[1]);
  for (const m of src.matchAll(/(?:const|let|var)\s*[\[{]([^=;]*?)[\]}]\s*=/g)) add(m[1]);
  for (const m of src.matchAll(/\(([^()]*)\)\s*=>/g)) add(m[1]);
  for (const m of src.matchAll(/(?:^|[^\w$.])([A-Za-z_$][\w$]*)\s*=>/g)) declared.add(m[1]);
  for (const m of src.matchAll(/function\s*\*?\s*\w*\s*\(([^()]*)\)/g)) add(m[1]);
  for (const m of src.matchAll(/^\s*(?:async\s+)?([A-Za-z_$][\w$]*)\s*\(([^()]*)\)\s*\{/gm)) { declared.add(m[1]); add(m[2]); } // object methods
  const known = new Set([...Object.getOwnPropertyNames(globalThis), 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'matchMedia', 'createImageBitmap', 'requestIdleCallback', 'addEventListener', 'removeEventListener', 'scrollTo']);
  const missing = new Set();
  for (const m of src.replace(/\/\/[^\n]*/g, '').matchAll(/(?:^|[^\w$.'"`#-])([a-z][a-z0-9]*[A-Z][\w$]*)\s*\(/gm)) if (!declared.has(m[1]) && !known.has(m[1])) missing.add(m[1]);
  return [...missing];
}

test('the check itself: a call to a helper that is not there is found', () => {
  assert.deepEqual(undeclaredCalls('const a = 1;\nfunction viewX() { return draftBoard() + helperTwo(a); }\nfunction helperTwo(n) { return n; }'), ['draftBoard']);
  assert.deepEqual(undeclaredCalls("import { fooBar as bazQux } from './x.js';\nconst acts = {\n  doThing(el) { return bazQux(el); },\n};\nconst f = (someArg) => someArg(1);"), []);
});

for (const file of ['dossier/dossier.js', 'dossier/draftlab-view.js', 'dossier/draftlab-report.js', 'dossier/draftlab-kit.js']) {
  test(`${file}: every function it calls exists`, () => {
    const src = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    // Words that only look like calls: text inside page copy.
    const prose = new Set(['netNow']);
    assert.deepEqual(undeclaredCalls(src).filter((n) => !prose.has(n)), []);
  });
}
