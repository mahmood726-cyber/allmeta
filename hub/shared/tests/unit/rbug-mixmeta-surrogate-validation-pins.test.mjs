// Pinning tests: surrogate-validation/ (shared/surrogate-bivariate.js, surrogate-daniels-hughes.js, surrogate-v1.js)
// against fault classes found in mixmeta 1.2.2 (register rows in brackets). On the inputs below the page engines do
// not show these specific faults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { logLik } from './helpers/rbug-mixmeta-mo-loglik.mjs';

const require = createRequire(import.meta.url);
const SB = require('../../../../shared/surrogate-bivariate.js');
const DH = require('../../../../shared/surrogate-daniels-hughes.js');
const SV = require('../../../../shared/surrogate-v1.js');
const FX = JSON.parse(readFileSync(new URL('./rbug-mixmeta-mo-pins.json', import.meta.url), 'utf8'));
const toPairs = studies => studies.map(s => ({ label: s.label, s: s.y[0], f: s.y[1], seS: Math.sqrt(s.S[0][0]), seF: Math.sqrt(s.S[1][1]), rho: s.S[0][1] / Math.sqrt(s.S[0][0] * s.S[1][1]) }));
const complete2 = FX.sets.filter(s => s.outcomes.length === 2 && s.studies.every(st => st.y.every(v => v !== null)));
const berkey = FX.sets.find(s => s.name === 'berkey98');

// ---- class A [row 1]: the bivariate fit is the optimum, on the boundary too (rho = +/-1, a variance of 0, 3 trials)
for (const s of complete2) for (const method of ['reml', 'ml']) {
  test(`A: bivariate ${method.toUpperCase()} on ${s.name}: the reported log-likelihood is the optimum of an independent multistart search`, () => {
    const f = SB.fit({ pairs: toPairs(s.studies), method, ci: false });
    assert.equal(f.ok, true, f.error);
    const reml = method === 'reml', ref = reml ? s.reference.logLikREML_noXX : s.reference.logLikML;
    const at = logLik(s.studies, [[f.psi.ss, f.psi.sf], [f.psi.sf, f.psi.ff]], reml);
    assert.ok(at.logLik > ref - 5e-7, `log-likelihood at the reported Psi ${at.logLik} is below the reference optimum ${ref}`);
    assert.ok(at.logLik < ref + 5e-7);
    assert.ok(Math.abs(f.logLik - at.logLik) < 1e-8, 'the log-likelihood shown is the one at the reported estimate');
    assert.ok(Math.abs(f.mu.s - at.mu[0]) < 1e-9 && Math.abs(f.mu.f - at.mu[1]) < 1e-9);
  });
}
test('A: Berkey 1998 (PD as surrogate, AL as final): REML as mvmeta / mixmeta, and the profile interval for the correlation sits on the cut-off', () => {
  const f = SB.fit({ pairs: toPairs(berkey.studies) });
  assert.ok(Math.abs(f.mu.s - 0.3534282) < 1e-6 && Math.abs(f.mu.f + 0.3392152) < 1e-6);
  assert.ok(Math.abs(f.psi.ss - 0.0117330) < 1e-6 && Math.abs(f.psi.sf - 0.0119160) < 1e-6 && Math.abs(f.psi.ff - 0.0326513) < 1e-6);
  assert.ok(Math.abs(f.logLik - 2.08233) < 1e-5);          // mvmeta's constant; mixmeta 1.2.2 and metafor print 3.69177 = this + log(5)
  assert.ok(Math.abs(f.rho - 0.6087987) < 1e-6);
  assert.ok(Math.abs(f.ci.rho[0] + 0.59962) < 1e-4); assert.equal(f.ci.rho[1], 1);
  // brute force: at rho = lower bound the best log-likelihood over the two between-trial variances is 3.8415 / 2 below the maximum;
  // at rho = +1 it is less than that below (so the interval reaches the boundary)
  const prof = rho => { let best = -Infinity, lo = [0, 0], hi = [1.2, 1.2];
    for (let lev = 0; lev < 12; lev++) { let bx = null; const n = 30;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const a = lo[0] + (hi[0] - lo[0]) * i / n, b = lo[1] + (hi[1] - lo[1]) * j / n;
        const l = logLik(berkey.studies, [[a * a, rho * a * b], [rho * a * b, b * b]], true).logLik; if (l > best) { best = l; bx = [a, b]; } }
      if (bx) { const w = [(hi[0] - lo[0]) / n * 2, (hi[1] - lo[1]) / n * 2]; lo = [Math.max(0, bx[0] - w[0]), Math.max(0, bx[1] - w[1])]; hi = [bx[0] + w[0], bx[1] + w[1]]; } }
    return best; };
  assert.ok(Math.abs(2 * (f.logLik - prof(f.ci.rho[0])) - 3.841459) < 1e-4);
  const devAtOne = 2 * (f.logLik - prof(1));
  assert.ok(devAtOne > 1.5 && devAtOne < 1.65, `deviance at rho = 1: ${devAtOne}`);   // 1.571
});

// ---- classes H, I [rows 14, 26, 42, 47]: degenerate or impossible input is refused with a reason
test('H/I: fewer than 3 trials, a within-trial correlation of 1 or 1.2, and a zero SE are refused by all three engines that take them', () => {
  const p = toPairs(berkey.studies);
  assert.match(SB.fit({ pairs: p.slice(0, 2) }).error, /needs at least 3 trials/);
  assert.match(DH.fit({ pairs: p.slice(0, 2) }).error, /needs at least 3 trials/);
  assert.match(SV.analyze({ pairs: p.slice(0, 2) }).error, /needs ≥3 trials/);
  for (const rho of [1, -1, 1.2]) {
    const q = p.map((x, i) => (i ? x : { ...x, rho }));
    assert.match(SB.fit({ pairs: q }).error, /Pihlstrom: the within-trial correlation must lie strictly between -1 and 1/);
    assert.match(DH.fit({ pairs: q }).error, /within-trial correlation strictly between -1 and 1/);
  }
  assert.match(SB.fit({ pairs: p.map((x, i) => (i ? x : { ...x, seS: 0 })) }).error, /both standard errors must be above 0/);
  assert.match(SV.analyze({ pairs: p.map((x, i) => (i ? x : { ...x, seF: -1 })) }).error, /seF must be positive/);
});
test('H: with 3 trials the bivariate fit says the interval covers the whole range instead of reporting a point as if determined', () => {
  const f = SB.fit({ pairs: toPairs(berkey.studies).slice(0, 3) });
  assert.equal(f.ok, true); assert.deepEqual(f.ci.rho, [-1, 1]); assert.deepEqual(f.ci.r2, [0, 1]);
});

// ---- Daniels-Hughes posterior against a brute-force 3-D midpoint integration over (alpha, beta, tau)
// (1500 x 1200 x 600 cells, gamma_i integrated out exactly; priors N(0, 2^2), N(0, 2^2), tau ~ U(0, 2)):
// beta mean 0.4993755, sd 0.975936; tau mean 0.2888280; alpha mean -0.5171805.
test('Daniels-Hughes on Berkey 1998: posterior means agree with brute-force integration', () => {
  const r = DH.fit({ pairs: toPairs(berkey.studies), alphaSD: 2, betaSD: 2, tauPrior: { type: 'uniform', max: 2 } });
  assert.equal(r.ok, true, r.error);
  assert.ok(Math.abs(r.beta.mean - 0.4993755) < 1e-6, `beta mean ${r.beta.mean}`);
  assert.ok(Math.abs(r.beta.sd - 0.975936) < 5e-5, `beta sd ${r.beta.sd}`);   // the brute-force grid stops at |beta| = 8
  assert.ok(Math.abs(r.tau.mean - 0.2888280) < 1e-6, `tau mean ${r.tau.mean}`);
  assert.ok(Math.abs(r.alpha.mean + 0.5171805) < 1e-6, `alpha mean ${r.alpha.mean}`);
});
