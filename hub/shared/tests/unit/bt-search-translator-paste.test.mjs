// Pasted PubMed lines that came out broken for Embase / CENTRAL without a fitting warning.
// Run from the repository root: node --test hub/shared/tests/unit/bt-search-translator-paste.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../../../search-translator/index.html', import.meta.url), 'utf8');
const src = html.slice(html.indexOf('const MESH_TO_EMTREE'), html.indexOf('function countTokens'));
const run = new Function(src + '; return t => { const r = translate(t); return { ...r, warnings: warnings.slice() }; };')();

test('curly quotes are phrase quotes', () => {
  assert.deepEqual(run('\u201Cheart failure\u201D[tiab]'), run('"heart failure"[tiab]'));
});
test('a PubMed date range becomes one range', () => {
  for (const q of ['"2010"[Date - Publication] : "2020"[Date - Publication]', '2010[dp]:2020[dp]']) {
    const r = run(q);
    assert.equal(r.embase, '2010-2020:py'); assert.equal(r.central, '2010-2020:py');
  }
  const open = run('"2010/01/01"[dp] : "3000"[dp]');
  assert.match(open.embase, /^<<NOT TRANSLATED: 2010\/01\/01:3000 /);
});
test('a MeSH subheading is marked, not passed on as one heading', () => {
  for (const q of ['"Heart Failure/drug therapy"[Mesh]', 'Heart Failure/therapy[majr]']) {
    const r = run(q);
    assert.match(r.central, /^<<NOT TRANSLATED/); assert.match(r.embase, /^<<NOT TRANSLATED/);
    assert.ok(r.warnings.some(w => /equivalent/.test(w)));
  }
});
test('a tag that could not be read is named in the warnings', () => {
  const r = run('(a OR (b OR (c OR d)))[tiab]');
  assert.ok(r.warnings.some(w => w.includes('[tiab]')), JSON.stringify(r.warnings));
});
test('ordinary lines give no such warning', () => {
  assert.deepEqual(run('("heart failure"[tiab] OR stroke[tiab]) AND humans[mh]').warnings, []);
});
