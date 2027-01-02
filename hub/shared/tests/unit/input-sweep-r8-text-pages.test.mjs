// Input sweep r8: pasted-text pages (extract, citation-dedup, search-completeness, benford-screen). Each page function is cut out of the page and run.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url), ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const page = (d) => readFileSync(resolve(ROOT, d, 'index.html'), 'utf8');
function cut(html, name, kind = 'function') {
  const i = html.indexOf(kind + ' ' + name); assert.ok(i >= 0, name);
  let j = html.indexOf('{', i), d = 0; for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); }
}
const upto = (html, from, to) => html.slice(html.indexOf(from), html.indexOf(to));
// ---- extract ----
const ex = page('extract');
const exCtx = vm.createContext({ AlmCitationImport: require(resolve(ROOT, 'shared/citation-import.js')), console });
vm.runInContext(['function num(s){ var x = parseFloat(String(s).replace(/,/g, "")); return isFinite(x) ? x : null; }',
  'var MEASURE_CANON = { "hazard ratio": "HR", hr: "HR", "odds ratio": "OR", or: "OR", "mean difference": "MD", md: "MD", "relative risk": "RR", rr: "RR", "risk ratio": "RR", smd: "SMD", irr: "IRR" };',
  upto(ex, 'var EFF_NUM', '    // ---- sample sizes'), cut(ex, 'splitCSVLine'), cut(ex, 'quotedRows'), cut(ex, 'parseCSV'),
  'this.extractEffects = extractEffects; this.parseCSV = parseCSV;'].join('\n'), exCtx);
test('extract: an upper limit written 1e-1 is refused, not cut to 1', () => {
  const r = exCtx.extractEffects('MD 0.05 (95% CI 0.01 to 1e-1)'); assert.equal(r.length, 0);
  assert.equal(exCtx.extractEffects('MD 0.05 (95% CI 0.01 to 0.1)').length, 1);
  for (const t of ['MD 0.05 (95% CI 0.01 to 1.25e-1)', 'MD 0.05 (95% CI 0.01 to 12e-2)', 'MD 0.05, 95% CI 0.01 to 1.25e-1', 'MD 1.25e-1 (95% CI 0.01 to 0.2)']) assert.equal(exCtx.extractEffects(t).length, 0, t); // not cut inside the number
});
test('extract: an effect already on the log scale is left out, not logged twice', () => {
  assert.equal(exCtx.extractEffects('log HR 0.4 (95% CI 0.2 to 0.6)').length, 0);
  assert.equal(exCtx.extractEffects('The HR 0.4 (95% CI 0.2 to 0.6) held; the catalog HR 0.5 (95% CI 0.3 to 0.7)').length, 2);
});
test('extract: the same heading twice is refused; a misspelt title heading does not turn the header into a study', () => {
  assert.throws(() => exCtx.parseCSV('id,title,abstract,abstract\nA,Trial,HR 0.5 (95% CI 0.3 to 0.7),HR 2 (95% CI 1.5 to 2.5)'), /used by columns 3 and 4/);
  const r = exCtx.parseCSV('id,titel,abstract\nA,Trial,HR 0.5 (95% CI 0.3 to 0.7)');
  assert.equal(r.length, 1); assert.equal(r[0].id, 'A');
  assert.equal(exCtx.parseCSV('id,title,abstract\nA,Trial,HR 0.5 (95% CI 0.3 to 0.7)').length, 1);
});
// ---- citation-dedup ----
const cd = page('citation-dedup');
const cdCtx = vm.createContext({});
vm.runInContext([upto(cd, '    const CSV_HEADER_ALIASES', '    function csvHeaderMap').replace(/const /g, 'var '), cut(cd, 'csvHeaderMap').replace(/const /g, 'var '), 'this.csvHeaderMap = csvHeaderMap;'].join('\n'), cdCtx);
test('citation-dedup: a header with id but a misspelt title, or the title twice, is refused, not read by position', () => {
  assert.throws(() => cdCtx.csvHeaderMap(['id', 'authors', 'titel']), /no column named title/);
  assert.throws(() => cdCtx.csvHeaderMap(['id', 'title', 'title']), /used by columns 2 and 3/);
  assert.equal(cdCtx.csvHeaderMap(['id', 'title', 'authors']).title, 1);
  assert.equal(cdCtx.csvHeaderMap(['A', 'B', 'C']), null);
});
// ---- search-completeness ----
const sc = page('search-completeness');
test('search-completeness: a registry id typed into the PMID box is named and left out, not counted as a PMID', () => {
  const src = sc.slice(sc.indexOf('var hitsText'), sc.indexOf('var ghosts'));
  const ctx = vm.createContext({ $: () => ({ value: 'NCT12345678 12345678, 87654321' }), String, cl: { notes: [] }, parseIds: (t, re) => String(t || '').match(re) || [] });
  vm.runInContext(src + '\nthis.out = { hits: hits, notes: cl.notes };', ctx);
  assert.equal(ctx.out.hits.length, 2); assert.ok(!ctx.out.hits.includes('12345678') || ctx.out.hits.filter((x) => x === '12345678').length === 1);
  assert.equal(ctx.out.notes.length, 1); assert.match(ctx.out.notes[0], /registry or PMC id was found in the PMID box/);
});
test('search-completeness: registry numbers with slashes, letters or other registries, and PMC ids, are not counted as PMIDs either', () => {
  const src = sc.slice(sc.indexOf('var hitsText'), sc.indexOf('var ghosts'));
  const run = (value) => { const ctx = vm.createContext({ $: () => ({ value }), String, cl: { notes: [] }, parseIds: (t, re) => String(t || '').match(re) || [] }); vm.runInContext(src + '\nthis.out = { hits: hits, notes: cl.notes };', ctx); return ctx.out; };
  for (const id of ['CTRI/2018/05/013999', 'IRCT20180612040068N1', 'KCT0001234', 'PACTR201905466349317', 'TCTR20180101001', 'RBR-12345ab', 'ChiCTR-IOR-17012345', 'PMC1234567']) {
    const r = run(id + '\n33567185'); assert.deepEqual([...r.hits], ['33567185'], id); assert.equal(r.notes.length, 1, id);
  }
  for (const ok of ['PMID: 33567185', 'PMID33567185', 'https://pubmed.ncbi.nlm.nih.gov/33567185/']) { const r = run(ok); assert.deepEqual([...r.hits], ['33567185'], ok); assert.equal(r.notes.length, 0, ok); }
});
// ---- benford-screen ----
const bf = page('benford-screen');
const bfCtx = vm.createContext({}); vm.runInContext(cut(bf, 'parse') + '\nthis.parse = parse;', bfCtx);
test('benford-screen: a digit-led label such as 12abc is named as skipped, not counted by its number; plain and exponent numbers still count', () => {
  const r = bfCtx.parse('12abc 34 5e2 7.5', 'auto');
  assert.equal(r.values.length, 3); assert.equal(r.skipped.length, 1); assert.equal(r.skipped[0], '12abc');
});
