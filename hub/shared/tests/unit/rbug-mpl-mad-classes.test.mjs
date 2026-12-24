// Lane mpl (MAd 0.8-4 audit, 24 Dec 2026). Pins: allmeta engines do not show these MAd faults on the tested inputs.
//   MAd r_to_d(-0.3, 100) = +0.6258 and r_from_t(-2.5, 40) = +0.3758: the sign of the effect is lost.
//   MAd d_to_g uses J = 1 - 3 / (4 df - 1) at every df: g = 0 at df = 1 and g = 4 d at df = 0.
//   MAd compute_ds(denom = "control.sd") gives Glass's delta the pooled-SD variance.
//   MAd omni(): the DerSimonian-Laird tau2 is not truncated at 0, so homogeneous data give a random-effects SE below
//     the fixed-effect SE (0.0491 against 0.0652 in the example) or NaN; a missing effect keeps its weight.
//   MAd Kappa(): the raters' category sets are not aligned (kappa -0.167 where Cohen's kappa is 0.778).
// R values: cloud webR (R 4.5.1, metafor 4.8-0) running the CRAN source of MAd 0.8-4; not native pc2 output (evidence csmed-evidence/mpl/webr-out/mpl06_mad.out, mpl06b_mad.out, mpl08_ref.out).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const A = require('../../../../shared/effect-size-accuracy.js');
const C = require('../../../../shared/ma-core.js');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

function converterPanels() {
  const context = { window: {}, document: { readyState: 'loading', addEventListener() {} } };
  vm.createContext(context);
  for (const f of ['shared/effect-size-accuracy.js', 'effect-size-converter/correlation-escalc.js', 'effect-size-converter/es-plus.js'])
    vm.runInContext(read(f), context);
  return context.window;
}

test('effect-size-converter: a negative t gives a negative d and g; an F statistic needs a stated direction', () => {
  const r = A.fromT(-2.5, 20, 20);
  near(r.d, -0.790569415042095, 1e-12, 'd from t');   // MAd t_to_d(-2.5, 20, 20) = -0.790569
  assert.ok(r.g < 0);
  assert.throws(() => A.fromF(6.25, 20, 20), /no direction/);
  near(A.fromF(6.25, 20, 20, -1).d, -0.790569415042095, 1e-12, 'd from F with sign');
});

test('effect-size-converter: correlation from a t statistic keeps the sign of t', () => {
  const W = converterPanels();
  const pos = W.AlmCorrEscalc.compute('UCOR', { ti: 2.5, ni: 40 }, { source: 't' });
  const neg = W.AlmCorrEscalc.compute('UCOR', { ti: -2.5, ni: 40 }, { source: 't' });
  assert.ok(pos.yi > 0 && neg.yi < 0, `${pos.yi}, ${neg.yi}`);
  near(neg.yi, -pos.yi, 1e-14, 'odd in t');
});

test('effect-size-converter: Hedges J is exact at small df and refused below df = 2', () => {
  near(A.hedgesJ(2), 0.5641895835477563, 1e-12, 'J(2)');      // gamma(1) / (sqrt(1) gamma(1/2)); approximation 0.5714
  near(A.hedgesJ(9), 0.9138749, 1e-6, 'J(9)');                 // R: exact 0.9138749, approximation 0.9142857
  assert.throws(() => A.hedgesJ(1), RangeError);
  assert.throws(() => A.hedgesJ(0), RangeError);
});

test('effect-size-converter: Glass delta (SMD1) has its own variance, as metafor::escalc', () => {
  const W = converterPanels();
  // m1 10, n1 5, m2 8, sd2 2.5, n2 6; uncorrected d = 0.8; escalc("SMD1", correct = FALSE) vi = 0.42; MAd gives 0.3958.
  const r = W.AlmEsPlus.compute('SMD1', { m1i: 10, sd1i: 2, n1i: 5, m2i: 8, sd2i: 2.5, n2i: 6 });
  const J = A.hedgesJ(5), d = 0.8;                             // escalc: yi = J(n2 - 1) d, vi = 1/n1 + 1/n2 + yi^2 / (2 n2)
  near(r.yi, J * d, 1e-10, 'SMD1 yi');
  near(r.vi, 1 / 5 + 1 / 6 + (J * d) ** 2 / (2 * 6), 1e-10, 'SMD1 vi');
  assert.ok(Math.abs(r.vi - (11 / 30 + (J * d) ** 2 / (2 * 11))) > 1e-3, 'not the pooled-SD variance');
});

test('ma-core DL: tau2 is truncated at 0 and the random-effects SE is not below the fixed-effect SE', () => {
  const g = [0.30, 0.495, 0.17, 0.313, 0.404, 0.105], v = [0.02, 0.03, 0.025, 0.04, 0.015, 0.05];
  const re = C.pool(g, v, { method: 'DL' }), fe = C.pool(g, v, { method: 'FE' });
  assert.equal(re.tau2, 0);
  near(re.mu, 0.319822695035461, 1e-12, 'mu');                 // metafor DL; MAd omni: 0.332709
  near(re.se, 0.0652328073053442, 1e-12, 'se');                // metafor DL; MAd omni: 0.0491056
  assert.ok(re.se >= fe.se - 1e-15);
  for (const m of ['PM', 'REML', 'ML', 'HE', 'HS', 'SJ']) assert.ok(C.pool(g, v, { method: m }).se >= fe.se - 1e-12, m);
});

test('ma-core: a missing effect does not leave its weight in the pooled estimate', () => {
  const g = [0.30, NaN, 0.1, 0.31, 0.6, 0.0], v = [0.02, 0.03, 0.025, 0.04, 0.015, 0.05];
  const r = C.pool(g, v, { method: 'DL' });                    // MAd omni returns 0.2406 (metafor without the row: 0.2915)
  assert.ok(!Number.isFinite(r.mu), `mu ${r.mu}`);
});

function fnSource(src, name) {
  const i = src.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} not found`);
  let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
  return src.slice(i, j + 1);
}

test('prisma-screen and screen: kappa when one reviewer never used a category', () => {
  const r1 = ['a', 'b', 'b', 'c', 'c', 'c', 'b', 'c'], r2 = ['b', 'b', 'b', 'c', 'c', 'c', 'b', 'c'];
  const want = 7 / 9;                                           // (0.875 - 0.4375) / (1 - 0.4375); MAd Kappa: -0.1667
  const p = vm.createContext({});
  vm.runInContext(fnSource(read('prisma-screen/index.html'), 'cohensKappa'), p);
  near(p.cohensKappa(r1.map((t, i) => ({ tag1: t, tag2: r2[i] }))).kappa, want, 1e-12, 'prisma-screen');
  const s = vm.createContext({ W: { stageData: r => r }, S: { stage: 'ta' } });
  vm.runInContext(fnSource(read('screen/index.html'), 'cohensKappa'), s);
  near(s.cohensKappa(r1.map((t, i) => ({ r1: { d: t }, r2: { d: r2[i] } }))).kappa, want, 1e-12, 'screen');
});
