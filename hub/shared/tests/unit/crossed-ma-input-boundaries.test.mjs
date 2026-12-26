import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const K = require('../../../../crossed-ma/page-kit.js');
const G = require('../../../../shared/crossed-ma.js');
const panel = readFileSync(new URL('../../../../crossed-ma/struct-panel.js', import.meta.url), 'utf8');
const reader = panel.slice(panel.indexOf('var SPEC ='), panel.indexOf('  function setStatus('));
// Synthetic adversarial input from review: the two coordinate columns disagree.
const csv = 'region,y,y,yi,vi\na,0,0,0,.05\na,1,2,.2,.05\na,2,1,1,.05\nb,0,0,2,.05\nb,1,2,1.5,.05\nb,2,1,1,.05';

for (const [header, coords] of [
  ['region,y,y,yi,vi', 'y'],
  ['region,y,Y,yi,vi', 'y'],
  ['region,y," Y ",yi,vi', 'y'],
  ['region,longitude,longitude,yi,vi', 'longitude'],
  ['region,region,x,yi,vi', 'x'],
  ['region,moderator,Moderator,yi,vi', 'moderator'],
]) {
  test(`ambiguous headers fail before constructing rows: ${header}`, () => {
    const data = csv.replace('region,y,y,yi,vi', header);
    const values = { data, coords, struct: 'SPEXP', outer: 'region', inner: 'x', fixed: 'intercept',
      method: 'REML', test: 'z', level: '0.95', rhow: '0', distance: 'euclidean' };
    const context = { K, isSP: s => s.startsWith('SP'), $: id => ({ value: values[id.slice(6)] }) };
    const parsed = vm.runInNewContext(reader + '\nK.parseTable($("almst-data").value, Object.assign({}, SPEC, { extraColumns: $("almst-coords").value.split(",") }))', context);
    assert.match(parsed.issues.join('\n'), /duplicate header/i);
    assert.equal(parsed.rows.length, 0, 'no row may silently overwrite a column');
    const input = vm.runInNewContext(reader + '\nreadInputs()', context);
    assert.match(input.issues.join('\n'), /duplicate header/i);
    assert.equal(input.input.yi.length, 0);
  });
}

function matrixInput(scale = 1, largeObserved = false, reverse = false, symmetric = false) {
  const rows = [[0, 'a'], [0.2, 'b'], [1, 'c']];
  if (reverse) rows.reverse();
  return { yi: rows.map(r => r[0]), vi: rows.map(() => 0.1), columns: { group: rows.map(r => r[1]) },
    terms: ['group'], profile: false, R: { group: { labels: ['a', 'b', 'c', 'unused'],
      matrix: [[1, symmetric ? 0.1 : 0.8, 0.1, 0], [0.1, 1, 0.2, 0],
        [0.1, 0.2, largeObserved ? 1e10 : 1, 0], [0, 0, 0, 1e10]]
        .map(row => row.map(v => v * scale)) } } };
}

for (const api of ['fit', 'logLikAt']) {
  test(`${api} also rejects asymmetric unused entries in the supplied matrix`, () => {
    const input = matrixInput(1, false, false, true);
    input.R.group.matrix[0][3] = 0.8;
    input.R.group.matrix[3][0] = 0.1;
    assert.throws(() => G[api](input, [0.3]), /not symmetric/);
  });
  for (const scale of [1e-12, 1, 1e12]) {
    for (const largeObserved of [false, true]) {
      test(`${api} rejects local asymmetry at scale ${scale}, large observed level=${largeObserved}`, () => {
        for (const reverse of [false, true]) {
          const input = matrixInput(scale, largeObserved, reverse);
          assert.throws(() => G[api](input, [0.3 / scale]), /not symmetric.*[ab] and [ab]/);
        }
      });
    }
  }
}

for (const scale of [1e-12, 1, 1e12]) {
  test(`valid symmetric matrices retain row-order and unused-level invariance at scale ${scale}`, () => {
    const input = matrixInput(scale, false, false, true);
    const reverse = matrixInput(scale, false, true, true);
    const trimmed = { ...input, R: { group: { labels: ['a', 'b', 'c'], matrix: input.R.group.matrix.slice(0, 3).map(r => r.slice(0, 3)) } } };
    const baseline = G.logLikAt(trimmed, [0.3 / scale]);
    for (const candidate of [input, reverse]) {
      assert.ok(Math.abs(G.logLikAt(candidate, [0.3 / scale]).logLik - baseline.logLik) < 1e-10);
    }
    assert.ok(Number.isFinite(G.fit(input).logLik));
  });
}
