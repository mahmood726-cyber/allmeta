// node --test mapriors/tests/csv_compact_counts.test.mjs
// Synthetic source cells reproduce #1175; these are not research findings.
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

for (const alias of ['nt1', 'ni1']) {
  for (const type of ['continuous', 'binary']) {
    test(`${type}: ${alias} preserves the denominator before fallbacks`, () => {
      for (const header of [alias, alias.toUpperCase()]) {
        for (const fallback of ['randomized', 'randomised', 'subjects', 'participants', '']) {
          for (const reverse of [false, true]) {
            const columns = [[header, 25], ...(type === 'continuous' ? [['mean', 10], ['sd', 5]] : [['events', 3]]),
              ...(fallback ? [[fallback, 100]] : [])];
            if (reverse) columns.reverse();
            const rows = load(type, `study,${columns.map(c => c[0]).join(',')}\nA,${columns.map(c => c[1]).join(',')}`);
            assert.deepEqual(rows, [type === 'continuous'
              ? { trial: 'A', mean: 10, sd: 5, n: 25 }
              : { trial: 'A', events: 3, n: 25 }], columns.map(c => c[0]).join(','));
            if (type === 'continuous') assert.equal(rows[0].sd ** 2 / rows[0].n, 1);
          }
        }
      }
    });
  }
  test(`${alias} cannot bypass sample-size ambiguity`, () => {
    const rows = load('continuous', `study,${alias},n_control,mean,sd,randomized\nA,25,40,10,5,100`);
    assert.deepEqual(rows, []);
    assert.match(api.getById('csvImportNotice').textContent, new RegExp(`refused.*${alias}.*n_control`));
  });
}

for (const alias of ['ri', 'r1i']) {
  test(`${alias} preserves events before screened cases`, () => {
    for (const header of [alias, alias.toUpperCase()]) {
      for (const fallback of [true, false]) {
        for (const reverse of [false, true]) {
          const columns = [[header, 3], ['n', 10], ...(fallback ? [['cases_screened', 8]] : [])];
          if (reverse) columns.reverse();
          const rows = load('binary', `study,${columns.map(c => c[0]).join(',')}\nA,${columns.map(c => c[1]).join(',')}`);
          assert.deepEqual(rows, [{ trial: 'A', events: 3, n: 10 }]);
          assert.equal(rows[0].events / rows[0].n, 0.3);
        }
      }
    }
  });
}

test('exact n and events still take priority over compact aliases', () => {
  assert.deepEqual(load('continuous', 'study,nt1,ni1,n,mean,sd,randomized\nA,40,60,25,10,5,100'),
    [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
  assert.deepEqual(load('binary', 'study,ri,r1i,events,n,cases_screened\nA,8,9,3,10,7'),
    [{ trial: 'A', events: 3, n: 10 }]);
});

test('compact aliases do not match inside metadata words', () => {
  assert.deepEqual(load('continuous', 'study,nt1flag,ni1flag,mean,sd,subjects\nA,40,60,10,5,25'),
    [{ trial: 'A', mean: 10, sd: 5, n: 25 }]);
  assert.deepEqual(load('binary', 'study,riflag,r1iflag,n,cases_screened\nA,8,9,10,3'),
    [{ trial: 'A', events: 3, n: 10 }]);
});
