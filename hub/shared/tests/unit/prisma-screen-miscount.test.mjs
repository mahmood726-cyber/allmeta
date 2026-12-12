// prisma-screen: rows the page used to misread silently (its own CSV export, a title with a comma, "excluded",
// "full-text", "full text not in English") and Cohen's kappa when both reviewers used one category.
// The page's own inline script runs in a vm with a minimal DOM; every expected count is worked by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'prisma-screen/index.html'), 'utf8');

async function open(text) {
  const els = {}, store = {}, alerts = [], saved = [];
  const mk = () => ({ value: '', innerHTML: '', textContent: '', on: {}, classList: { add() {}, remove() {} },
    addEventListener(t, f) { this.on[t] = f; }, click() {} });
  const el = (id) => (els[id] ||= mk());
  const document = { getElementById: el, querySelector: el, createElement: mk, body: { appendChild() {}, removeChild() {} } };
  const ctx = vm.createContext({ document, window: {}, console, setTimeout() {}, confirm: () => true,
    alert: (m) => alerts.push(m), URL: { createObjectURL: (b) => { saved.push(b); return 'blob:x'; }, revokeObjectURL() {} },
    Blob: class { constructor(p) { this.text = p.join(''); } },
    FileReader: class { readAsText(f) { this.result = f.text; this.onload(); } },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } });
  vm.runInContext(HTML.match(/<script>([\s\S]*?)<\/script>\s*<script src/)[1], ctx);
  const set = (t) => { el('f-data').value = t; el('f-data').on.input(); };
  if (text !== undefined) set(text);
  const counts = () => {
    const o = {};
    for (const m of el('counts').innerHTML.matchAll(/<div class="label"[^>]*>(.*?)<\/div><div class="value"[^>]*>(.*?)<\/div>/g)) o[m[1]] = +m[2];
    return o;
  };
  return { el, set, counts, alerts, saved, store, agree: () => el('agreement-stats').innerHTML, warn: () => el('warn-banner').innerHTML,
    click: (id) => el(id).on.click(), load: (name, t) => el('file-import').on.change({ target: { files: [{ name, text: t }], value: '' } }) };
}

const BASE = 'R1, Trial one, include, include, full_text, \nR2, Trial two, exclude, exclude, full_text, wrong design\nR3, Trial three, duplicate, duplicate, , ';

test('the page\'s own CSV export, pasted or imported, gives the same counts', async () => {
  const a = await open(BASE), want = a.counts();
  assert.equal(want['Studies included'], 1);
  assert.equal(want['Reports excluded with reasons'], 1);
  a.click('btn-csv');
  const csv = a.saved.at(-1).text;
  const b = await open(csv);
  assert.deepEqual(b.counts(), want);
  assert.equal(b.agree(), a.agree());
  const c = await open('');
  c.load('prisma-screen.csv', csv);
  assert.deepEqual(c.counts(), want);
});

test('a quoted title may contain commas, and JSON export then import keeps it', async () => {
  const a = await open('R1, "Dapagliflozin in heart failure, reduced EF", include, include, full_text, \nR2, B, exclude, include, full_text, design, and dose');
  assert.equal(a.counts()['Studies included'], 1);
  assert.match(a.agree(), /50\.0%/);
  a.click('btn-json');
  const b = await open('');
  b.load('x.json', a.saved.at(-1).text);
  assert.deepEqual(b.counts(), a.counts());
  assert.match(b.el('#records-table tbody').innerHTML, /heart failure, reduced EF/);
});

for (const [what, line] of [
  ['an unquoted comma in the title', 'R4, Dapagliflozin in heart failure, reduced EF, include, include, full_text, '],
  ['an unknown decision', 'R4, Trial four, rejected, rejected, title_abstract, '],
  ['an unknown stage', 'R4, Trial four, exclude, exclude, wrong population'],
  ['an unclosed quote', 'R4, "Trial four, include, include, full_text, '],
]) test(what + ' is named and nothing is counted, pushed or exported', async () => {
  const p = await open(BASE + '\n' + line);
  assert.deepEqual(p.counts(), {});
  assert.doesNotMatch(p.agree(), /κ<\/span><span class="v">/);
  assert.match(p.warn(), /Line 4/);
  p.click('btn-push-prisma'); p.click('btn-json'); p.click('btn-csv');
  assert.equal(p.store['prisma-flow-v1'], undefined);
  assert.equal(p.saved.length, 0);
  p.set(BASE);
  assert.equal(p.counts()['Studies included'], 1);
  assert.equal(p.warn(), '');
});

test('"excluded", "included" and "full-text" are read as they are meant', async () => {
  const c = (await open('R1, A, included, included, full-text, \nR2, B, excluded, excluded, title/abstract, \nR3, C, excluded, excluded, Full text, design')).counts();
  assert.deepEqual([c['Excluded at screening'], c['Reports sought'], c['Reports assessed'], c['Reports excluded with reasons'], c['Studies included']], [1, 2, 2, 1, 1]);
});

test('only a retrieval failure counts as not retrieved', async () => {
  const one = async (reason) => { const c = (await open('R1, A, exclude, exclude, full_text, ' + reason)).counts(); return [c['Reports not retrieved'], c['Reports excluded with reasons']]; };
  for (const r of ['full text not in English', 'full text not an RCT']) assert.deepEqual(await one(r), [0, 1], r);
  for (const r of ['full text not obtained', 'full text not obtainable', 'full text not available', 'not retrieved', 'unobtainable']) assert.deepEqual(await one(r), [1, 0], r);
});

test('other wordings of a retrieval failure that main counted as not retrieved still are', async () => {
  const one = async (reason) => { const c = (await open('R1, A, exclude, exclude, full_text, ' + reason)).counts(); return [c['Reports not retrieved'], c['Reports assessed'], c['Reports excluded with reasons']]; };
  for (const r of ['full text not provided by authors', 'full text not yet available', 'full-text not received', 'Full text not supplied', 'full text not retrievable', 'full text not accessible'])
    assert.deepEqual(await one(r), [1, 0, 0], r);
});

test('kappa is undefined, not 0.000, when both reviewers used one category (R: irr::kappa2 gives NaN)', async () => {
  const p = await open('R1, A, include, include, , \nR2, B, include, include, , ');
  assert.match(p.agree(), /100\.0%/);
  assert.match(p.agree(), /undefined/);
  assert.doesNotMatch(p.agree(), /0\.000/);
});

test('any other "full text not ..." wording keeps main\'s reading (not retrieved); only "not a/an ..." and "not in English" are exclusions', async () => {
  const one = async (reason) => { const c = (await open('R1, A, exclude, exclude, full_text, ' + reason)).counts(); return [c['Reports not retrieved'], c['Reports assessed'], c['Reports excluded with reasons']]; };
  for (const r of ['full text not possible to obtain', 'full text not returned by authors', 'full text not in library', 'full-text not held'])
    assert.deepEqual(await one(r), [1, 0, 0], r);
  for (const r of ['full text not in English', 'Full-text not a randomised trial', 'full text not written in English'])
    assert.deepEqual(await one(r), [0, 1, 1], r);
});

// Codex third review of #931: main matched only "full text not" with a space, so hyphenated eligibility reasons were
// exclusions on main; the hyphen support turned them into "not retrieved".
test('"full-text not <eligibility reason>" stays an exclusion, as on main; hyphenated retrieval failures are not retrieved', async () => {
  const one = async (reason) => { const c = (await open('R1, A, exclude, exclude, full_text, ' + reason)).counts(); return [c['Reports not retrieved'], c['Reports assessed'], c['Reports excluded with reasons']]; };
  for (const r of ['full-text not eligible (wrong population)', 'full-text not relevant to review question', 'full-text not randomised', 'fulltext not eligible'])
    assert.deepEqual(await one(r), [0, 1, 1], r);
  for (const r of ['full-text not available', 'full-text not obtained', 'full-text not held', 'full-text not possible to obtain'])
    assert.deepEqual(await one(r), [1, 0, 0], r);
});

// Codex fourth review of #931: "yet" alone was taken as a retrieval failure, so "full-text not yet peer reviewed"
// (an eligibility exclusion, read as one on main) became "not retrieved".
test('"full-text not yet <eligibility reason>" stays an exclusion, as on main; "not yet available" is not retrieved', async () => {
  const one = async (reason) => { const c = (await open('R1, A, exclude, exclude, full_text, ' + reason)).counts(); return [c['Reports not retrieved'], c['Reports assessed'], c['Reports excluded with reasons']]; };
  for (const r of ['full-text not yet peer reviewed', 'full-text not yet published in a peer-reviewed journal'])
    assert.deepEqual(await one(r), [0, 1, 1], r);
  for (const r of ['full-text not yet available', 'full-text not yet received', 'full text not yet available'])
    assert.deepEqual(await one(r), [1, 0, 0], r);
});

// Codex fifth review of #931: "possible" alone was taken as a retrieval failure, so "full-text not possible to
// extract outcome data" (an eligibility exclusion, read as one on main) became "not retrieved".
test('"full-text not possible to <do something other than get the report>" stays an exclusion, as on main', async () => {
  const one = async (reason) => { const c = (await open('R1, Trial one, exclude, exclude, full_text, ' + reason)).counts(); return [c['Reports not retrieved'], c['Reports assessed'], c['Reports excluded with reasons']]; };
  for (const r of ['full-text not possible to extract outcome data', 'full-text not possible to determine study design'])
    assert.deepEqual(await one(r), [0, 1, 1], r);
  for (const r of ['full-text not possible to obtain', 'full-text not possible to retrieve', 'fulltext not possible to access', 'full text not possible to obtain'])
    assert.deepEqual(await one(r), [1, 0, 0], r);
});

// Codex sixth review of #931: a retrieval verb after "possible to" can be about data inside a retrieved report
// ("not possible to obtain outcome data"), an exclusion on main. Only the report itself as the object, or no object,
// is a retrieval failure.
test('"full-text not possible to obtain <something inside the report>" stays an exclusion, as on main', async () => {
  const one = async (reason) => { const c = (await open('R1, Trial one, exclude, exclude, full_text, ' + reason)).counts(); return [c['Reports not retrieved'], c['Reports assessed'], c['Reports excluded with reasons']]; };
  for (const r of ['full-text not possible to obtain outcome data', 'full-text not possible to find separate results for adults',
    'full-text not possible to get subgroup data', 'fulltext not possible to locate the primary outcome'])
    assert.deepEqual(await one(r), [0, 1, 1], r);
  for (const r of ['full-text not possible to obtain', 'full-text not possible to obtain the report', 'full-text not possible to obtain from authors',
    'full-text not possible to get a copy', 'full-text not possible to locate (journal discontinued)', 'full-text not possible to access the full text'])
    assert.deepEqual(await one(r), [1, 0, 0], r);
});

// Main read every stage it did not know as title/abstract. Naming "TiAb", "T/A" or "screening" as an unknown stage
// withheld all counts for a file main counted correctly. The usual names of the title/abstract stage are read as
// main read them; a stage that is none of them (a reason in the stage column) is still named.
test('the usual abbreviations of the title/abstract stage are read as title/abstract, as on main', async () => {
  const rows = (stage) => 'R1, Trial one, include, include, full_text, \nR2, Trial two, exclude, exclude, ' + stage + ', wrong design\nR3, Trial three, include, exclude, ' + stage + ', ';
  const want = (await open(rows('title_abstract'))).counts();
  assert.equal(want['Excluded at screening'], 1); assert.equal(want['Studies included'], 1);
  for (const stage of ['TiAb', 'T/A', 'screening', 'Ti/Ab', 'TIAB', 'title/abstract', 'Title & Abstract', 'title and abstract screening',
    'abstract screening', 'title screening', 'TiAb screening', 'Screen', 'titles/abstracts', 'title-abstract', 'TA']) {
    const p = await open(rows(stage));
    assert.deepEqual(p.counts(), want, stage);
    assert.equal(p.warn(), '', stage);
    assert.match(p.el('#records-table tbody').innerHTML, /<td>title_abstract<\/td>/, stage);
  }
  // controls: a full-text name is not read as title/abstract, and a reason in the stage column is still named
  assert.equal((await open(rows('full-text'))).counts()['Excluded at screening'], 0);
  for (const stage of ['wrong population', 'full text screening', 'stage 2']) {
    const p = await open(rows(stage));
    assert.deepEqual(p.counts(), {}, stage);
    assert.match(p.warn(), /Line 2/, stage);
  }
});
