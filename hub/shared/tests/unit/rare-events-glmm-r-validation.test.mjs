// rare-events-glmm: the page's four binomial-normal models (UM.FS, CM.AL, CM.EL in shared/rare-events-glmm.js;
// UM.RS in rare-events-glmm/umrs.js) on 50 data sets (page example, 9 published metadat sets, 40 simulated),
// against rare-events-glmm-r-validation.json (assembled from separate stages of rare-events-glmm-r-validation.R; R 4.5.1, metafor 4.8-0,
// lme4 2.0-1). Two references per fit:
//   metafor   rma.glmm(measure = "OR", model = ...) with its defaults: what a user of R sees;
//   optimum   who is right where the two differ: lme4's own deviance function evaluated at the page's
//             parameters, at a default glmer fit and at a tightly converged optimum (UM.FS, UM.RS, CM.AL), and an
//             independent exact conditional likelihood maximised tightly, with its Hessian SE (CM.EL).
// Result recorded here: in all 200 fits the page sits at the optimum of R's objective (deviance within 3e-11,
// log OR within 1e-7 for the lme4 models and 3e-7 for CM.EL); R's default fit stops up to 9e-4 short in deviance,
// 5e-3 in log OR, and for CM.EL does not converge on 19 sets and returns a wrong SE on 2 more.
//   node --test hub/shared/tests/unit/rare-events-glmm-r-validation.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { finiteMaximum } from './finite-maximum.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../../..');
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.AlmMaCore = require(path.join(root, 'shared/ma-core.js'));
const E = require(path.join(root, 'shared/rare-events-glmm.js'));
const U = require(path.join(root, 'rare-events-glmm/umrs.js'));
const REF = JSON.parse(fs.readFileSync(path.join(here, 'rare-events-glmm-r-validation.json'), 'utf8'));
const LME4 = ['UM.FS', 'UM.RS', 'CM.AL'];
const rowsOf = (c) => c.e1.map((e, i) => ({ label: 'S' + (i + 1), events_T: e, n_T: c.n1[i], events_C: c.e0[i], n_C: c.n0[i] }));
const cache = new Map();
// One shape for both engines: log OR, SE, variance sd parameters, the engine's own objective, SE regime.
function pageFit(c, m) {
  const key = c.id + '|' + m;
  if (cache.has(key)) return cache.get(key);
  let out;
  if (m === 'UM.RS') {
    const f = U.fit(rowsOf(c));
    out = { beta: f.beta, se: f.se, sd: [f.params.sigma, f.params.tau], obj: -2 * f.ll, regime: f.se_method, tau2: f.tau2,
            par: [f.params.sigma, f.params.tau, f.params.beta, f.params.intercept] };
  } else {
    const f = E.fitModel(m, rowsOf(c));
    assert.ok(f.ok, c.id + ' ' + m + ': ' + f.error);
    out = { beta: f.theta, se: f.se_theta, sd: [Math.sqrt(f.tau2)], obj: f.deviance, regime: f.se_method, tau2: f.tau2, par: f.params };
  }
  cache.set(key, out);
  return out;
}
const maxOver = (fn) => finiteMaximum(REF.cases.flatMap(c => fn(c).map(([v, tag]) => [v, c.id + ' ' + tag])));

test('reference: 50 data sets, four models each, both references present', () => {
  assert.equal(REF.cases.length, 50);
  assert.equal(REF.cases.filter((c) => c.id.startsWith('dat.')).length, 9);
  assert.match(REF._reference, /metafor 4\.8-0, lme4 2\.0-1/);
  for (const c of REF.cases) for (const m of [...LME4, 'CM.EL']) { assert.ok(c[m].metafor, c.id + m); assert.ok(c[m].optimum, c.id + m); }
});

test('the page fits all 200 models; metafor fits 181 (CM.EL does not converge on 19 sets)', () => {
  let rFail = 0;
  for (const c of REF.cases) for (const m of [...LME4, 'CM.EL']) {
    const f = pageFit(c, m);
    assert.ok(Number.isFinite(f.beta) && f.se > 0, c.id + ' ' + m);
    if (c[m].metafor.error) { rFail++; assert.equal(m, 'CM.EL'); assert.match(c[m].metafor.error, /did not achieve convergence/); }
  }
  assert.equal(rFail, 19);
});

test('lme4 models: the page parameters the reference was evaluated at are what the page still returns', () => {
  const r = maxOver((c) => LME4.map((m) => { const f = pageFit(c, m), p = c[m].optimum.page_par;
    return [Math.max(...p.map((v, i) => Math.abs(v - f.par[i]))), m]; }));
  assert.ok(r.mx <= 1e-7, `${r.mx} at ${r.at}`);
});

test('lme4 models: lme4\'s deviance at the page parameters is the tight optimum (3e-11) and never above a default glmer fit', () => {
  const a = maxOver((c) => LME4.map((m) => [c[m].optimum.dev_page - c[m].optimum.dev_opt, m]));
  assert.ok(a.mx <= 1e-9, `page above optimum by ${a.mx} at ${a.at}`);
  const b = maxOver((c) => LME4.map((m) => [c[m].optimum.dev_page - c[m].optimum.dev_glmer, m]));
  assert.ok(b.mx <= 1e-9, `page above glmer by ${b.mx} at ${b.at}`);
  // and R's default fit is measurably short of it (documented size, so a change in either direction is noticed)
  const g = maxOver((c) => LME4.map((m) => [c[m].optimum.dev_glmer - c[m].optimum.dev_opt, m]));
  assert.ok(g.mx > 5e-4 && g.mx < 2e-3, `${g.mx} at ${g.at}`);
});

test('lme4 models: log OR and sd parameters equal the tight optimum to 2e-7', () => {
  const r = maxOver((c) => LME4.map((m) => { const f = pageFit(c, m), o = c[m].optimum.opt_par, nv = m === 'UM.RS' ? 2 : 1;
    return [Math.max(Math.abs(f.beta - o[nv]), ...f.sd.map((v, i) => Math.abs(v - o[i]))), m]; }));
  assert.ok(r.mx <= 2e-7, `${r.mx} at ${r.at}`);
});

test('lme4 models: the page\'s own objective is lme4\'s objective at the same parameters', () => {
  // UM.FS and CM.AL (adaptive quadrature): deviance-residual form, equal to 2e-8. UM.RS (Laplace): -2 logLik.
  // UM.RS tolerance is lme4's: its PIRLS stops at a relative change of 1e-12 (1e-11 for dat.bcg), not at the mode.
  for (const m of LME4) {
    const r = maxOver((c) => [[Math.abs(pageFit(c, m).obj - c[m].optimum.dev_page), m]]);
    console.log('# objective', m, r.mx.toExponential(2), r.at);
    assert.ok(r.mx <= (m === 'UM.RS' ? 1e-5 : 1e-7), `${r.mx} at ${r.at}`);
  }
});

test('CM.EL: page estimate is the maximum of an independent exact conditional likelihood (log OR 3e-7, tau2 5e-7, SE 3e-7 relative)', () => {
  const b = maxOver((c) => [[Math.abs(pageFit(c, 'CM.EL').beta - c['CM.EL'].optimum.opt_beta), 'beta']]);
  const t = maxOver((c) => [[Math.abs(pageFit(c, 'CM.EL').tau2 - c['CM.EL'].optimum.opt_tau2), 'tau2']]);
  const s = maxOver((c) => [[Math.abs(pageFit(c, 'CM.EL').se / c['CM.EL'].optimum.opt_se - 1), 'se']]);
  const l = maxOver((c) => [[c['CM.EL'].optimum.nll_page - c['CM.EL'].optimum.nll_opt, 'nll']]);
  assert.ok(b.mx <= 1e-6, `${b.mx} at ${b.at}`);
  assert.ok(t.mx <= 2e-6, `${t.mx} at ${t.at}`);
  assert.ok(s.mx <= 2e-6, `${s.mx} at ${s.at}`);
  assert.ok(l.mx <= 1e-9, `${l.mx} at ${l.at}`);
});

test('standard errors, lme4 models: Hessian regime equals the Hessian of lme4\'s deviance at the optimum', () => {
  const tol = { 'UM.FS': 2e-5, 'CM.AL': 2e-5, 'UM.RS': 3e-4 };   // UM.RS: limited by PIRLS noise in the reference Hessian
  let n = 0;
  for (const m of LME4) {
    const r = maxOver((c) => { const f = pageFit(c, m), h = c[m].optimum.se_hess;
      if (f.regime !== 'hessian' || h === null) return []; n++; return [[Math.abs(f.se / h - 1), m]]; });
    assert.ok(r.mx <= tol[m], `${m}: ${r.mx} at ${r.at}`);
  }
  assert.ok(n >= 60, String(n));
});

test('standard errors, lme4 models on the zero-variance boundary: equal to metafor (lme4\'s RX regime) to 1e-5', () => {
  let n = 0;
  const r = maxOver((c) => LME4.map((m) => { const f = pageFit(c, m), R = c[m].metafor;
    const rZero = R.tau2 === 0 || (m === 'UM.RS' && R.sigma2 === 0);
    if (f.regime !== 'RX' || !rZero) return [0, m];
    // metafor must itself be on the boundary and at the same estimate for its SE to be comparable
    if (Math.abs(R.beta - f.beta) > 1e-6) return [0, m];
    n++; return [Math.abs(f.se / R.se - 1), m]; }));
  console.log('# RX SE', n, r.mx.toExponential(2), r.at);
  assert.ok(n >= 40, String(n));
  assert.ok(r.mx <= 1e-5, `${r.mx} at ${r.at}`);   // UM.FS, CM.AL: 3e-9; UM.RS: 6e-6 (metafor's default PIRLS tolerance)
});

test('against metafor\'s default output: agreement to the size of R\'s own stopping error', () => {
  const lim = { 'UM.FS': [1e-3, 1e-2], 'UM.RS': [1e-2, 1e-2], 'CM.AL': [2e-5, 5e-5], 'CM.EL': [5e-4, 1e-3] };
  for (const m of [...LME4, 'CM.EL']) {
    const b = maxOver((c) => c[m].metafor.error ? [] : [[Math.abs(pageFit(c, m).beta - c[m].metafor.beta), m]]);
    const t = maxOver((c) => c[m].metafor.error ? [] : [[Math.abs(pageFit(c, m).tau2 - c[m].metafor.tau2), m]]);
    assert.ok(b.mx <= lim[m][0], `${m} log OR ${b.mx} at ${b.at}`);
    assert.ok(t.mx <= lim[m][1], `${m} tau2 ${t.mx} at ${t.at}`);
  }
  // CM.AL is the model where R's default fit is itself converged: SE agrees too
  const s = maxOver((c) => [[Math.abs(pageFit(c, 'CM.AL').se / c['CM.AL'].metafor.se - 1), 'se']]);
  assert.ok(s.mx <= 5e-5, `${s.mx} at ${s.at}`);
});

test('metafor\'s default SE is far from the Hessian SE on some sets (CM.EL sim06, sim18; UM.RS sim03, sim27); the page\'s is not', () => {
  for (const [id, m] of [['sim06', 'CM.EL'], ['sim18', 'CM.EL'], ['sim03', 'UM.RS'], ['sim27', 'UM.RS']]) {
    const c = REF.cases.find((x) => x.id === id), ref = m === 'CM.EL' ? c[m].optimum.opt_se : c[m].optimum.se_hess, f = pageFit(c, m);
    assert.ok(c[m].metafor.se < 0.05 * ref, `${id} ${m}: metafor SE ${c[m].metafor.se} vs ${ref}`);
    assert.ok(Math.abs(f.se / ref - 1) < 3e-4, `${id} ${m}: page SE ${f.se} vs ${ref}`);
  }
});
