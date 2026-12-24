// pubbias-tests selection-model panel (pubbias-tests/selmodel-panel.js): where the reported maximum depends on the
// unit of the effects, the panel says so. Decision applied: the reported numbers are kept (no silent rescaling); the
// panel refits on standardised effects and shows a warning with the other result when the two differ.
//
// Fault class P1 (unit invariance) and P8 (dependence on starting values), found while checking the page against
// fault classes seen in publication-bias R packages (weightr gives a different fit after multiplying the effects by
// 1000; metafor::selmodel starts optim() from one fixed point in the unit of the data).
// The panel optimises from 10 starting points and reports the highest maximum. Five of them are metafor's, in
// absolute units (log(tau^2 + 0.001), max(tau^2, 0.01) * 4, 1e-4); five scale with the data. Where the likelihood has
// two maxima, which one is found can depend on the absolute starts, i.e. on the unit:
//
//   power weight function, 8 studies (below):   as entered        mu -3.1286 (SE 3.428), delta 1.967, logLik gain 0.6272
//                                               effects, SEs x 3  mu  0.0381 (SE 0.114), delta 0,     logLik gain 0
//   beta weight function, 20 studies (below):   as entered        mu  0.3360 (SE 0.157), logLik gain 0.0703
//                                               effects, SEs x 0.5  mu -9.8887 (SE 4.090), logLik gain 0.2237
//   (mu and SE per original unit.) metafor 4.8-0 in webR for the beta data: as entered mu 0.3356, logLik gain 0.0704;
//   x 0.01: "Error during the optimization".
// In a survey of 30 simulated data sets (k = 8 to 20) the reported mean changed with the unit in 5 for the power
// function (x 100) and 1 for the beta function; none for the step, half-normal, negative-exponential or logistic
// functions.
// Requirement: fit() returns what it returned before; unitCheck() refits on effects divided by the median SE and flags
// a difference of more than 1e-3 in the logLik gain or more than 1% of an SE in the mean; the warning names the other
// estimate. Reference: exact invariance (mathematics) for the standardised refit; the pinned values are main's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../pubbias-tests/selmodel-panel.js');

const power8 = { yi: [-0.1197, -0.1824, 0.2831, 0.3254, -0.225, -0.6496, 0.1086, 0.0383], vi: [0.122621, 0.036625, 0.188773, 0.036746, 0.093654, 0.200316, 0.015976, 0.017636] };
const beta20 = { yi: [0.6803, 0.3275, 0.211, 0.5131, 0.2373, 0.5674, 0.4612, 0.497, -0.2401, 0.5123, 0.6789, 0.1981, -0.0988, -0.0611, 0.546, 0.7807, -0.04, 0.1557, 0.041, -0.0225],
  vi: [0.025894, 0.017353, 0.009672, 0.110128, 0.00744, 0.091481, 0.020544, 0.011506, 0.194522, 0.033713, 0.073473, 0.082969, 0.161068, 0.181284, 0.080006, 0.158883, 0.137966, 0.017084, 0.146147, 0.098725] };
const fit = (d, type, c) => S.fit(d.yi.map((y) => y * c), d.vi.map((v) => v * c * c), { type });
const check = (d, type, c) => { const y = d.yi.map((v) => v * c), v = d.vi.map((x) => x * c * c), r = S.fit(y, v, { type }); return { r, u: S.unitCheck(y, v, { type }, r) }; };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, msg + ': ' + a + ' vs ' + b);

test('numbers kept: fit() gives the values main gave for the two data sets, as entered and in the other unit', () => {
  const p1 = fit(power8, 'power', 1), p3 = fit(power8, 'power', 3), b1 = fit(beta20, 'beta', 1), b5 = fit(beta20, 'beta', 0.5);
  near(p1.mu, -3.1286, 5e-4, 'power as entered'); near(p1.se, 3.428, 5e-3, 'power SE'); near(p1.ll - p1.ll0, 0.6272, 5e-4, 'power gain');
  near(p3.mu / 3, 0.0381, 5e-4, 'power x 3'); near(p3.se / 3, 0.114, 5e-4, 'power x 3 SE');
  near(b1.mu, 0.336, 5e-4, 'beta as entered'); near(b1.ll - b1.ll0, 0.0703, 5e-4, 'beta gain');
  near(b5.mu / 0.5, -9.8887, 5e-3, 'beta x 0.5'); near(b5.ll - b5.ll0, 0.2237, 5e-4, 'beta x 0.5 gain');
  assert.equal(p1.unitCheck, undefined, 'fit() itself does not run the second fit');
});

test('power weight function, 8 studies as entered: the standardised refit differs and the warning gives the other estimate', () => {
  const { u } = check(power8, 'power', 1);
  assert.equal(u.differs, true); assert.equal(u.higher, 'shown');
  near(u.mu, 0.0381, 5e-4, 'standardised mean, scaled back'); near(u.se, 0.114, 5e-4, 'standardised SE'); near(u.shownGain, 0.6272, 5e-4, 'gain shown'); near(u.gain, 0, 5e-4, 'standardised gain');
  const w = S.unitWarning(u);
  assert.match(w, /depends on the unit the effects are entered in/); assert.match(w, /adjusted mean 0\.03805/); assert.match(w, /result shown has the higher likelihood/);
});

test('beta weight function, 20 studies with effects x 0.5: warning, with the standardised mean per entered unit', () => {
  const { r, u } = check(beta20, 'beta', 0.5);
  near(r.mu, -9.8887 * 0.5, 5e-3, 'shown'); assert.equal(u.differs, true); assert.equal(u.higher, 'shown');
  near(u.mu, 0.336 * 0.5, 5e-4, 'standardised mean in the entered unit');
  assert.match(S.unitWarning(u), /depends on the unit/);
});

test('the standardised refit itself is the same in every unit', () => {
  const a = check(power8, 'power', 1).u, b = check(power8, 'power', 3).u, c = check(power8, 'power', 0.01).u;
  near(b.mu / 3, a.mu, 1e-6, 'x 3'); near(c.mu / 0.01, a.mu, 1e-6, 'x 0.01'); near(b.gain, a.gain, 1e-6, 'gain x 3'); near(c.gain, a.gain, 1e-6, 'gain x 0.01');
});

test('no warning where the fit does not depend on the unit: step function, half-normal, and the beta data as entered', () => {
  for (const [d, type] of [[beta20, 'stepfun'], [beta20, 'halfnorm'], [beta20, 'beta'], [power8, 'beta']]) {
    const { u } = check(d, type, 1);
    assert.equal(u.differs, false, type); assert.equal(S.unitWarning(u), '', type);
  }
  for (const c of [0.5, 3, 100]) {
    const a = S.fit(beta20.yi, beta20.vi, { type: 'stepfun', steps: [0.025] }), b = S.fit(beta20.yi.map((y) => y * c), beta20.vi.map((v) => v * c * c), { type: 'stepfun', steps: [0.025] });
    assert.ok(Math.abs(a.mu - b.mu / c) < 1e-5 && Math.abs(a.LRT - b.LRT) < 1e-6);
  }
});

test('the page has the warning line, hidden until a warning is written, and the panel clears it', () => {
  const html = readFileSync(new URL('../../../../pubbias-tests/index.html', import.meta.url), 'utf8'), js = readFileSync(new URL('../../../../pubbias-tests/selmodel-panel.js', import.meta.url), 'utf8');
  assert.match(html, /<p id="selp-unit" role="status" hidden><\/p>/);
  assert.match(js, /el\('selp-unit'\)\.textContent = ''; el\('selp-unit'\)\.hidden = true;/);
});
