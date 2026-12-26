// Run from the repository root: node --test citation-dedup/tests/title-numbers-on-main.test.mjs
// The title-number rule on main's strongest-first clustering: both engines, no chaining through a title without
// numbers, any input order, Roman numerals, and markup or entities that are not numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    const STOPWORDS'), end = html.indexOf('    // --- render ---');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedup = dedup; this.normDOI = normDOI;', ctx);
const R = (id, title, doi = '') => ({ id, title, authors: 'Smith J', year: '2020', journal: 'J', doi });
const ids = (recs, engine) => JSON.stringify(Array.from(ctx.dedup(recs, 0.85, 1, 'yes', engine), g => Array.from(g, i => recs[i].id).sort().join('')).sort());
const pair = (a, b, engine) => ids([R('a', a), R('b', b)], engine);
const ONE = '["ab"]', TWO = '["a","b"]';

for (const engine of ['rules', 'learned']) {
  test(engine + ': reports that differ in a number stay apart, Roman numerals included', () => {
    for (const [t, x, y] of [
      ['Efficacy of insulin degludec in type % diabetes: a randomised controlled trial', '1', '2'],
      ['Efficacy of insulin degludec in type % diabetes: a randomised controlled trial', 'I', 'II'],
      ['Pembrolizumab plus chemotherapy in advanced gastric cancer: a phase % randomised trial', 'II', 'III'],
      ['Survival after resection of stage % colon cancer in older adults: a cohort study', 'I-II', 'I-III'],
    ]) assert.equal(pair(t.replace('%', x), t.replace('%', y), engine), TWO, x + ' / ' + y);
  });
  test(engine + ': a title without a number does not chain two different numbers together, in any input order', () => {
    const t = 'Effects of melatonin% on sleep quality in adults with insomnia: a randomised trial';
    const r = [R('a', t.replace('%', ' 2 mg')), R('b', t.replace('%', '')), R('c', t.replace('%', ' 5 mg'))];
    const out = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map(o => ids(o.map(i => r[i]), engine));
    assert.ok(!/a[^"]*c/.test(out[0]), out[0]);
    assert.equal(new Set(out).size, 1, out.join(' '));
  });
  test(engine + ': the same title in another spelling still merges', () => {
    for (const [a, b] of [
      ['Effect of 5 mg drug on patients&#39; quality of life in heart failure', 'Effect of 5 mg drug on patients\u2019 quality of life in heart failure'],
      ['Outcomes at 6&#8211;12 months after knee surgery in older adults', 'Outcomes at 6\u201312 months after knee surgery in older adults'],
      ['CO<sub>2</sub> insufflation for colonoscopy: 6 month results', 'CO2 insufflation for colonoscopy: 6 month results'],
      ['Pembrolizumab plus chemotherapy in advanced gastric cancer: a phase II randomised trial', 'Pembrolizumab plus chemotherapy in advanced gastric cancer: a phase 2 randomised trial'],
    ]) assert.equal(pair(a, b, engine), ONE, a);
  });
}
test('a shared DOI still merges a title with a mistyped number', () => {
  const t = 'Efficacy of insulin degludec in type % diabetes: a randomised controlled trial';
  assert.equal(ids([R('a', t.replace('%', '1'), '10.1/x'), R('b', t.replace('%', '2'), '10.1/x')]), ONE);
});
test('a link query is cut, but an encoded "#" that ends a DOI is kept', () => {
  assert.equal(ctx.normDOI('https://doi.org/10.1000/a?utm_source=x'), '10.1000/a');
  assert.equal(ctx.normDOI('https://doi.org/10.1002/1521-3773(2001)40:1%3C1::AID%3E3.0.CO;2-%23'), '10.1002/1521-3773(2001)40:1<1::aid>3.0.co;2-#');
});
