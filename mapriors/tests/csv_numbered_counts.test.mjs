// node --test mapriors/tests/csv_numbered_counts.test.mjs
// Synthetic CSV source cells reproduce #1175; no research data are used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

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

for (const header of ['n1i', 'nobs1', 'N2I', 'NOBS12']) {
  for (const type of ['continuous', 'binary']) {
    test(`${type}: ${header} retains its denominator before fallback aliases`, () => {
      for (const fallback of ['randomized', 'subjects', 'participants', 'randomised', '']) {
        for (const reverse of [false, true]) {
          const columns = [[header, 25], ...(type === 'continuous' ? [['mean', 10], ['sd', 5]] : [['events', 3]]),
            ...(fallback ? [[fallback, 100]] : [])];
          if (reverse) columns.reverse();
          const rows = load(type, `study,${columns.map(c => c[0]).join(',')}\nA,${columns.map(c => c[1]).join(',')}`);
          assert.deepEqual(rows, [type === 'continuous'
            ? { trial: 'A', mean: 10, sd: 5, n: 25 }
            : { trial: 'A', events: 3, n: 25 }]);
          if (type === 'continuous') assert.equal(rows[0].sd ** 2 / rows[0].n, 1);
        }
      }
    });
  }
  test(`${header} and another denominator refuse before randomized`, () => {
    const rows = load('continuous', `study,${header},n_control,mean,sd,randomized\nA,25,40,10,5,100`);
    assert.deepEqual(rows, []);
    assert.match(api.getById('csvImportNotice').textContent, new RegExp(`refused.*${header}.*n_control`));
  });
}

for (const header of ['r1', 'R2', 'r12', 'x1']) {
  for (const fallback of [true, false]) {
    test(`${header} imports events ${fallback ? 'before cases_screened' : 'without a fallback'}`, () => {
      for (const reverse of [false, true]) {
        const columns = [[header, 3], ['n', 10], ...(fallback ? [['cases_screened', 8]] : [])];
        if (reverse) columns.reverse();
        const rows = load('binary', `study,${columns.map(c => c[0]).join(',')}\nA,${columns.map(c => c[1]).join(',')}`);
        assert.deepEqual(rows, [{ trial: 'A', events: 3, n: 10 }]);
        assert.equal(rows[0].events / rows[0].n, 0.3);
      }
    });
  }
}

test('exact sample-size and event aliases retain priority over numbered candidates', () => {
  assert.deepEqual(load('continuous', 'study,n1i,nobs1,n,mean,sd,randomized\nA,40,60,25,10,5,100'),
    [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
  assert.deepEqual(load('binary', 'study,r1,events,n,cases_screened\nA,8,3,10,9'),
    [{ trial: 'A', events: 3, n: 10 }]);
});

test('numbered count aliases match whole words, never metadata substrings', () => {
  assert.deepEqual(load('continuous', 'study,n1iflag,nobs1flag,mean,sd,subjects\nA,40,60,10,5,25'),
    [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
  assert.deepEqual(load('binary', 'study,r1flag,x1flag,n,cases_screened\nA,8,9,10,3'),
    [{ trial: 'A', events: 3, n: 10 }]);
});
