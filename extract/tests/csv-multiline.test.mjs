// Run from the repository root: node --test extract/tests/csv-multiline.test.mjs
// Reference-manager and screening exports quote abstracts that contain line breaks.
// Each quoted field must stay one field and each record one record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function splitCSVLine(');
const end = html.indexOf('    function parseRIS(');
assert.ok(start > 0 && end > start, 'CSV parser markers');
const ctx = vm.createContext({});
// The page's CSV reader uses the shared citation module, loaded before it.
vm.runInContext(readFileSync(new URL('../../shared/citation-import.js', import.meta.url), 'utf8'), ctx);
vm.runInContext(html.slice(start, end) + '\nthis.parseCSV = parseCSV;', ctx);
const plain = x => JSON.parse(JSON.stringify(x));

const csv = [
  'Title,Abstract,Authors,Year,DOI',
  '"Trial A","Background: first paragraph.',
  '',
  'Methods: 120 patients, randomised.",Smith J; Doe A,2019,10.1/a',
  '"Trial B, with a comma","Single-line abstract with ""quotes"".",Roe B,2020,10.1/b',
  '"Trial C","Results: HR 0.80 (95% CI 0.70 to 0.91)',
  'Conclusion: benefit.",Lee K,2021,10.1/c',
].join('\r\n');

test('quoted abstracts with line breaks stay in their record', () => {
  const r = plain(ctx.parseCSV(csv));
  assert.deepEqual(r.map(x => x.title), ['Trial A', 'Trial B, with a comma', 'Trial C']);
  assert.match(r[0].abstract, /^Background: first paragraph\.\s+Methods: 120 patients, randomised\.$/);
  assert.equal(r[0].year, '2019');
  assert.equal(r[0].doi, '10.1/a');
  assert.equal(r[1].abstract, 'Single-line abstract with "quotes".');
  assert.match(r[2].abstract, /HR 0\.80 \(95% CI 0\.70 to 0\.91\)\s+Conclusion: benefit\./);
  assert.equal(r[2].authors, 'Lee K');
});

test('control: simple one-line rows are unchanged', () => {
  const r = plain(ctx.parseCSV('title,abstract,year\nA,abs a,2001\n\nB,abs b,2002\n'));
  assert.deepEqual(r.map(x => [x.title, x.abstract, x.year]), [['A', 'abs a', '2001'], ['B', 'abs b', '2002']]);
});

test('an inch mark in an unquoted cell does not swallow the records after it', () => {
  const r = plain(ctx.parseCSV('title,abstract,year\n5" stent trial,abs a,2001\nB,uses a 12" screen,2002\nC,abs c,2003\n'));
  assert.deepEqual(r.map(x => [x.title, x.abstract, x.year]),
    [['5" stent trial', 'abs a', '2001'], ['B', 'uses a 12" screen', '2002'], ['C', 'abs c', '2003']]);
});

test('a quoted cell that never closes costs its own line, not every record after it', () => {
  const r = plain(ctx.parseCSV('title,abstract\nA,"abs a\nB,abs b\nC,abs c\n'));
  assert.deepEqual(r.map(x => x.title), ['A', 'B', 'C']);
});

test('escaped quotes beside line breaks and CR-only line ends stay in their record', () => {
  // The reader turns every line end into \n, so the break inside the cell is kept as \n.
  const r = plain(ctx.parseCSV('title,abstract\r"A ""x""","""l1""\rl2, n=30"\rB,b'));
  assert.deepEqual(r.map(x => [x.title, x.abstract]), [['A "x"', '"l1"\nl2, n=30'], ['B', 'b']]);
});
