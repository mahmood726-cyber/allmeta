// Run from the repository root: node --test citation-dedup/tests/distinct-reports-and-csv.test.mjs
// (1) Two reports of one trial with different DOIs and different numbers in the title
// ("12-month" vs "24-month" outcomes) are different papers; merging them drops one from the
// screening set. True duplicates (same title, one DOI missing) must still merge.
// (2) The app's own CSV export quotes fields with commas, doubled quotes and line breaks;
// importing that file again must give back the same records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    const STOPWORDS');
const end = html.indexOf('    // --- render ---');
assert.ok(start > 0 && end > start, 'script markers');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedup = dedup; this.parseInput = parseInput; this.titleNumbers = titleNumbers;', ctx);
// main lists the record it keeps first in each cluster; these tests are about membership, so sort within clusters
const page = ctx.dedup; ctx.dedup = (...a) => page(...a).map(g => [...g].sort((x, y) => x - y));
const plain = x => JSON.parse(JSON.stringify(x));
const R = (id, title, authors, year, doi) => ({ id, title, authors, year, journal: '', doi: doi || '' });

test('reports with different DOIs or different title numbers are kept apart', () => {
  const recs = [
    R('1', 'Dapagliflozin in heart failure with reduced ejection fraction: 12-month outcomes', 'McMurray JJ', '2020', '10.1000/a'),
    R('2', 'Dapagliflozin in heart failure with reduced ejection fraction: 24-month outcomes', 'McMurray JJ', '2020', '10.1000/b'),
    R('3', 'Insulin degludec in type 1 diabetes: a randomised trial', 'Heller S', '2012', ''),
    R('4', 'Insulin degludec in type 2 diabetes: a randomised trial', 'Heller S', '2012', ''),
  ];
  assert.deepEqual(plain(ctx.dedup(recs, 0.85, 1, 'yes')), [[0], [1], [2], [3]]);
});

test('control: true duplicates still merge', () => {
  const recs = [
    R('1', 'Empagliflozin in heart failure with a preserved ejection fraction', 'Anker SD', '2021', '10.1056/NEJMoa2107038'),
    R('2', 'Empagliflozin in Heart Failure with a Preserved Ejection Fraction.', 'Anker SD', '2021', ''),
    R('3', 'Effect of CRASH-2 tranexamic acid on death', 'Shakur H', '2010', ''),
    R('4', 'Effect of CRASH-2 tranexamic acid on death.', 'Shakur H', '2010', ''),
  ];
  assert.deepEqual(plain(ctx.dedup(recs, 0.85, 1, 'yes')), [[0, 1], [2, 3]]);
});

test('quoted CSV fields with doubled quotes and line breaks are read whole', () => {
  const csv = 'id,title,authors,year,journal,doi\r\n' +
    '1,"The ""ACCORD"" trial, revisited","Smith, J",2010,NEJM,10.1/x\r\n' +
    '2,"Line one\nline two",Doe A,2011,BMJ,10.1/y\r\n' +
    '3,Plain title,Roe B,2012,JAMA,\r\n';
  const recs = plain(ctx.parseInput(csv, 'csv'));
  assert.equal(recs.length, 3);
  assert.deepEqual(recs.map(r => [r.id, r.title, r.authors, r.year]), [
    ['1', 'The "ACCORD" trial, revisited', 'Smith, J', '2010'],
    ['2', 'Line one\nline two', 'Doe A', '2011'],
    ['3', 'Plain title', 'Roe B', '2012'],
  ]);
});

test('control: titles-only input is one record per line', () => {
  assert.deepEqual(plain(ctx.parseInput('First title\n\nSecond "quoted" title\n', 'titles')).map(r => r.title),
    ['First title', 'Second "quoted" title']);
});

// Follow-up (review findings).
test('a headerless quoted CSV keeps its first row (ID-001 is not a header)', () => {
  const csv = '"ID-001","Effects of melatonin on sleep quality","Smith J","2020","BMJ","10.1000/a"\n' +
    '"ID-002","Effects of exercise on sleep quality","Jones K","2021","BMJ","10.1000/b"\n';
  assert.deepEqual(plain(ctx.parseInput(csv, 'csv')).map(r => r.id), ['ID-001', 'ID-002']);
  // control: a real header row is still skipped
  assert.deepEqual(plain(ctx.parseInput('Record ID,Title\nR1,A title\n', 'csv')).map(r => r.id), ['R1']);
});

test('a record without a DOI does not chain two different DOIs into one cluster', () => {
  const t = 'Effects of melatonin on sleep quality in adults with insomnia';
  const cl = plain(ctx.dedup([R('A', t, 'Smith J', '2020', '10.1000/a'), R('B', t, 'Smith J', '2020', ''),
    R('C', t, 'Smith J', '2020', '10.1000/c')], 0.85, 1, 'yes'));
  assert.ok(!cl.some(g => g.includes(0) && g.includes(2)), JSON.stringify(cl));
  assert.equal(cl.length, 2);
});

test('decimal doses are different numbers; number formatting is not', () => {
  const D = (a, b) => plain(ctx.dedup([R('1', a, 'Smith J', '2020', ''), R('2', b, 'Smith J', '2020', '')], 0.85, 1, 'yes')).length;
  assert.equal(D('Effects of melatonin 0.5 mg on sleep quality in adults with insomnia',
    'Effects of melatonin 5.0 mg on sleep quality in adults with insomnia'), 2);
  assert.equal(D('Efficacy and safety of semaglutide 2 mg in adults with obesity: a randomized controlled trial',
    'Efficacy and safety of semaglutide 2.0 mg in adults with obesity: a randomized controlled trial'), 1);
  assert.equal(D('Vitamin D 1,000 IU daily in older adults with low bone density: a randomized trial',
    'Vitamin D 1000 IU daily in older adults with low bone density: a randomized trial'), 1);
});

// Third round (review findings).
test('a stray quote in a pasted CSV does not swallow the records after it', () => {
  const inch = 'R1,Effect of a 5" stent on restenosis,Smith J,2010,JACC,\nR2,Second paper,Doe A,2011,BMJ,\nR3,Third paper,Roe B,2012,JAMA,\n';
  const a = plain(ctx.parseInput(inch, 'csv'));
  assert.deepEqual(a.map(r => [r.id, r.title]), [['R1', 'Effect of a 5" stent on restenosis'], ['R2', 'Second paper'], ['R3', 'Third paper']]);
  // a quote at the start of a field that never closes swallows later rows: main refuses the file and names the line
  const open = 'R1,"Quoted, fine",Smith J,2010,JACC,\nR2,"Never closed,Doe A,2011,BMJ,\nR3,Third paper,Roe B,2012,JAMA,\n';
  assert.throws(() => ctx.parseInput(open, 'csv'), /Unclosed quote.*line 2/);
});

test('number and DOI formatting alone do not keep duplicates apart', () => {
  const D = (a, b, da = '', db = '') => plain(ctx.dedup([R('1', a, 'Smith J', '2020', da), R('2', b, 'Smith J', '2020', db)], 0.85, 1, 'yes')).length;
  assert.equal(D('Vitamin D\u2083 supplementation and 25-hydroxyvitamin D in 2000 older adults',
    'Vitamin D3 supplementation and 25-hydroxyvitamin D in 2000 older adults'), 1);
  const t = 'Effects of melatonin on sleep quality in adults with insomnia';
  for (const [x, y] of [['10.1000/abc', 'doi.org/10.1000/abc'], ['10.1000/abc', 'https://www.doi.org/10.1000/abc'],
    ['10.1000/abc', '10.1000/abc.'], ['10.1000/abc', 'DOI 10.1000/abc']])
    assert.equal(D(t, t, x, y), 1, x + ' | ' + y);
});

// Fourth round: a space before a quoted field (", "Smith, J"") still opens the quote, and DOI
// wrappers combined ("doi: https://doi.org/...", "... [doi].") still read as the same DOI.
test('spaces before quoted fields and combined DOI wrappers', () => {
  const csv = 'id,title,authors,year,journal,doi\nR1, "Melatonin, sleep and insomnia", "Smith, J", 2020, BMJ, 10.1000/a\n';
  assert.deepEqual(plain(ctx.parseInput(csv, 'csv')).map(r => [r.title, r.authors, r.year, r.journal, r.doi]),
    [['Melatonin, sleep and insomnia', 'Smith, J', '2020', 'BMJ', '10.1000/a']]);
  const t = 'Effects of melatonin on sleep quality in adults with insomnia';
  const D = (da, db) => plain(ctx.dedup([R('1', t, 'Smith J', '2020', da), R('2', t, 'Smith J', '2020', db)], 0.85, 1, 'yes')).length;
  assert.equal(D('10.1000/a', 'doi: https://doi.org/10.1000/a'), 1);
  assert.equal(D('10.1000/a', '10.1000/a [doi].'), 1);
  assert.equal(D('10.1000/a', 'https://doi.org/10.1000/a [doi]'), 1);
  assert.equal(D('10.1000/a', '10.1000/b [doi]'), 2);
});

// Sixth round. (a) Excel and many tools write a byte-order mark first; main's trim() removed it, and the
// quote after it must still open a quoted field. (b) "N/A" in the DOI column is a missing DOI, and a
// percent-encoded DOI URL is the same DOI; neither may block a merge as a "different DOI".
// (c) ".5 mg" is 0.5, not 5, so it is kept apart from 5 mg and merged with 0.5 mg.
test('a CSV that starts with a byte-order mark keeps its fields', () => {
  const recs = plain(ctx.parseInput('\uFEFF"Smith, 2020","Effects of melatonin on sleep quality","Smith J","2020","BMJ","10.1000/a"\n', 'csv'));
  assert.equal(recs.length, 1);
  assert.equal(recs[0].id, 'Smith, 2020');
  assert.equal(recs[0].title, 'Effects of melatonin on sleep quality');
  assert.equal(recs[0].doi, '10.1000/a');
});

test('"N/A" and a percent-encoded DOI do not count as a different DOI', () => {
  const t = 'Effects of melatonin on sleep quality in adults with insomnia';
  for (const d2 of ['N/A', 'https://doi.org/10.1000%2Fa', 'none', '-']) {
    assert.deepEqual(plain(ctx.dedup([R('1', t, 'Smith J', '2020', '10.1000/a'), R('2', t, 'Smith J', '2020', d2)], 0.85, 1, 'yes')), [[0, 1]], d2);
  }
  // control: a real different DOI still keeps them apart
  assert.deepEqual(plain(ctx.dedup([R('1', t, 'Smith J', '2020', '10.1000/a'), R('2', t, 'Smith J', '2020', '10.1000/b')], 0.85, 1, 'yes')), [[0], [1]]);
});

test('a dose written ".5 mg" is 0.5 mg', () => {
  const t = d => `Effects of melatonin ${d} mg on sleep quality in adults with insomnia`;
  assert.deepEqual(plain(ctx.dedup([R('1', t('.5'), 'Smith J', '2020'), R('2', t('5'), 'Smith J', '2020')], 0.85, 1, 'yes')), [[0], [1]]);
  assert.deepEqual(plain(ctx.dedup([R('1', t('.5'), 'Smith J', '2020'), R('2', t('0.5'), 'Smith J', '2020')], 0.85, 1, 'yes')), [[0, 1]]);
});

test('"1 000 IU" is 1000 IU (space or thin-space thousands), but "D3 800" stays two numbers', () => {
  const t = d => `Vitamin D ${d} IU daily in older adults with low bone density: a randomized trial`;
  for (const sp of ['1 000', '1\u2009000', '1\u00a0000'])
    assert.deepEqual(plain(ctx.dedup([R('1', t(sp), 'Smith J', '2020'), R('2', t('1000'), 'Smith J', '2020')], 0.85, 1, 'yes')), [[0, 1]]);
  assert.equal(ctx.titleNumbers('Vitamin D3 800 IU'), '3,800');
});

test('a DOI link with a query string or fragment is the same DOI', () => {
  const t = 'Effects of melatonin on sleep quality in adults with insomnia';
  for (const d of ['https://doi.org/10.1000/a?utm_source=pubmed', 'https://doi.org/10.1000/a#abstract'])
    assert.deepEqual(plain(ctx.dedup([R('1', t, 'Smith J', '2020', '10.1000/a'), R('2', t, 'Smith J', '2020', d)], 0.85, 1, 'yes')), [[0, 1]]);
  assert.deepEqual(plain(ctx.dedup([R('1', t, 'Smith J', '2020', '10.1000/a'), R('2', t, 'Smith J', '2020', 'https://doi.org/10.1000/b?x=1')], 0.85, 1, 'yes')), [[0], [1]]);
});
