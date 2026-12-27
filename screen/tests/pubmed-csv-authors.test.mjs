// Run from the repository root: node --test screen/tests/pubmed-csv-authors.test.mjs
// PubMed's CSV export ends the Authors cell with a full stop ("Polack FP, Thomas SJ, Kitchin N.") and puts a
// group author after a semicolon ("...; DAPA-HF Trial Committees and Investigators."). Each author must
// become one entry, so the first author is the first author and the copy from Scopus or Web of Science
// is found by author and year.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import D from '../duplicates.js';

const W = createRequire(import.meta.url)('../workflow.js');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function clean('), end = html.indexOf('    function addRecords(');
assert.ok(start > 0 && end > start, 'import markers');
const ctx = vm.createContext({ csvRows: W.csvRows, D });
// The page's reader uses window.AlmCitationImport from the shared module, loaded before it.
ctx.window = ctx;
vm.runInContext(readFileSync(new URL('../../shared/citation-import.js', import.meta.url), 'utf8'), ctx);
vm.runInContext('var LS_KEY = "screen-v1"; var W = { normalize: function (rec) { return rec; }, csvRows: csvRows };\n' + html.slice(start, end) + '\nthis.detectAndParse = detectAndParse; this.dedupCore = dedupCore;', ctx);

const HEAD = 'PMID,Title,Authors,Citation,First Author,Journal/Book,Publication Year,Create Date,PMCID,NIHMS ID,DOI\r\n';
const row = (pmid, title, authors, first, year) => pmid + ',' + title + ',"' + authors + '",N Engl J Med. ' + year + ',' + first + ',N Engl J Med,' + year + ',' + year + '/01/01,,,\r\n';
const authors = cell => [...ctx.detectAndParse(HEAD + row('1', 'A title', cell, 'X', '2020'), 'csv-x.csv')[0].authors];

test('the full stop that ends a PubMed Authors cell is not part of the last author', () => {
  assert.deepEqual(authors('Polack FP, Thomas SJ, Kitchin N.'), ['Polack FP', 'Thomas SJ', 'Kitchin N']);
  assert.deepEqual(authors('Polack FP.'), ['Polack FP']);
  assert.deepEqual(authors('van der Meer P, O\'Connor CM, Lopez-Sendon J, Kim JH Jr.'), ['van der Meer P', 'O\'Connor CM', 'Lopez-Sendon J', 'Kim JH Jr']);
});

test('a group author after a semicolon is one more author, kept whole', () => {
  assert.deepEqual(authors('McMurray JJV, Solomon SD, Inzucchi SE, Langkilde AM; DAPA-HF Trial Committees and Investigators.'),
    ['McMurray JJV', 'Solomon SD', 'Inzucchi SE', 'Langkilde AM', 'DAPA-HF Trial Committees and Investigators']);
  assert.deepEqual(authors('Smith J, Jones K; ABC Study Group; XYZ Consortium.'), ['Smith J', 'Jones K', 'ABC Study Group', 'XYZ Consortium']);
});

test('a real PubMed row is paired with its Scopus copy by first author and year', () => {
  const recs = [...ctx.detectAndParse(HEAD + row('31535829', 'Dapagliflozin in Patients with Heart Failure and Reduced Ejection Fraction',
    'McMurray JJV, Solomon SD, Inzucchi SE, Langkilde AM; DAPA-HF Trial Committees and Investigators.', 'McMurray JJV', '2019'), 'csv-x.csv'),
  ...ctx.detectAndParse('"Authors","Title","Year","Source title","DOI"\r\n"McMurray J.J.V.; Solomon S.D.; Inzucchi S.E.; Langkilde A.M.","Dapagliflozin in patients with heart failure and reduced ejection fraction: results of the DAPA-HF trial","2019","New England Journal of Medicine",""\r\n', 'scopus.csv')];
  recs.forEach((r, i) => { r.id = 'r' + i; });
  // The page suggests the pair; the reviewer confirms it.
  assert.deepEqual([...ctx.dedupCore(recs, {}).pairs].map(p => [p.a, p.b, p.reason.replace(/\d+/, 'n')]), [['r0', 'r1', 'titles n% alike, same first author and year']]);
});

test('control: other author cells read as before', () => {
  assert.deepEqual(authors('McMurray J.J.V.; Solomon S.D.'), ['McMurray J.J.V.', 'Solomon S.D.']);          // Scopus
  assert.deepEqual(authors('McMurray, J and Solomon, S'), ['McMurray, J', 'Solomon, S']);                    // Rayyan
  assert.deepEqual(authors('McMurray, JJV; Solomon, SD'), ['McMurray, JJV', 'Solomon, SD']);                 // Web of Science
  assert.deepEqual(authors('Smith J; Jones K and Lee M'), ['Smith J', 'Jones K', 'Lee M']);
  assert.deepEqual(authors('McMurray JJV, Solomon SD, Inzucchi SE'), ['McMurray JJV', 'Solomon SD', 'Inzucchi SE']);
});
