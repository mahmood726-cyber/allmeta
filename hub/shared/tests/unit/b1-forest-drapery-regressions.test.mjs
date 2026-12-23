import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmHetCI = require('../../../../shared/heterogeneity-ci.js');
require('../../../../forest-plot/pooling-options.js');
const D = require('../../../../forest-plot/drapery.js');
const studies = [-0.3, 0, 0.3].map((est) => ({ est, se: 1 }));
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

// R 4.6.0 / meta 8.5.0, independently reproduced with:
// metagen(c(-.3,0,.3), rep(1,3), method.tau="DL", method.random.ci="HK",
//         adhoc.hakn.ci=adhoc, level.ma=level)$upper.random
// Synthetic numerical regression inputs, not study findings.
const levels = [.9, .95, .99, .999];
const reference = {
  'HK-ci': [0.94965668429796435, 1.1315857340761715, 1.7190332681145004, 5.4731167997545223],
  'HK-IQWiG6': [1.685854460847048, 2.4841377117503298, 1.7190332681145004, 5.4731167997545223],
};
for (const ci of Object.keys(reference)) {
  test(`${ci} recomputes the ad hoc choice at each confidence level`, () => {
    const d = D.build(studies, { method: 'DL', ci, dist: 'reported' });
    const table = D.layout(d, {}).table.find((row) => row.key === 'random');
    levels.forEach((level, i) => {
      const iv = D.interval(d.curves.random, 1 - level);
      near(iv.hi, reference[ci][i]); near(iv.lo, -reference[ci][i]);
      const tab = table.intervals.find((v) => Math.abs(v.level - level) < 1e-12);
      near(tab.hi, iv.hi); near(tab.lo, iv.lo);
    });
  });
}

test('HK-ci p-value curve crosses both the normal and HK branches at their own levels', () => {
  const d = D.build(studies, { method: 'DL', ci: 'HK-ci', dist: 'reported' });
  levels.forEach((level, i) => {
    for (const sign of [-1, 1]) near(D.pval(d.curves.random, sign * reference['HK-ci'][i]), 1 - level);
  });
});

test('non-nested IQWiG6 intervals are drawn as level-specific endpoints, without a fictitious p-value', () => {
  const d = D.build(studies, { method: 'DL', ci: 'HK-IQWiG6', dist: 'reported' });
  const L = D.layout(d, { studies: false });
  assert.equal(L.table.find((row) => row.key === 'random').p_null, null);
  const svg = D.svg(d, L);
  assert.equal((svg.match(/class="fdr-interval-endpoint"/g) || []).length, 2 * L.alphas.length);
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
  assert.ok(L.xlim[1] >= Math.max(...reference['HK-IQWiG6']));
});

test('R export disables unavailable two-study HTS prediction, but retains estimable prediction', () => {
  const st = [{ label: 'A', est: .1, se: .2 }, { label: 'B', est: .3, se: .1 }];
  const opts = { method: 'DL', pi: 'HTS' };
  assert.equal(D.build(st, opts).curves.predict, null);
  assert.match(D.rCode(st, opts), /drapery\(m,[^\n]*prediction = FALSE/);
  assert.doesNotMatch(D.rCode(st.concat({ est: .2, se: .2 }), opts), /drapery\(m,[^\n]*prediction = FALSE/);
});

test('zero-width HK prediction stays finite, including hidden studies and its R export', () => {
  const st = [{ est: 0, se: 1 }, { est: 0, se: 1 }];
  const opts = { method: 'DL', ci: 'classic', pi: 'HK' };
  for (const dist of ['normal', 'reported']) {
    const d = D.build(st, { ...opts, dist });
    const iv = D.interval(d.curves.predict, .05);
    assert.equal(iv.lo, 0); assert.equal(iv.hi, 0);
    assert.equal(D.pval(d.curves.predict, 0), 1);
    assert.equal(D.pval(d.curves.predict, 1), 0);
    for (const type of D.TYPES) {
      const L = D.layout(d, { studies: false, type });
      assert.ok(L.xlim.every(Number.isFinite));
      assert.doesNotMatch(D.svg(d, L), /NaN|Infinity|undefined/);
    }
  }
  // R drapery itself cannot plot a zero-width prediction; the page retains it.
  assert.match(D.rCode(st, opts), /drapery\(m,[^\n]*prediction = FALSE/);
});

test('hidden-study range includes the random interval even when prediction is narrower', () => {
  const d = D.build([-.003, 0, .003].map((est) => ({ est, se: 1 })),
    { method: 'DL', ci: 'HK-se', pi: 'HK', dist: 'reported' });
  const L = D.layout(d, { studies: false });
  for (const curve of [d.curves.common, d.curves.random, d.curves.predict]) {
    const iv = D.interval(curve, .001);
    assert.ok(L.xlim[0] <= iv.lo && L.xlim[1] >= iv.hi, `${curve.key} is cropped`);
  }
});
