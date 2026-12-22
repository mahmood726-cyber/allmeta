// everything-model vs R: shared/everything-model.js against everything-model-r-validation.json, written by
// everything-model-r-validation.R (metafor 4.8-0, R 4.5.1): 240 generated datasets (1-20 studies, 1-4 time
// periods, 1-3 outcomes, balanced and with up to 70% of cells missing, effect scales 1e-4 to 1e4, true tau 0 to 1).
// The model is rma.mv(yi, vi, mods = X, intercept = FALSE, random = ~ 1 | study, method = "ML").
// Each case carries two references:
//   exact  the ML optimum from the exact score (uniroot to 1e-15, |score * tau2| <= 4e-15), closed-form GLS
//          estimates, SEs, log-likelihood and BLUPs;
//   rma    what rma.mv returned with its default optimiser.
// Findings:
//   * rma.mv never has a higher log-likelihood than "exact", and agrees with it to its own tolerance
//     (tau2 8e-6, estimates and SEs 1.1e-6 of the data scale) in 236 of 240 cases. In the other 4 (effects in
//     units of 1e-4, so tau2 is about 1e-10) rma.mv stops at tau2 = 0 with a log-likelihood 0.5 to 25 lower:
//     there the page is right and the package default is not.
//   * The page found the optimum by golden section on the log-likelihood, which cannot place it better than
//     about 1e-7 (tau2 was up to 5e-7, estimates 3e-8 of the data scale from the exact optimum). It now polishes
//     with the exact score, and agrees to 1e-13.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/everything-model.js');
const J = JSON.parse(readFileSync(new URL('./everything-model-r-validation.json', import.meta.url), 'utf8'));
const TOL = 1e-10;   // relative to the data scale s = sqrt(max v) (s^2 for tau2); absolute for the log-likelihood x 1e3

const rowsOf = c => c.y.map((y, i) => ({ study: c.study[i], time: c.time[i], outcome: c.outcome[i], yi: y, vi: c.v[i] }));
const scaleOf = c => Math.sqrt(Math.max(...c.v));

test('fixture: 240 cases, every one fitted by rma.mv', () => {
  assert.equal(J.cases.length, 240); assert.match(J.metafor, /^4\.8/);
  assert.ok(J.cases.every(c => c.rma));
  assert.ok(J.cases.filter(c => c.exact.tau2 === 0).length > 50, 'boundary cases present');
  assert.ok(J.cases.filter(c => c.studies.length === 1).length >= 1, 'a single-study case is present');
});

test('the exact reference is the ML optimum: rma.mv never exceeds its log-likelihood', () => {
  let stuck = 0, maxT = 0, maxB = 0;
  for (const c of J.cases) {
    assert.ok(c.rma.ll <= c.exact.ll + 1e-8, `case ${c.id}: rma.mv logLik ${c.rma.ll} above exact ${c.exact.ll}`);
    const s = scaleOf(c);
    if (c.exact.ll - c.rma.ll > 0.01) { stuck++; assert.ok(c.rma.tau2 / s / s < 1e-6 && c.exact.tau2 / s / s > 1e-3, `case ${c.id}`); continue; }
    maxT = Math.max(maxT, Math.abs(c.rma.tau2 - c.exact.tau2) / s / s);
    c.rma.beta.forEach((b, i) => { maxB = Math.max(maxB, Math.abs(b - c.exact.beta[i]) / s, Math.abs(c.rma.se[i] - c.exact.se[i]) / s); });
  }
  assert.equal(stuck, 4, 'cases where rma.mv stops at tau2 = 0 below the optimum');
  assert.ok(maxT < 2e-5 && maxB < 5e-6, `rma.mv vs exact: tau2 ${maxT}, estimates/SEs ${maxB}`);
});

test('page equals the exact ML optimum: tau2, estimates, SEs, log-likelihood, study effects', () => {
  let n = 0, max = 0;
  const cmp = (c, label, got, want, scale) => {
    assert.ok(Number.isFinite(got), `case ${c.id} ${label}: page gives ${got}`);
    const e = Math.abs(got - want) / scale; if (e > max) max = e; n++;
    assert.ok(e <= TOL, `case ${c.id} ${label}: page ${got} vs exact ${want} (scaled difference ${e})`);
  };
  for (const c of J.cases) {
    const f = E.fit(rowsOf(c), {}), s = scaleOf(c), x = c.exact;
    assert.equal(f.ok, true, `case ${c.id}: ${f.error}`);
    assert.deepEqual([...f.outcomes], c.outcomes); assert.deepEqual([...f.times], c.times); assert.equal(f.ref_time, c.times[0]);
    cmp(c, 'tau2', f.tau2_delta, x.tau2, s * s);
    cmp(c, 'logLik', f.log_likelihood, x.ll, 1e3);
    c.outcomes.forEach((o, i) => { cmp(c, 'mu ' + o, f.mu[o].estimate, x.beta[i], s); cmp(c, 'se mu ' + o, f.mu[o].se, x.se[i], s); });
    c.times.slice(1).forEach((t, i) => { const j = c.outcomes.length + i; cmp(c, 'gamma ' + t, f.gamma[t].estimate, x.beta[j], s); cmp(c, 'se gamma ' + t, f.gamma[t].se, x.se[j], s); });
    c.studies.forEach((st, i) => cmp(c, 'delta ' + st, f.delta[st].estimate, x.blup[i], s));
    assert.ok(f.log_likelihood >= c.rma.ll - 1e-8, `case ${c.id}: page logLik below rma.mv`);
  }
  console.log(`# page vs exact ML optimum: ${n} values, max scaled difference ${max.toExponential(2)}`);
});

test('RoB shift: fitting with a bias map equals fitting the shifted effects', () => {
  const c = J.cases.find(q => q.studies.length >= 6 && q.exact.tau2 > 0), s = scaleOf(c);
  const labels = ['low', 'some-concerns', 'high', 'critical'], map = { low: 0, 'some-concerns': 0.1 * s, high: 0.2 * s, critical: 0.3 * s };
  const rows = rowsOf(c).map((r, i) => ({ ...r, rob: labels[i % 4] }));
  const a = E.fit(rows, { biasMap: map, biasScale: 0.5 });
  const b = E.fit(rows.map(r => ({ ...r, yi: r.yi - 0.5 * map[r.rob], rob: null })), {});
  assert.ok(Math.abs(a.tau2_delta - b.tau2_delta) <= 1e-9 * s * s);
  for (const o of c.outcomes) assert.ok(Math.abs(a.mu[o].estimate - b.mu[o].estimate) <= 1e-9 * s);
});
