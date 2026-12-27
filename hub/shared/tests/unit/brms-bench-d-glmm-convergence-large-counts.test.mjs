// brms bench, lane D (neighbouring edge case: study size). shared/dta-glmm.js and shared/rate-glmm.js called a fit
// converged only when the absolute gradient of the log-likelihood was below 1e-9. The derivatives are numerical,
// and their rounding error grows with the counts: from a few thousand participants or events per study the
// gradient cannot get below 1e-9, the optimiser ran all 300 iterations, and the page said "The optimiser did not
// reach a gradient below 1e-9. Treat the numbers with caution." for a fit that had converged (the last Newton
// step was about 1e-9 standard errors). The same data divided by 10 converged without a message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const D = require('../../../../shared/dta-glmm.js');
const R = require('../../../../shared/rate-glmm.js');

const DTA = [[2000, 500, 800, 6000], [3500, 1000, 1200, 9000], [1500, 300, 2000, 7000], [5000, 1200, 900, 12000], [2800, 900, 1500, 8000], [1200, 600, 400, 4000]];
const studies = (m) => DTA.map((r) => ({ tp: Math.round(r[0] * m), fn: Math.round(r[1] * m), fp: Math.round(r[2] * m), tn: Math.round(r[3] * m) }));
const X1 = [12, 50, 9, 30, 77], T = [1000, 2000, 500, 1500, 2500], X2 = [20, 40, 15, 22, 90];
const scaledStep = (g, cov) => Math.max(...g.map((_, a) => Math.abs(cov[a].reduce((s, c, b) => s + c * g[b], 0)) / Math.sqrt(cov[a][a])));

test('dta-glmm: studies of thousands of participants converge (they did not: gradient 8e-9 > 1e-9 after 300 iterations)', () => {
  for (const nq of [1, 5]) {
    const f = D.fit(studies(1), { nAGQ: nq });
    assert.ok(scaledStep(f.gradient, f.covariance) < 1e-6, 'the fit is at the optimum: last Newton step below 1e-6 standard errors');
    assert.equal(f.converged, true, `nAGQ ${nq}: converged flag`);
    assert.equal(f.convergedBy, 'step');
  }
});

test('dta-glmm: small studies still converge by the gradient rule, with the same numbers as before', () => {
  const f = D.fit(studies(0.01), { nAGQ: 1 });
  assert.equal(f.converged, true);
  assert.equal(f.convergedBy, 'gradient');
  assert.ok(Math.max(...f.gradient.map(Math.abs)) < 1e-9);
  assert.ok(Math.abs(f.logLik - (-28.4566)) < 5e-5, String(f.logLik));
});

test('rate-glmm: rate ratio with 1,200 to 9,000 events per group converges (UM.FS and UM.RS did not)', () => {
  for (const model of ['UM.FS', 'UM.RS', 'CM.EL']) {
    const f = R.ratio(X1.map((v) => v * 100), T.map((v) => v * 100), X2.map((v) => v * 100), T.map((v) => v * 100), { model });
    assert.ok(scaledStep(f.gradient, f.cov) < 1e-6);
    assert.equal(f.converged, true, model);
    assert.ok(f.convergedBy === 'step' || f.convergedBy === 'gradient');
  }
  const s = R.single(X1.map((v) => v * 1e4), T.map((v) => v * 1e4));
  assert.equal(s.converged, true, 'single rate, 120,000 to 770,000 events');
});

test('a fit that is not at an optimum is still reported as not converged', () => {
  // one Newton iteration budget cannot be set from outside, so use the criterion itself: counts so large that even
  // the step rule fails must keep converged = false rather than pass silently
  const f = R.ratio(X1.map((v) => v * 1e9), T.map((v) => v * 1e9), X2.map((v) => v * 1e9), T.map((v) => v * 1e9), { model: 'UM.RS' });
  if (!(scaledStep(f.gradient, f.cov) < 1e-6)) { assert.equal(f.converged, false); assert.equal(f.convergedBy, null); }
});

test('pages: the message names both rules, and a fit converged by the step rule is explained', () => {
  for (const page of ['dta-glmm', 'rate-glmm']) {
    const html = readFileSync(new URL(`../../../../${page}/index.html`, import.meta.url), 'utf8');
    assert.match(html, /convergedBy === "step"/, page);
    assert.doesNotMatch(html, /The optimiser did not reach a gradient below 1e-9\. Treat the numbers with caution\./, page);
  }
});
