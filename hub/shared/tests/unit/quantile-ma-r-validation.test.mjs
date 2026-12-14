// quantile-ma against R (archived reference: quantile-ma-r-validation.R -> .json).
// Per quantile metafor::rma(method = "DL") over the studies reporting it; flatness = Wald test on the
// adjacent differences of the pooled QTEs with the page's diagonal covariance. 31 cases (page example +
// 30 random sets, 2-7 quantiles, 2-10 studies, some missing cells).
//
// Fault found on main b7df9fca (fail-first below): an entry in the quantile list that is not a
// proportion in (0, 1) was dropped without a word, and the data columns were then read against the
// shorter list. "0.1, 0.25, 50, 0.75, 0.9" pooled 4 quantiles: the 0.5 column's numbers were reported
// as the 0.75 QTE, and the true 0.75 and 0.9 columns shifted down one place, so the profile and the
// HTE test were computed on misaligned data. Rows with more or fewer fields than the list needs were
// likewise read or dropped silently. Both are now refused with a message naming the entry or row.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
require('../../../../shared/ma-core.js');
const Q = require('../../../../shared/quantile-ma-v1.js');
const REF = JSON.parse(readFileSync(new URL('./quantile-ma-r-validation.json', import.meta.url), 'utf8'));
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} vs R ${b}`);

test('quantile-ma: per-quantile DL pools and the flatness Wald test match R (31 cases)', () => {
  for (const c of REF.cases) {
    const studies = c.rows.map(r => ({
      est: r.filter((_, i) => i % 2 === 0).map(v => v ?? NaN),
      se: r.filter((_, i) => i % 2 === 1).map(v => v ?? NaN),
    }));
    const r = Q.analyze({ quantiles: c.quantiles, studies });
    c.profile.forEach((p, j) => {
      for (const k of ['est', 'se', 'tau2', 'i2']) close(r.profile[j][k], p[k], `${c.name} q${j} ${k}`);
      assert.equal(r.profile[j].k, p.k);
    });
    close(r.wald.statistic, c.wald.statistic, `${c.name} W`);
    assert.equal(r.wald.df, c.wald.df);
    assert.ok(Math.abs(r.wald.p - c.wald.p) <= 1e-9 * Math.max(c.wald.p, 1e-12), `${c.name} p ${r.wald.p} vs ${c.wald.p}`);
  }
});

const SHARED = ['shared/ma-core.js', 'shared/quantile-ma-v1.js'];
const DATA = 'A, -3.0, 0.8, -5.0, 0.7, -7.5, 0.6, -10.0, 0.7, -12.5, 0.9\nB, -2.5, 0.9, -4.5, 0.8, -7.0, 0.7, -9.5, 0.8, -12.0, 1.0\nC, -3.5, 1.0, -5.5, 0.9, -8.0, 0.8, -10.5, 0.9, -13.0, 1.1';
function page(qs, data) {
  const p = loadPage('quantile-ma/index.html', { shared: SHARED });
  p.el('f-quantiles').value = qs; p.el('f-data').value = data;
  p.fire('btn-run');
  return { out: text(p.el('result').innerHTML), last: p.ctx.__lastQMA };
}

test('quantile-ma: the page example reproduces R', () => {
  const p = loadPage('quantile-ma/index.html', { shared: SHARED });
  p.fire('btn-example');
  const ref = REF.cases.find(c => c.name === 'page-example');
  close(p.ctx.__lastQMA.wald.statistic, ref.wald.statistic, 'W');
  ref.profile.forEach((q, j) => close(p.ctx.__lastQMA.profile[j].est, q.est, 'est ' + j));
});

test('quantile-ma: a quantile entry outside (0, 1) is refused, not dropped and the columns shifted', () => {
  const { out, last } = page('0.1, 0.25, 50, 0.75, 0.9', DATA);
  assert.equal(last, null, 'nothing is pooled');
  assert.match(out, /"50" is not a quantile between 0 and 1/);
});

test('quantile-ma: a row with the wrong number of fields is named, not read against the wrong columns', () => {
  const { out, last } = page('0.25, 0.5, 0.75', DATA);
  assert.equal(last, null, 'nothing is pooled');
  assert.match(out, /Row 1 \("A"\) has 11 fields; 3 quantiles need 7/);
});
