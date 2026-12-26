// Truthcert1, Advanced tab, "Small-Sample Methods" (Compute All): the profile-likelihood interval of tau2 and the I2
// beside it (break test of #926, 17 Dec 2026).
// Seven 2x2 studies (events/n: 12/60 v 25/58, 30/150 v 28/149, 8/45 v 3/47, 55/400 v 90/395, 17/80 v 9/82,
// 40/210 v 71/205, 5/33 v 14/35), log odds ratios, REML. The panel showed
//   tau2 0.4999, 95% profile likelihood CI [0.0269, 2.0805], I2 12.4%
// where the page's own Results tab has I2 82.4%, and R 4.5.1 / metafor 4.8-0 gives
//   confint(rma(yi, vi, method = "REML"), type = "PL")  ->  tau2 0.499930 [0.058155, 2.870226], I2 82.389 [35.242, 96.411]
// Two faults: the interval cut the ML log-likelihood at its value at the REML estimate (the likelihood has to be the
// one the estimate maximises), and "I2" was (Q* - df) / Q* with Q* computed with random-effects weights, which is
// near 0 whatever the heterogeneity. Now: the restricted likelihood for a REML fit, the likelihood for an ML fit
// (R: [0.029094, 2.027090] around 0.370722), and for any other estimator the REML estimate and its interval, named
// as such; I2 = 100 tau2 / (tau2 + s2) as on the Results tab, with the interval limits transformed the same way.
// The upper search also stopped near 1000 (effects in large units).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.TC1_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Truthcert1');
const SRC = fs.readFileSync(path.join(ROOT, 'app.min.js'), 'utf8');
// the 4-argument definition (a 1-argument function of the same name, used by the verdict, is defined earlier in the file)
function lastFn(s, head) {
  const i = s.lastIndexOf(head);
  assert.ok(i >= 0, head + ' not found');
  for (let d = 0, j = s.indexOf('{', s.indexOf(')', i)); j < s.length; j++) {
    if (s[j] === '{') d++;
    else if (s[j] === '}' && --d === 0) return s.slice(i, j + 1);
  }
  throw new Error('unbalanced');
}
// R: rma(...)$tau2 with control = list(threshold = 1e-12, tol = 1e-13, maxiter = 10000, stepadj = 0.5)
const R = {
  binhet: {
    yi: [-1.10866262452161, 0.0772916743016465, 1.15410097428576, -0.615709125521742, 0.783313481476855, -0.811759060026729, -1.31730148963294],
    vi: [0.174469696969697, 0.0856454151908697, 0.508087633087633, 0.0354701685421571, 0.199506286532878, 0.0524295465505942, 0.354761904761905],
    REML: [0.4999295367, 0.0581551017, 2.870226394, 82.38912422, 35.24204396, 96.41054711],
    ML: [0.3707223249, 0.02909368143, 2.02709026, 77.62461236, 21.39951929, 94.99233421],
  },
  gen7: {
    yi: [0.31, -0.12, 0.85, 0.10, 0.44, -0.35, 0.62], vi: [0.04, 0.09, 0.02, 0.11, 0.015, 0.06, 0.2],
    REML: [0.1331880349, 0.0240206718, 0.6967624525, 75.59232425, 35.83828271, 94.18674988],
    ML: [0.1072672188, 0.01793185244, 0.5154663701, 71.3821717, 29.42718213, 92.29959779],
  },
  tau0: {
    yi: [0.20, 0.25, 0.18, 0.22], vi: [0.04, 0.09, 0.02, 0.11],
    REML: [0, 0, 0.1460377526, 0, 0, 74.56172955],
    ML: [0, 0, 0.07939135953, 0, 0, 61.441217],
  },
};
function engine(remlTau2) {
  const c = vm.createContext({ Math, qchisq: (p, df) => { assert.equal(df, 1); assert.ok(Math.abs(p - 0.95) < 1e-12); return 3.841458820694124; },
    estimateTau2_REML: () => ({ tau2: remlTau2 }) });
  vm.runInContext(lastFn(SRC, 'function profileLikelihoodTau2CI(e,t,n,a=.05'), c);
  return c.profileLikelihoodTau2CI;
}
const near = (got, want, what) => assert.ok(Math.abs(got - want) <= 2e-6 * Math.max(1, Math.abs(want)), `${what}: page ${got}, R ${want}`);

for (const [name, d] of Object.entries(R)) for (const m of ['REML', 'ML']) {
  test(`${name}, ${m}: profile-likelihood interval of tau2 and I2 equal metafor confint(type = "PL")`, () => {
    const [tau2, lo, hi, i2, i2lo, i2hi] = d[m];
    const r = engine(d.REML[0])(d.yi, d.vi, tau2, 0.05, m);
    assert.equal(r.method, m);
    near(r.ci_profile.lower, lo, 'tau2 lower'); near(r.ci_profile.upper, hi, 'tau2 upper');
    near(r.I2, i2, 'I2'); near(r.I2_ci.lower, i2lo, 'I2 lower'); near(r.I2_ci.upper, i2hi, 'I2 upper');
  });
}

test('an estimator with no likelihood of its own (DL): the REML estimate and its interval, named REML', () => {
  const d = R.binhet, r = engine(d.REML[0])(d.yi, d.vi, 0.315975, 0.05, 'DL');
  assert.equal(r.method, 'REML');
  near(r.tau2_hat, d.REML[0], 'tau2'); near(r.ci_profile.lower, d.REML[1], 'lower'); near(r.ci_profile.upper, d.REML[2], 'upper');
});

test('effects in large units: the interval scales with the square of the unit (no cap near 1000)', () => {
  const d = R.gen7, f = 1000, r = engine(d.REML[0] * f * f)(d.yi.map(y => y * f), d.vi.map(v => v * f * f), d.REML[0] * f * f, 0.05, 'REML');
  near(r.ci_profile.lower / (f * f), d.REML[1], 'lower'); near(r.ci_profile.upper / (f * f), d.REML[2], 'upper');
  near(r.I2, d.REML[3], 'I2');
});

test('the panel prints the I2 of the model with its interval, and names the likelihood', () => {
  const i = SRC.indexOf('function runSmallSampleCI('), body = SRC.slice(i, SRC.indexOf('\nfunction ', i + 10));
  assert.match(body, /profileLikelihoodTau2CI\(t,n,a,\.05,/);
  assert.match(body, /r\.I2_ci\.lower/);
  assert.match(body, /r\.method/);
});
