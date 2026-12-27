// mixmeta 1.2.2 bug-bench, fault class A (a fit reported as converged that is not at the maximum).
// shared/rate-glmm.js ran one Newton climb for the between-study SD. The likelihood is even in that SD,
// so SD = 0 is always a stationary point; when the studies disagree it is a saddle, and the climb could
// stop there and report tau2 = 0 as converged. It could also stop at an interior stationary point that
// lies below the tau2 = 0 value. The reference values are metafor 4.x rma.glmm(measure="IRR") run in
// webR, and a profile of the same likelihood over a grid of tau2 values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const RG = require('../../../../shared/rate-glmm.js');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, what + ': ' + a + ' vs ' + b);

test('UM.FS, 2 studies that disagree: tau2 is not reported as 0 (metafor: tau2 0.7652, estimate 0.1977, SE 0.6729)', () => {
  const r = RG.ratio([9, 30], [413, 400], [19, 10], [398, 420], { model: 'UM.FS' });
  assert.equal(r.converged, true);
  near(r.tau2, 0.7652, 2e-3, 'tau2');
  near(r.estimate, 0.1977, 2e-3, 'estimate');
  near(r.se, 0.6729, 2e-3, 'SE');
  assert.ok(r.logLik > -12.16, 'logLik ' + r.logLik + ' (the tau2 = 0 saddle has -16.06385)');
});

test('UM.FS, 3 studies that disagree: tau2 is not reported as 0 (metafor: tau2 1.2232, estimate 0.5152, SE 0.6679)', () => {
  const r = RG.ratio([6, 27, 80], [431, 313, 337], [20, 21, 20], [460, 539, 475], { model: 'UM.FS' });
  assert.equal(r.converged, true);
  near(r.tau2, 1.2232, 2e-3, 'tau2');
  near(r.estimate, 0.5152, 2e-3, 'estimate');
  near(r.se, 0.6679, 2e-3, 'SE');
  assert.ok(r.logLik > -20.56, 'logLik ' + r.logLik + ' (the tau2 = 0 saddle has -33.165)');
});

test('UM.FS: an interior stationary point below the tau2 = 0 value is not reported', () => {
  // profile of the same likelihood: tau2 = 0 gives -13.63838, the interior point (tau2 0.025) gives -13.66157
  const r = RG.ratio([48, 237], [564, 559], [19, 24], [574, 304], { model: 'UM.FS' });
  assert.ok(r.logLik >= -13.63838 - 1e-5, 'logLik ' + r.logLik);
  assert.ok(r.tau2 < 1e-8, 'tau2 ' + r.tau2);
  // tau2 = 0 gives -12.89473; the interior point (tau2 0.157, which metafor also reports) is 0.041 lower
  const s = RG.ratio([113, 3], [1338, 372], [105, 13], [1633, 546], { model: 'UM.FS' });
  assert.ok(s.logLik >= -12.89473 - 1e-5, 'logLik ' + s.logLik);
  assert.ok(s.tau2 < 1e-8, 'tau2 ' + s.tau2);
});

test('CM.EL: same data, interior stationary point below the tau2 = 0 value is not reported', () => {
  const s = RG.ratio([113, 3], [1338, 372], [105, 13], [1633, 546], { model: 'CM.EL' });
  assert.ok(s.logLik >= -6.97272 - 1e-5, 'logLik ' + s.logLik);
});

test('CM.EL on the disagreeing studies still matches metafor (tau2 0.8317)', () => {
  const r = RG.ratio([9, 30], [413, 400], [19, 10], [398, 420], { model: 'CM.EL' });
  near(r.tau2, 0.8317, 1e-3, 'tau2');
});

test('a 6-study data set with tau2 = 0 (not one of the page examples): every number is exactly what it was before', () => {
  const D = [[9, 8, 3, 3, 4, 13], [413, 263, 487, 2000, 1500, 900], [19, 19, 13, 6, 9, 20], [398, 245, 435, 1900, 1400, 950]];
  const f = RG.ratio(...D, { model: 'UM.FS' });
  assert.equal(f.estimate, -0.8004422724802857); assert.equal(f.se, 0.1914510295527298); assert.equal(f.logLik, -25.70986580436395); assert.equal(f.tau2, 5.722734682611033e-26);
  const c = RG.ratio(...D, { model: 'CM.EL' });
  assert.equal(c.estimate, -0.800442272467986); assert.equal(c.se, 0.191451030028675); assert.equal(c.logLik, -11.337119177587946);
  const s = RG.single(D[0], D[1], {});
  assert.equal(s.estimate, -4.861836802306515); assert.equal(s.se, 0.45311731463903326); assert.equal(s.tau2, 1.0343699866938998); assert.equal(s.logLik, -19.659857450547356);
});

// Second review (review-b): the test above is not the page's example. These are the four examples in the page's
// own menu (read from rate-glmm/index.html), with the values origin/main 4a5d07e returns for them; the multi-start
// must leave every one unchanged (the first run is kept unless another start is higher by more than 1e-8).
test('the four examples in the page menu (hart, niel, hart1, sparse) return what main returns', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../../../../rate-glmm/index.html', import.meta.url), 'utf8');
  const EX = Function('return ' + html.match(/var EX = (\{[\s\S]*?\n    \});/)[1])();
  assert.deepEqual(Object.keys(EX), ['hart', 'niel', 'hart1', 'sparse']);
  const MAIN = {
   "hart UM.FS": {
    "estimate": -1.0326953974884283,
    "se": 0.16258660167394184,
    "tau2": 6.597685484211796e-29,
    "logLik": -27.52091969316033,
    "converged": true
   },
   "hart CM.EL": {
    "estimate": -1.0326953974859499,
    "se": 0.16258660177480083,
    "tau2": 1.6648946304476368e-26,
    "logLik": -12.107309157155935,
    "converged": true
   },
   "hart UM.RS": {
    "estimate": -1.029681128888296,
    "se": 0.1625806215282374,
    "tau2": 1.4732724505701729e-24,
    "logLik": -36.06432326143316,
    "converged": true
   },
   "niel UM.FS": {
    "estimate": -0.45870781770650265,
    "se": 0.2248273334969573,
    "tau2": 0.09564726373999867,
    "logLik": -36.935476922554784,
    "converged": true
   },
   "niel CM.EL": {
    "estimate": -0.4762437993084122,
    "se": 0.23770139200227203,
    "tau2": 0.12256260177402561,
    "logLik": -17.706778310035666,
    "converged": true
   },
   "niel UM.RS": {
    "estimate": -0.4677597495654747,
    "se": 0.2263490768910168,
    "tau2": 0.09134651431036012,
    "logLik": -48.68429942849045,
    "converged": true
   },
   "hart1 single": {
    "estimate": -3.8830782093150504,
    "se": 0.23092667091739003,
    "tau2": 0.1812818665956808,
    "logLik": -17.460931970438445
   },
   "sparse UM.FS": {
    "estimate": -0.7125339309841805,
    "se": 0.3397590769780968,
    "tau2": 3.8736122594727053e-28,
    "logLik": -17.542824244061578,
    "converged": true
   },
   "sparse CM.EL": {
    "estimate": -0.7125339309649282,
    "se": 0.33975907835085534,
    "tau2": 1.1441025211394333e-26,
    "logLik": -7.609705081806023,
    "converged": true
   },
   "sparse UM.RS": {
    "estimate": -0.7113902180588572,
    "se": 0.33968310886349756,
    "tau2": 1.8174091145918812e-26,
    "logLik": -18.78832109080217,
    "converged": true
   }
  };
  let checked = 0;
  for (const [name, e] of Object.entries(EX)) {
    const rows = e.text.split('\n').slice(1).map(l => l.split(','));
    const fits = e.kind === 'ratio'
      ? ['UM.FS', 'CM.EL', 'UM.RS'].map(model => [name + ' ' + model, RG.ratio(...[1, 2, 3, 4].map(j => rows.map(r => +r[j])), { model })])
      : [[name + ' single', RG.single(rows.map(r => +r[1]), rows.map(r => +r[2]), {})]];
    for (const [key, f] of fits) {
      const m = MAIN[key];
      assert.ok(m, 'no main value for ' + key);
      near(f.estimate, m.estimate, 1e-10, key + ' estimate'); near(f.se, m.se, 1e-10, key + ' SE');
      near(f.tau2, m.tau2, 1e-10, key + ' tau2'); near(f.logLik, m.logLik, 1e-10, key + ' logLik');
      checked++;
    }
  }
  assert.equal(checked, 10);
});

test('two studies that pull far apart: the common-effect start no longer runs away (metafor UM.FS: estimate -0.0606, tau2 14.98)', () => {
  // The undamped Newton step for the common rate ratio diverged to NaN and the page failed with
  // "Cannot read properties of null (reading '0')".
  const args = [[43, 1], [177, 9644], [112, 6], [20189, 903]];
  const r = RG.ratio(...args, { model: 'UM.FS' });
  near(r.estimate, -0.0606, 5e-5, 'estimate'); near(r.tau2, 14.98, 5e-3, 'tau2');
  // the common ratio solves the conditional score equation
  const th = r.common.estimate, p = [177 / 20189, 9644 / 903].map(q => { const e = q * Math.exp(th); return e / (1 + e); });
  near(43 + 1 - 155 * p[0] - 7 * p[1], 0, 1e-9, 'score');
  const c = RG.ratio(...args, { model: 'CM.EL' });
  assert.ok(Number.isFinite(c.estimate) && c.tau2 > 10, 'CM.EL fits');
});
