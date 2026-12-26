// Run from the repository root: node --test search-translator/tests/embase-warnings.test.mjs
// Translations that produce a broken or different Embase query must carry a warning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    const MESH_TO_EMTREE');
const end = html.indexOf('    function countTokens(');
assert.ok(start > 0 && end > start, 'translator markers');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.translate = translate; this.warnings = warnings;', ctx);
const tr = s => { const r = ctx.translate(s); return { ...r, warnings: [...ctx.warnings] }; };

test('an apostrophe inside a phrase is flagged for Embase', () => {
  const r = tr('"Crohn\'s disease"[tiab] OR "inflammatory bowel disease"[tiab]');
  assert.ok(r.warnings.some(w => /apostrophe/.test(w) && w.includes('"Crohn\'s disease"')), JSON.stringify(r.warnings));
  assert.ok(tr('"Alzheimer’s disease"[tiab]').warnings.some(w => /apostrophe/.test(w)));
});

test('an apostrophe in an unquoted word is flagged, and text between two phrases is not taken for a phrase', () => {
  assert.ok(tr("Crohn's[tiab] AND adult[tiab]").warnings.some(w => /apostrophe: Crohn's will/.test(w)));
  const w = tr('"heart failure"[tiab] AND Crohn\'s[tiab] OR "stroke"[tiab]').warnings.filter(x => /apostrophe/.test(x));
  assert.equal(w.length, 1);
  assert.match(w[0], /apostrophe: Crohn's will/);
});

test('an unmapped publication type is flagged, not silently made a text word', () => {
  const r = tr('"heart failure"[tiab] NOT ("Editorial"[pt] OR "Letter"[pt] OR "Comment"[pt])');
  for (const pt of ['Editorial', 'Letter', 'Comment'])
    assert.ok(r.warnings.some(w => w.includes(`"${pt}"[pt]`)), pt + ': ' + JSON.stringify(r.warnings));
});

test('control: mapped terms give no warning and unchanged output', () => {
  const r = tr('"heart failure"[MeSH Terms] OR "cardiac failure"[tiab] AND "randomized controlled trial"[pt]');
  assert.deepEqual(r.warnings, []);
  assert.equal(r.embase, "'heart failure'/exp OR 'cardiac failure':ti,ab AND 'randomized controlled trial'/de");
});
