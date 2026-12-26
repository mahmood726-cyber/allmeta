// cross-design: (1) the informative-prior design-bias fit equals metafor (rma.mv, fixed GLS with a shared bias of variance s^2)
// for 400 datasets x 3 priors; (2) the leave-one-out quantities behind the instability flag equal metafor's.
// Reference: cross-design-prior-r-validation.R -> .json (metafor 4.8-0, R 4.5.1; same datasets as cross-design-r-validation.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/cross-design.js');
const R = JSON.parse(readFileSync(new URL('./cross-design-prior-r-validation.json', import.meta.url), 'utf8'));
const D = JSON.parse(readFileSync(new URL('./cross-design-r-validation.json', import.meta.url), 'utf8'));
const rowsOf = c => c.y.map((y, i) => ({ yi: y, vi: c.v[i], design: c.obs[i] ? 'obs' : 'rct' }));
const dat = id => D.cases.find(c => c.id === id);

test('informative bias prior: mu and SE equal rma.mv(y - m*obs, V, "FE") for 400 datasets x 3 priors (1e-9 of the data scale)', () => {
  let n = 0, max = 0;
  for (const r of R.cases) {
    const c = dat(r.id), S = Math.sqrt(Math.max(...c.v));
    if (r.rct === 0) { const f = E.fit_designBiasPrior(rowsOf(c), { mean: 0, sd: 1 }); assert.equal(f.mu, null); continue; }
    for (const p of r.priors) {
      const f = E.fit_designBiasPrior(rowsOf(c), { mean: p.m, sd: p.s });
      for (const [a, b, lab] of [[f.mu, p.mu, 'mu'], [f.sePost, p.se, 'se']]) {
        const e = Math.abs(a - b) / S; max = Math.max(max, e); n++;
        assert.ok(e <= 1e-9, `case ${r.id} prior (${p.m}, ${p.s}) ${lab}: ${a} vs R ${b}`);
      }
      if (p.sigma2 !== null) assert.ok(Math.abs(f.biasVar - p.sigma2) <= 1e-9 * S * S, `case ${r.id} sigma2`);
    }
  }
  console.log(`# prior fit vs rma.mv: ${n} values, max scaled difference ${max.toExponential(2)}`);
  assert.ok(n > 1800);
});

test('limits of the prior: sd -> large gives the RCT pool, sd = 0 and a known bias treats the observational pool as corrected', () => {
  const rows = [{ yi: -0.4, vi: 0.02, design: 'rct' }, { yi: -0.3, vi: 0.03, design: 'rct' },
    { yi: -0.6, vi: 0.01, design: 'obs' }, { yi: -0.7, vi: 0.012, design: 'obs' }, { yi: -0.65, vi: 0.02, design: 'obs' }];
  const base = E.fit_designBias(rows);
  const wide = E.fit_designBiasPrior(rows, { mean: -0.3, sd: 1e6 });
  assert.ok(Math.abs(wide.mu - base.mu) < 1e-9 && Math.abs(wide.sePost - base.sePost) < 1e-9);
  assert.ok(wide.obs_share < 1e-9);
  const known = E.fit_designBiasPrior(rows, { mean: -0.3, sd: 0 });
  assert.ok(known.obs_share > 0.3 && known.sePost < base.sePost, 'a known bias lets the observational studies add information');
  // the prior mean is subtracted: shifting m by d shifts the observational contribution by -d
  const a = E.fit_designBiasPrior(rows, { mean: -0.2, sd: 0.1 }), b = E.fit_designBiasPrior(rows, { mean: -0.1, sd: 0.1 });
  assert.ok(b.mu < a.mu === (b.mu_obs_corrected < a.mu_obs_corrected));
  assert.equal(E.fitAll(rows, { alpha: 0.5, biasPrior: { mean: -0.3, sd: 0.1 } }).designBiasPrior.method, 'DESIGN_BIAS_PRIOR');
  assert.equal(E.fitAll(rows, { alpha: 0.5 }).designBiasPrior, undefined);
});

test('prior input and sample refusals: bad sd, no RCTs, no observational studies, user sigma2', () => {
  const rows = [{ yi: -0.4, vi: 0.02, design: 'rct' }, { yi: -0.3, vi: 0.03, design: 'rct' }, { yi: -0.6, vi: 0.01, design: 'obs' }];
  assert.match(E.fit_designBiasPrior(rows, { mean: 0, sd: -1 }).warning, /SD/);
  assert.match(E.fit_designBiasPrior(rows, { mean: NaN, sd: 1 }).warning, /mean/);
  assert.match(E.fit_designBiasPrior(rows.filter(r => r.design === 'obs'), { mean: 0, sd: 1 }).warning, /No RCTs/);
  const noObs = E.fit_designBiasPrior(rows.filter(r => r.design === 'rct'), { mean: 0, sd: 1 });
  assert.match(noObs.warning, /No observational/); assert.equal(noObs.obs_share, 0);
  const s0 = E.fit_designBiasPrior(rows, { mean: 0, sd: 0.1, sigma2: 0 }), s1 = E.fit_designBiasPrior(rows, { mean: 0, sd: 0.1, sigma2: 0.5 });
  assert.equal(s0.biasVar, 0); assert.equal(s1.biasVar, 0.5); assert.ok(s1.obs_share < s0.obs_share, 'a larger bias variance gives the observational studies less weight');
  assert.match(E.fit_designBiasPrior(rows, { mean: 0, sd: 0.1, sigma2: -1 }).warning, /variance/);
});

test('stability: leave-one-out sigma2 and delta equal metafor for every dataset with >= 2 observational studies', () => {
  let n = 0, max = 0;
  for (const r of R.cases) {
    if (!r.loo) continue;
    const c = dat(r.id), S = Math.sqrt(Math.max(...c.v)), f = E.fit_designBias(rowsOf(c));
    assert.equal(f.stability.k_obs, r.obs);
    const L = f.stability.loo;
    const eb = Math.abs(L.biasVar[0] - Math.min(...r.loo.sigma2_loo)), eb2 = Math.abs(L.biasVar[1] - Math.max(...r.loo.sigma2_loo));
    const ed = Math.abs(L.deltaObs[0] - Math.min(...r.loo.delta_loo)), ed2 = Math.abs(L.deltaObs[1] - Math.max(...r.loo.delta_loo));
    max = Math.max(max, eb / (S * S), eb2 / (S * S), ed / S, ed2 / S); n++;
    assert.ok(Math.max(eb, eb2) <= 1e-9 * S * S && Math.max(ed, ed2) <= 1e-9 * S, `case ${r.id}`);
    // the flag follows the stated rule, computed here from R's numbers
    const moves = r.loo.delta_loo.some(d => Math.abs(d - r.loo.delta) > r.loo.deltaSE);
    const lo = Math.min(r.loo.sigma2, ...r.loo.sigma2_loo), hi = Math.max(r.loo.sigma2, ...r.loo.sigma2_loo);
    const want = r.obs < E.MIN_OBS || moves || (lo === 0 && hi > 0);
    assert.equal(f.stability.unstable, want, `case ${r.id}: k_obs ${r.obs}, moves ${moves}, sigma2 range ${lo}..${hi}`);
  }
  console.log(`# stability: ${n} datasets, max scaled difference ${max.toExponential(2)}`);
  assert.ok(n > 250);
});

test('stability levels: none / not-estimable / unstable / ok, with the reason in words', () => {
  const rct = [{ yi: -0.4, vi: 0.02, design: 'rct' }, { yi: -0.3, vi: 0.03, design: 'rct' }];
  assert.equal(E.fit_designBias(rct).stability.level, 'none');
  const one = E.fit_designBias(rct.concat([{ yi: -0.6, vi: 0.01, design: 'obs' }])).stability;
  assert.equal(one.level, 'not-estimable'); assert.match(one.reasons[0], /one observational study/);
  const two = E.fit_designBias(rct.concat([{ yi: -0.6, vi: 0.01, design: 'obs' }, { yi: -0.1, vi: 0.01, design: 'obs' }])).stability;
  assert.equal(two.unstable, true); assert.match(two.reasons.join(' '), /only 2 observational studies.*1 degree of freedom/);
  const many = [...Array(8)].map((_, i) => ({ yi: -0.5 + 0.01 * i, vi: 0.01 + 0.001 * i, design: 'obs' }));
  const ok = E.fit_designBias(rct.concat(many)).stability;
  assert.equal(ok.level, 'ok'); assert.equal(ok.reasons.length, 0);
});

import { loadPage, text } from './helpers/page-vm.mjs';
const pageRows = `RCT 1, -0.35, 0.020, rct
RCT 2, -0.20, 0.030, rct
Obs 1, -0.60, 0.010, obs
Obs 2, -0.70, 0.012, obs`;
function page(extra = {}) {
  const p = loadPage('cross-design/index.html', { shared: ['shared/ma-core.js', 'shared/cross-design.js'] });
  p.el('src').value = pageRows;
  for (const [k, v] of Object.entries(extra)) p.el(k).value = v;
  p.fire('btn-run');
  return p;
}
test('page: with two observational studies the instability flag is shown, with its leave-one-out ranges', () => {
  const p = page();
  const d = p.el('bias-detail').innerHTML;
  assert.match(text(d), /Unstable bias estimate \(unstable\).*only 2 observational studies/);
  assert.match(text(d), /Leaving one observational study out gives/);
  assert.doesNotMatch(p.el('qs:#results tbody').innerHTML, /bias prior/);
});
test('page: the prior row appears only when mean and SD are given, equals the engine, and says how much the observational studies carry', () => {
  const p = page({ 'f-bias-mean': '-0.25', 'f-bias-sd': '0.1' });
  const html = text(p.el('qs:#results tbody').innerHTML);
  assert.match(html, /Design-bias RE \+ bias prior \(m = -0\.250, s = 0\.100\)/);
  assert.match(html, /observational studies carry \d+% of the information/);
  const rows = [[-0.35, 0.02, 'rct'], [-0.2, 0.03, 'rct'], [-0.6, 0.01, 'obs'], [-0.7, 0.012, 'obs']].map(([yi, vi, design]) => ({ yi, vi, design }));
  const f = E.fit_designBiasPrior(rows, { mean: -0.25, sd: 0.1 });
  assert.ok(html.includes(f.mu.toFixed(4)), `page shows mu ${f.mu.toFixed(4)}`);
  assert.match(p.el('r-script').textContent, /prior_mu/);
});
test('page: half a prior, or a non-number, is refused by name; the R code has no prior block without a prior', () => {
  assert.match(text(page({ 'f-bias-mean': '-0.25' }).el('qs:#results tbody').innerHTML), /needs both a mean and an SD/);
  assert.match(text(page({ 'f-bias-mean': '-0,25', 'f-bias-sd': '0.1' }).el('qs:#results tbody').innerHTML), /prior mean of the bias is not a number/);
  assert.match(text(page({ 'f-bias-mean': '0', 'f-bias-sd': '-1' }).el('qs:#results tbody').innerHTML), /SD of the bias must be a number of 0 or more/);
  assert.doesNotMatch(page().el('r-script').textContent, /prior_mu/);
});
