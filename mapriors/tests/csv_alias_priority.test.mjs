// node --test mapriors/tests/csv_alias_priority.test.mjs
// Synthetic CSVs exercise column selection; expected values come from the named cells.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Reuse the app's DOM/import harness, as csv_se_column.test.js does.
const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, 'strict_cells.test.js'), 'utf8');
const cut = source.indexOf('function csv(type, text)');
const end = source.indexOf('\n', source.indexOf('status: getById', cut)) + 1;
const api = new Function('require', '__dirname', 'process',
  source.slice(0, end) + '\nreturn { csv, run, getById };')(
  createRequire(import.meta.url), here, { argv: [] });
function load(type, text) {
  api.run('clearAll();');
  return api.csv(type, text).studies;
}

test('explicit sd wins over an earlier std column', () => {
  const rows = load('continuous', 'trial,mean,std,sd,n\nA,10,2,5,100');
  assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 100 }]);
  assert.equal(rows[0].sd ** 2 / rows[0].n, 0.25);
});

test('n_analysed wins over the new randomized alias', () => {
  const rows = load('continuous', 'trial,avg,sd,n_analysed,randomized\nA,10,5,25,100');
  assert.deepEqual(rows, [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
  assert.equal(rows[0].sd ** 2 / rows[0].n, 1);
});

test('binary n_total wins over the new subjects alias', () => {
  const rows = load('binary', 'trial,n_total,events,subjects\nA,10,3,100');
  assert.deepEqual(rows, [{ trial: 'A', events: 3, n: 10 }]);
});

test('legacy exact SD aliases retain their priority in either column order', () => {
  for (const [preferred, other] of [['sd', 'stdDev'], ['std', 'stdev'], ['stdev', 'standard_deviation'], ['standard_deviation', 'stdDev']]) {
    for (const reverse of [false, true]) {
      const headers = reverse ? `${preferred},${other}` : `${other},${preferred}`;
      const cells = reverse ? '5,2' : '2,5';
      assert.equal(load('continuous', `trial,mean,${headers},n\nA,10,${cells},100`)[0]?.sd, 5, headers);
    }
  }
});

for (const alias of ['participants', 'subjects', 'randomised', 'randomized']) {
  test(`${alias} is a fallback after established sample-size matches`, () => {
    for (const headers of [`${alias},n_analysed`, `n_analysed,${alias}`]) {
      const cells = headers.startsWith(alias) ? '100,25' : '25,100';
      assert.equal(load('continuous', `trial,avg,sd,${headers}\nA,10,5,${cells}`)[0]?.n, 25, headers);
    }
    assert.equal(load('binary', `trial,events,${alias}\nA,3,100`)[0]?.n, 100);
    assert.equal(load('binary', `trial,events,total_count,${alias}\nA,3,25,100`)[0]?.n, 25);
    assert.equal(load('binary', `trial,n_events,n_total,${alias}\nA,3,25,100`)[0]?.n, 25);
  });
}

test('a new alias cannot bypass ambiguous existing n columns', () => {
  const rows = load('binary', 'trial,events,n_screened,n_analysed,subjects\nA,3,500,25,100');
  assert.deepEqual(rows, []);
  assert.match(api.getById('csvImportNotice').textContent, /refused.*n_screened.*n_analysed/);
});
