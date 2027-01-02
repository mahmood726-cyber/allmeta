// HTA pooledEvppi.js (EVPPI of the pooled effect by spline regression, and the Strong-Oakley block estimator) against
//  (1) an independent base-R reference written from the description (hta-pooled-evppi-r-validation.R), 16 cases;
//  (2) the real-package script HTA/validation/pooled-evppi-real-packages.R on draws from the page model: voi::evpi, voi::evppi(method = "so")
//      and a base-R natural-spline regression, and voi::evppi(method = "gam") as an INFORMATION-only smoother comparison;
//  (3) a closed-form case; plus checks that need no R.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledEvppi: E, PooledModel: M } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/pooledEvppi.js'], ['PooledEvppi', 'PooledModel']);
const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(fs.readFileSync(path.join(here, 'hta-pooled-evppi-r-validation.json'), 'utf8'));
const pk = JSON.parse(fs.readFileSync(path.join(here, '../../../../HTA/validation/pooled-evppi-real-packages-result.json'), 'utf8'));
const md = JSON.parse(fs.readFileSync(path.join(here, '../../../../HTA/validation/pooled-evppi-model-draws.json'), 'utf8'));
const A = (x) => Array.from([].concat(x));
const close = (got, want, tol, msg) => assert.ok(relDiff(got, want) <= tol || Math.abs(got - want) <= 1e-8, `${msg}: ${got} vs R ${want}`);

test('R reference file has the agreed coverage', () => {
  assert.equal(fx.cases.length, 16); const ns = new Set(fx.cases.map(c => c.theta.length)); [400, 1000, 2000, 5000].forEach(n => assert.ok(ns.has(n), 'n ' + n));
  [3, 4, 5, 6, 8].forEach(d => assert.ok(fx.cases.some(c => c.df === d), 'df ' + d)); assert.ok(fx.cases.some(c => c.expected.refuse), 'a refusal'); assert.ok(fx.cases.some(c => c.name.startsWith('always_treat')), 'decision never changes');
  assert.ok(fx.cases.some(c => c.name.startsWith('independent')), 'no dependence on theta'); assert.ok(fx.cases.some(c => c.name.startsWith('ties')), 'ties in theta');
});

test('every case: EVPI, spline-regression EVPPI, block EVPPI and the fitted values match R; a constant pooled effect is refused', () => {
  fx.cases.forEach((c) => {
    const r = E.evppiFromDraws(A(c.theta), A(c.dC), A(c.dQ), A(c.wtp), { df: c.df, blocks: c.blocks });
    if (c.expected.refuse) { assert.ok(r.errors.length > 0 && !r.evppi, c.name + ' must be refused'); return; }
    assert.equal(r.errors.length, 0, c.name + ' ' + r.errors.join('|'));
    A(c.expected.evpi).forEach((v, i) => close(r.evpi[i], v, 1e-9, c.name + ' evpi' + i)); A(c.expected.evppiReg).forEach((v, i) => close(r.evppi[i], v, 1e-8, c.name + ' evppi' + i)); A(c.expected.evppiSo).forEach((v, i) => close(r.evppiBlocks[i], v, 1e-9, c.name + ' so' + i));
    const k = c.wtp.findIndex(w => w > 0), F = Array.isArray(c.expected.fitted[0]) ? c.expected.fitted[0] : c.expected.fitted; assert.equal(F.length, c.theta.length); F.forEach((v, i) => close(r.fitted[k][i], v, 1e-8, c.name + ' fitted' + i));
    assert.equal(r.n, c.theta.length); assert.equal(r.df, c.df); assert.equal(r.blocks, c.blocks); assert.equal(r.blockRemainder, 0);
  });
});

test('page-model draws: EVPI equals voi::evpi, the block estimator equals voi::evppi(so) to 1e-10, the regression equals a base-R natural-spline lm', () => {
  assert.equal(md.cases.length, pk.cases.length); let cells = 0;
  md.cases.forEach((c, ci) => {
    const r = E.evppiFromDraws(c.theta, c.dC, c.dQ, c.wtp, { df: 5, blocks: 50 }), ref = pk.cases[ci]; assert.equal(ref.name, c.name); assert.equal(r.errors.length, 0, r.errors.join('|'));
    ref.results.forEach((x, i) => { assert.equal(c.wtp[i], x.wtp); cells++; const tol = (v) => 1e-10 * Math.max(1, Math.abs(v));
      assert.ok(Math.abs(r.evpi[i] - x.evpi) <= tol(x.evpi), c.name + ' evpi ' + x.wtp + ': ' + r.evpi[i] + ' vs ' + x.evpi);
      assert.ok(Math.abs(r.evppiBlocks[i] - x.voiSo) <= tol(x.voiSo), c.name + ' so vs voi ' + x.wtp + ': ' + r.evppiBlocks[i] + ' vs ' + x.voiSo);
      assert.ok(Math.abs(r.evppiBlocks[i] - x.evppiSo) <= tol(x.evppiSo), c.name + ' so vs base R ' + x.wtp);
      assert.ok(Math.abs(r.evppi[i] - x.evppiReg) <= 1e-8 * Math.max(1, Math.abs(x.evppiReg)), c.name + ' regression vs base-R ns lm ' + x.wtp + ': ' + r.evppi[i] + ' vs ' + x.evppiReg); });
  });
  assert.ok(cells >= 18, 'cells compared: ' + cells);
});

test('page-model draws against voi::evppi(method = "gam"): the smoothers are different methods, so the tolerance is stated and measured, not assumed', () => {
  // Where the partial value is most of the total (EVPPI >= half of EVPI) the two agree within 5%; where it is a small part of a small number they do not,
  // and that is what the page says. The measured maximum is printed so the PR can quote it.
  let worstBig = 0, worstSmall = 0, nBig = 0, nSmall = 0;
  md.cases.forEach((c, ci) => { const r = E.evppiFromDraws(c.theta, c.dC, c.dQ, c.wtp, { df: 5, blocks: 50 });
    pk.cases[ci].results.forEach((x, i) => { if (!(x.voiGam > 0) || !(x.evpi > 0)) return; const rel = Math.abs(r.evppi[i] - x.voiGam) / x.voiGam, share = x.voiGam / x.evpi; if (share >= 0.5) { worstBig = Math.max(worstBig, rel); nBig++; } else if (share >= 0.01) { worstSmall = Math.max(worstSmall, rel); nSmall++; } }); });
  console.log(`EVPPI regression vs voi gam: EVPPI >= 50% of EVPI: ${nBig} cells, max relative difference ${(worstBig * 100).toFixed(2)}%; EVPPI 1-50% of EVPI: ${nSmall} cells, max ${(worstSmall * 100).toFixed(1)}%`);
  assert.ok(nBig >= 4); assert.ok(worstBig <= 0.05, 'max relative difference to voi gam where EVPPI is most of EVPI: ' + worstBig);
});

test('negative control: a tampered R number is caught by the same comparison', () => {
  const c = fx.cases[2], r = E.evppiFromDraws(A(c.theta), A(c.dC), A(c.dQ), A(c.wtp), { df: c.df, blocks: c.blocks });
  assert.throws(() => close(r.evppi[1], A(c.expected.evppiReg)[1] * 1.001, 1e-8, 'tampered'), /vs R/); assert.throws(() => close(r.evppiBlocks[2], A(c.expected.evppiSo)[2] + 1, 1e-9, 'tampered'), /vs R/);
  const bad = E.evppiFromDraws(A(c.theta).map((v, i) => (i % 2 ? -v : v)), A(c.dC), A(c.dQ), A(c.wtp), { df: c.df, blocks: c.blocks });   // the effect no longer goes with its outcome: a different number
  assert.ok(Math.abs(bad.evppi[1] - A(c.expected.evppiReg)[1]) > 1, 'permuting theta changes the answer');
});

test('closed form: y = a + b * theta + noise, theta ~ N(0,1): EVPPI = b phi(a/b) + a Phi(a/b) - a, and both estimators land within 2%', () => {
  let s = 20270101 >>> 0; const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const z = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()), n = 100000, a = 0.2, b = 1.5, sd = 0.8, theta = [], dQ = [], dC = [];
  for (let i = 0; i < n; i++) { const t = z(); theta.push(t); dQ.push(a + b * t + sd * z()); dC.push(0); }
  const phi = (x) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI), Phi = (x) => 0.5 * (1 + (() => { const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2); return x >= 0 ? y : -y; })());
  const exact = b * phi(a / b) + a * Phi(a / b) - a, r = E.evppiFromDraws(theta, dC, dQ, [1], { df: 5, blocks: 500 });
  assert.ok(Math.abs(r.evppi[0] - exact) / exact < 0.02, 'regression ' + r.evppi[0] + ' vs exact ' + exact); assert.ok(Math.abs(r.evppiBlocks[0] - exact) / exact < 0.02, 'blocks ' + r.evppiBlocks[0] + ' vs exact ' + exact);
  assert.ok(r.evpi[0] > r.evppi[0], 'EVPI exceeds EVPPI when the noise is independent of theta');
});

test('refusals: too few draws, lists of different length, a value that is not a number, bad df / blocks / wtp, ties that leave the knots not distinct, no spread', () => {
  const c = fx.cases[2], t = A(c.theta), q = A(c.dQ), k = A(c.dC), w = [30000];
  const bad = (f, re) => { const r = f(); assert.ok(r.errors.length && re.test(r.errors.join('|')) && !r.evppi, 'expected ' + re + ' got ' + r.errors.join('|')); };
  bad(() => E.evppiFromDraws(t.slice(0, 100), k.slice(0, 100), q.slice(0, 100), w), /between 200 and/); bad(() => E.evppiFromDraws(t, k.slice(1), q, w), /same length/);
  bad(() => E.evppiFromDraws(t.map((v, i) => (i === 7 ? NaN : v)), k, q, w), /not a number/); bad(() => E.evppiFromDraws(t, k.map((v, i) => (i === 3 ? null : v)), q, w), /not a number|same length/);
  bad(() => E.evppiFromDraws(t, k, q, w, { df: 2 }), /degrees of freedom/); bad(() => E.evppiFromDraws(t, k, q, w, { df: 5.5 }), /degrees of freedom/); bad(() => E.evppiFromDraws(t, k, q, [-1]), /willingness/); bad(() => E.evppiFromDraws(t, k, q, []), /willingness/);
  bad(() => E.evppiFromDraws(t, k, q, w, { blocks: 1 }), /blocks/); bad(() => E.evppiFromDraws(t, k, q, w, { blocks: 10000 }), /blocks/);
  bad(() => E.evppiFromDraws(t.map(() => 0.3), k, q, w), /no spread/);
  const tied = t.map((v, i) => (i < 900 ? 0 : v)); bad(() => E.evppiFromDraws(tied, k, q, w), /share the same pooled effect/);
  assert.equal(E.evppiFromDraws(A(c.theta), k, q, w, { df: 5 }).errors.length, 0);
});

test('model draws: with ONLY the pooled effect uncertain the EVPPI is almost the whole EVPI; with a fixed effect it is refused; with other inputs dominating it is a small part', () => {
  const mk = (o) => Object.assign({ effect: { measure: 'HR', logEst: Math.log(0.75), se: 0.2 }, baseline: { pEvent: 0.15, dBg: 0.02, dProg: 0.2 }, costs: { drugInt: 6000, drugComp: 500, well: 800, prog: 4000 }, utilities: { well: 0.85, prog: 0.6 },
    settings: { horizon: 10, counting: 'beginning', discountCosts: 0.035, discountQalys: 0.035 }, uncertainty: {} }, o), wtps = [20000, 30000, 50000];
  const only = E.psa(M, mk({}), 3000, 17, wtps, 'confidence'); assert.equal(only.errors.length, 0, only.errors.join('|'));
  only.share.forEach((s, i) => { if (only.evpi[i] > 1) assert.ok(s > 0.97 && s < 1.02, 'share with only the effect uncertain: ' + s + ' at ' + wtps[i]); });
  assert.ok(E.psa(M, mk({ effect: { measure: 'HR', logEst: Math.log(0.75), se: 0 } }), 500, 17, wtps).errors.some(x => /no spread|standard error/.test(x)), 'a fixed effect is refused');
  const other = E.psa(M, mk({ effect: { measure: 'HR', logEst: Math.log(0.75), se: 0.02 }, uncertainty: { pEvent: 0.04, uWell: 0.05, uProg: 0.08, cProg: 1500, drugInt: 1500 } }), 3000, 17, [50000], 'confidence');
  assert.equal(other.errors.length, 0); assert.ok(other.share[0] < 0.6, 'share with the effect nearly known: ' + other.share[0]);
  assert.ok(E.psa(M, mk({}), 100, 17, wtps).errors.some(x => /between 200 and/.test(x))); assert.ok(E.psa(M, mk({ settings: { horizon: 0 } }), 500, 1, wtps).errors.length);
  const pred = mk({ effect: { measure: 'HR', logEst: Math.log(0.75), se: 0.2, tau2: 0.05 } }); assert.equal(E.psa(M, pred, 500, 17, wtps, 'prediction').errors.length, 0);
});

test('hand-off: a new block is added and no existing field changes; nothing is added for a refused analysis', () => {
  const c = fx.cases[2], r = E.evppiFromDraws(A(c.theta), A(c.dC), A(c.dQ), A(c.wtp), { df: c.df, blocks: c.blocks }), h0 = { nice_reference_case_flags: ['x'], icer_per_qaly: 1234, nmb_at_30k: 5 };
  const h = E.applyToHandoff(JSON.parse(JSON.stringify(h0)), r); assert.equal(h.icer_per_qaly, 1234); assert.equal(h.nmb_at_30k, 5); assert.ok(h.nice_reference_case_flags.includes('x') && h.nice_reference_case_flags.includes('evppi_pooled_effect_estimated'));
  assert.equal(h.evppi_pooled_effect.by_wtp.length, 4); assert.equal(h.evppi_pooled_effect.degrees_of_freedom, 5); close(h.evppi_pooled_effect.by_wtp[1].evppi, r.evppi[1], 1e-12, 'hand-off evppi');
  const none = E.applyToHandoff(JSON.parse(JSON.stringify(h0)), { errors: ['no'] }); assert.deepEqual(none, h0);
});

test('regressions found in review: overflow is refused, an unequal last block cannot give a negative value, a column on a tiny scale does not defeat the spline fit', () => {
  const n = 200, idx = Array.from({ length: n }, (_, i) => i), zero = idx.map(() => 0);
  const o1 = E.evppiFromDraws(idx, zero, idx.map(() => 2), [1e308], { df: 5 }); assert.ok(o1.errors.length && /too large/.test(o1.errors.join()) && !o1.evppi, 'overflow: ' + JSON.stringify(o1.errors));
  const o2 = E.evppiFromDraws(idx, zero, idx.map(() => 1e307), [1], { df: 5 }); assert.equal(o2.errors.length, 0, 'finite 1e307 net benefits with no variation: ' + o2.errors.join('|')); assert.equal(o2.evpi[0], 0); assert.ok(Math.abs(o2.evppi[0]) < 1e295, 'no spurious value: ' + o2.evppi[0]);
  const m = 211, i2 = Array.from({ length: m }, (_, i) => i), q2 = i2.map(i => (i === 210 ? 1000 : 1)), o3 = E.evppiFromDraws(i2, i2.map(() => 0), q2, [1], { df: 5 });
  assert.equal(o3.errors.length, 0, o3.errors.join('|')); assert.ok(o3.blockRemainder > 0); assert.ok(o3.evppiBlocks[0] >= -1e-9 && Math.abs(o3.evppiBlocks[0]) < 1e-9, 'every net benefit is positive, so information has no value: ' + o3.evppiBlocks[0]); assert.ok(Math.abs(o3.evpi[0]) < 1e-9);
  const th = Array.from({ length: 200 }, (_, i) => (i < 199 ? i * 0.001 / 198 : 1)), o4 = E.evppiFromDraws(th, th.map(() => 0), th.map(v => v - 0.0005), [1], { df: 5 });
  assert.equal(o4.errors.length, 0, 'a heavily skewed effect is fitted: ' + o4.errors.join('|')); o4.fitted[0].forEach((f, i) => assert.ok(Math.abs(f - (th[i] - 0.0005)) < 1e-9, 'a linear response is reproduced by the spline'));
  const z = E.evppiFromDraws(idx, zero, zero, [30000], { df: 5 }); assert.equal(z.errors.length, 0); assert.equal(z.evpi[0], 0); assert.equal(z.evppi[0], 0);
});
