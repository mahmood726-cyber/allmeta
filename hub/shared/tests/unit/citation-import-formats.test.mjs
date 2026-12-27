// shared/citation-import.js: NBIB, BibTeX and the CSV delimiter, as used by the Screen and Extract pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const A = createRequire(import.meta.url)('../../../../shared/citation-import.js');

test('BibTeX: nested braces, quotes, macros, joins, LaTeX accents', () => {
  const r = A.parseBibtex(String.raw`@comment{x} @string{lan = "Lancet"}
@Article{a1, title = "{SGLT2} in M{\'e}ni{\`e}re \& \emph{more}", author={M{\"u}ller, J{\"o}rg and {\O}st, K and {WHO Group}},
  year=2020, journal = lan # " Neurology", abstract={Line one,
  two {nested, x = 5} 50\% of 10}, doi={10.1/a\_b}, keywords={heart; kidney}}
@inproceedings(b2, Title={T two}, date={2021-05-01}, booktitle={Conf})`);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { title: 'SGLT2 in Ménière & more', abstract: 'Line one, two nested, x = 5 50% of 10', authors: ['Müller, Jörg', 'Øst, K', 'WHO Group'],
    year: '2020', journal: 'Lancet Neurology', doi: '10.1/a_b', pmid: '', keywords: ['heart', 'kidney'] });
  assert.equal(r[1].title, 'T two'); assert.equal(r[1].year, '2021'); assert.equal(r[1].journal, 'Conf');
});

test('NBIB: wrapped lines, CRLF, DOI among other ids, missing fields', () => {
  const r = A.parseNbib('PMID- 123\r\nTI  - Long title that\r\n      wraps.\r\nAB  - BACKGROUND: x\r\n      METHODS: 你好\r\nFAU - Smith, John\r\nAU  - Smith J\r\nDP  - 2020 Jan\r\nTA  - Lancet\r\nAID - S0140 [pii]\r\nAID - 10.1016/x [doi]\r\n\r\nPMID- 124\r\nTI  - Second\r\n');
  assert.deepEqual(r, [{ authors: ['Smith J'], keywords: [], pmid: '123', title: 'Long title that wraps.', abstract: 'BACKGROUND: x METHODS: 你好', year: '2020', journal: 'Lancet', doi: '10.1016/x' },
    { authors: [], keywords: [], pmid: '124', title: 'Second' }]);
});

test('CSV delimiter is the one that makes a title column', () => {
  assert.equal(A.csvDelimiter('id;title;abstract\n1;a, b;c'), ';');
  assert.equal(A.csvDelimiter('\uFEFF"ID"\t"Title"\n'), '\t');
  assert.equal(A.csvDelimiter('id,title,"authors; all"\n'), ',');
  assert.equal(A.csvDelimiter('R1, no header; here\n'), ',');
});

test('5,000 BibTeX records are all read', () => {
  let s = ''; for (let i = 0; i < 5000; i++) s += `@article{k${i},\n title={Trial ${i} of {Drug}, a study},\n author={A, B and C, D},\n year={2020}\n}\n`;
  const r = A.parseBibtex(s); assert.equal(r.length, 5000); assert.equal(r[4999].title, 'Trial 4999 of Drug, a study');
});

test('BibTeX: "and" inside braces does not split an author, "others" is no author, an entry without a key is kept', () => {
  const r = A.parseBibtex('@article{a, title={T}, author={Smith, J and {Research and Development Group} and others}}\n@article{title={No key}, year={2011}}');
  assert.deepEqual(r[0].authors, ['Smith, J', 'Research and Development Group']);
  assert.equal(r.length, 2);
  assert.equal(r[1].title, 'No key');
  assert.equal(r[1].year, '2011');
});
