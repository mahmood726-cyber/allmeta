// DTA package audit register (24 Dec 2026), mada row M19: reitsma(method = "fixed") sets the log-likelihood's df to 5
// instead of 2, so AIC and BIC are wrong. shared/dta-bivariate.js copies that df (2p + 3 for every method), and the
// dta-sroc page prints the AIC. mada's figures are pinned (dta-sroc/validate/corpus/reference.json) and stay; the
// parameter count of the model and the AIC / BIC that go with it are given beside them.
// Expected values: an independent log-likelihood written here (fixed effect: independent normals on the logit scale
// plus mada's Jacobian term) and AIC = -2 logLik + 2 * (number of estimated parameters).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadDtaSroc } from './helpers/dta-sroc-app.mjs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const S7 = [[80, 40, 20, 160], [95, 5, 5, 95], [60, 30, 40, 170], [88, 12, 12, 88], [70, 50, 30, 150], [92, 8, 8, 192], [55, 45, 45, 155]].map((a) => ({ tp: a[0], fp: a[1], fn: a[2], tn: a[3] }));
// six studies with (nearly) the same sensitivity 0.9 and specificity 0.89: no between-study variance to estimate
const HOMOG = [[45, 10, 5, 90], [88, 22, 12, 178], [36, 7, 4, 73], [70, 16, 10, 144], [53, 13, 7, 107], [27, 6, 3, 54]].map((a) => ({ tp: a[0], fp: a[1], fn: a[2], tn: a[3] }));

// fixed-effect log-likelihood by hand: inverse-variance means of the two logits, independent normal densities, Jacobian
function fixedLogLik(rows) {
  let ll = 0;
  for (const [a, b] of [['tp', 'fn'], ['fp', 'tn']]) {
    const y = rows.map((r) => Math.log(r[a] / r[b])), v = rows.map((r) => 1 / r[a] + 1 / r[b]);
    const mu = y.reduce((s, yi, i) => s + yi / v[i], 0) / v.reduce((s, vi) => s + 1 / vi, 0);
    y.forEach((yi, i) => { ll += -0.5 * Math.log(2 * Math.PI * v[i]) - 0.5 * (yi - mu) ** 2 / v[i]; });
    rows.forEach((r) => { const p = r[a] / (r[a] + r[b]); ll += Math.log(1 / p + 1 / (1 - p)); });   // d logit(p) / dp
  }
  return ll;
}

test('M19: a fixed-effect fit has 2 parameters; AIC and BIC with that count are given beside mada\'s (which uses 5)', () => {
  const f = B.fit(S7, { method: 'fixed' }), ll = fixedLogLik(S7);
  assert.ok(near(f.logLik, ll, 1e-10), `log-likelihood ${f.logLik} vs ${ll}`);
  // mada's figures (pinned by the mada parity corpus): kept
  assert.equal(f.df, 5); assert.ok(near(f.AIC, -2 * ll + 10, 1e-10) && near(f.BIC, -2 * ll + 5 * Math.log(14), 1e-10));
  // the model's own count: two means, no covariance parameter
  assert.equal(f.dfModel, 2);
  assert.ok(near(f.AICmodel, -2 * ll + 4, 1e-10), `AIC with 2 parameters ${f.AICmodel}`);
  assert.ok(near(f.BICmodel, -2 * ll + 2 * Math.log(14), 1e-10), `BIC with 2 parameters ${f.BICmodel}`);
  assert.ok(near(f.AIC - f.AICmodel, 6, 1e-10));
});

test('M19: random-effects fits and meta-regressions: the two counts agree except for the fixed-effect method', () => {
  for (const method of ['reml', 'ml']) { const f = B.fit(S7, { method }); assert.equal(f.dfModel, 5); assert.equal(f.AICmodel, f.AIC); assert.equal(f.BICmodel, f.BIC); }
  for (const method of ['mm', 'vc']) { const f = B.fit(S7, { method }); assert.equal(f.dfModel, 5); assert.equal(f.AICmodel, null); assert.equal(f.AIC, null); }
  const X = S7.map((_, i) => [1, i % 2]);
  const fr = B.fit(S7, { method: 'fixed', X }), mr = B.fit(S7, { method: 'ml', X });
  assert.equal(fr.df, 7); assert.equal(fr.dfModel, 4); assert.ok(near(fr.AICmodel, -2 * fr.logLik + 8, 1e-12));
  assert.equal(mr.dfModel, 7); assert.equal(mr.AICmodel, mr.AIC);
});

test('M19: with mada\'s count the fixed-effect model can never have the lower AIC; with the model\'s count it does when there is no heterogeneity', () => {
  const fx = B.fit(HOMOG, { method: 'fixed' }), ml = B.fit(HOMOG, { method: 'ml' });
  assert.ok(ml.Psi[0][0] < 1e-8 && ml.Psi[1][1] < 1e-8, 'maximum likelihood finds no between-study variance');
  assert.ok(near(fx.logLik, ml.logLik, 1e-6), 'so the two log-likelihoods are the same');
  assert.ok(Math.abs(fx.AIC - ml.AIC) < 1e-5, 'mada: same AIC for a 2-parameter and a 5-parameter model');
  assert.ok(fx.AICmodel < ml.AICmodel - 5.99, `fixed effect ${fx.AICmodel}, random effects ${ml.AICmodel}`);
});

test('M19 on the dta-sroc page: the AIC card keeps mada\'s figure and a note gives the 2-parameter AIC and BIC', () => {
  const text = S7.map((s, i) => ['S' + (i + 1), s.tp, s.fp, s.fn, s.tn].join(', ')).join('\n'), ll = fixedLogLik(S7);
  const app = loadDtaSroc({ data: text, method: 'fixed' });
  assert.ok(app.stats().includes('AIC ' + (-2 * ll + 10).toFixed(2)), app.stats());                 // as R prints it
  const note = app.notes();
  assert.ok(note.includes('AIC ' + (-2 * ll + 4).toFixed(2)) && note.includes('BIC ' + (-2 * ll + 2 * Math.log(14)).toFixed(2)), note);
  assert.match(note, /2 parameters/); assert.match(note, /mada counts 5/);
  const r = app.results().bivariate;
  assert.equal(r.df, 5); assert.equal(r.df_model, 2); assert.ok(near(r.AIC_model, -2 * ll + 4, 1e-8) && near(r.BIC_model, -2 * ll + 2 * Math.log(14), 1e-8));
  assert.ok(near(r.AIC, -2 * ll + 10, 1e-8));
  // a random-effects fit gets no such note
  assert.doesNotMatch(app.run({ method: 'reml' }).notes(), /mada counts 5/);
});
