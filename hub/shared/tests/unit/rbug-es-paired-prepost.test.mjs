// Pins: effect-size-converter pre-post change panel (prepost-escalc.js) and the SMCC of parity-b3.js against the
// repeated-measures classes of a register of faults reported in the R package effectsize (rows C005, C016, C017,
// C023, C024, C032, C062, C063). The page does not show these specific faults on the tested inputs.
// Reference: simulation on the page code (full table in rbug-es-paired-coverage-reference.json), exact algebra.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PP = require('../../../../effect-size-converter/prepost-escalc.js');
function loadB3() {
  const c = { window: {}, document: { readyState: 'loading', addEventListener() {} } };
  vm.createContext(c);
  for (const f of ['../../../../shared/effect-size-accuracy.js', '../../../../effect-size-converter/parity-b3.js'])
    vm.runInContext(readFileSync(new URL(f, import.meta.url), 'utf8'), c);
  return c.window.ParityB3;
}
const B3 = loadB3();
const base = { m1i: 8, m2i: 5, sd1i: 2, sd2i: 3, ni: 10, ri: 0.5 };
const SMDS = ['SMCC', 'SMCR', 'SMCRH', 'SMCRP', 'SMCRPH'];
const refusal = (f) => { try { f(); return null; } catch (e) { if (e && e.name === 'RangeError') return e.message; throw e; } };

// xorshift generator and Box-Muller: deterministic samples
function rng(seed) {
  let s = [seed >>> 0 || 1, 362436069, 521288629, 88675123];
  const u = () => { const t = s[0] ^ (s[0] << 11); s[0] = s[1]; s[1] = s[2]; s[2] = s[3]; s[3] = (s[3] ^ (s[3] >>> 19) ^ t ^ (t >>> 8)) >>> 0; return (s[3] + 0.5) / 4294967296; };
  for (let i = 0; i < 20; i++) u();
  return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}
function sample(rn, n, rho, delta) {
  const x = [], y = [];
  for (let i = 0; i < n; i++) { const a = rn(), b = rn(); x.push(a + delta); y.push(rho * a + Math.sqrt(1 - rho * rho) * b); }
  const mean = v => v.reduce((p, q) => p + q, 0) / n, mx = mean(x), my = mean(y);
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; sxy += (x[i] - mx) * (y[i] - my); }
  return { m1i: mx, m2i: my, sd1i: Math.sqrt(sxx / (n - 1)), sd2i: Math.sqrt(syy / (n - 1)), ni: n, ri: sxy / Math.sqrt(sxx * syy) };
}

test('C017: default (vtype LS, Hedges correction) 95% intervals cover a large true change about as often as stated', () => {
  // Register scenario: n = 12, r = 0.8, true standardised change 1.5 (effectsize 1.0.3: 0.765 for "rm", 0.636 for "av").
  const reps = 2500, rho = 0.8, delta = 1.5, n = 12, rn = rng(20261224);
  const truth = { SMCC: delta / Math.sqrt(2 * (1 - rho)), SMCR: delta, SMCRH: delta, SMCRP: delta, SMCRPH: delta };
  const hit = Object.fromEntries(SMDS.map(m => [m, 0])); let hitB3 = 0;
  for (let i = 0; i < reps; i++) {
    const d = sample(rn, n, rho, delta);
    for (const m of SMDS) { const r = PP.compute(m, d); if (r.lb <= truth[m] && r.ub >= truth[m]) hit[m]++; }
    const b = B3.compute('SMCC', d, true); if (b.lb <= truth.SMCC && b.ub >= truth.SMCC) hitB3++;
  }
  for (const m of SMDS) assert.ok(hit[m] / reps > 0.905 && hit[m] / reps < 0.975, `${m}: coverage ${hit[m] / reps}`);
  assert.equal(hitB3, hit.SMCC);   // the two SMCC panels give the same interval
});

test('C016: the SE of every default interval grows with the size of the change', () => {
  for (const m of SMDS) for (const vt of PP.MEASURES[m].vtypes.filter(v => v !== 'H0')) {
    const a = PP.compute(m, { ...base, m1i: 6 }, { vtype: vt }), b = PP.compute(m, { ...base, m1i: 46 }, { vtype: vt });
    assert.ok(b.sei > 5 * a.sei, `${m} ${vt}: SE ${a.sei} then ${b.sei}`);
  }
});

test('C005: change is time 1 minus time 2; swapping the time points flips the sign and mirrors the limits', () => {
  for (const m of [...SMDS, 'ROMC']) {
    const a = PP.compute(m, base), b = PP.compute(m, { ...base, m1i: base.m2i, m2i: base.m1i, sd1i: base.sd2i, sd2i: base.sd1i });
    if (m === 'SMCR' || m === 'SMCRH') { assert.ok(a.yi > 0 && b.yi < 0); continue; }   // standardiser changes with the swap
    assert.ok(Math.abs(a.yi + b.yi) < 1e-14 && Math.abs(a.lb + b.ub) < 1e-14 && Math.abs(a.vi - b.vi) < 1e-15, m);
  }
  const p = PP.compute('CLESCN', base).yi, q = PP.compute('CLESCN', { ...base, m1i: 5, m2i: 8 }).yi;
  assert.ok(Math.abs(p + q - 1) < 1e-15);
  assert.ok(PP.compute('SMCC', base).yi > 0 && B3.compute('SMCC', base).yi > 0 && B3.compute('MC', base).yi === 3);
});

test('C062: perfectly correlated scores with unequal SDs keep the mean difference (no collapse to 0)', () => {
  // x = 1..5, y = 2x: means 3 and 6, SDs sqrt(2.5) and sqrt(10), r = 1; change SD = sqrt(2.5).
  const v = { m1i: 3, m2i: 6, sd1i: Math.sqrt(2.5), sd2i: Math.sqrt(10), ni: 5, ri: 1 };
  const J = PP._cmi(4, true);
  assert.ok(Math.abs(PP.compute('SMCC', v).yi - J * (-3 / Math.sqrt(2.5))) < 1e-12);
  assert.ok(Math.abs(PP.compute('SMCR', v).yi - J * (-3 / Math.sqrt(2.5))) < 1e-12);
  assert.ok(Math.abs(PP.compute('SMCRP', v, { correct: false }).yi - (-3 / Math.sqrt(6.25))) < 1e-12);
  // equal SDs and r = 1: the change SD is zero and SMCC is refused with the reason, not returned as NaN or 0
  assert.match(refusal(() => PP.compute('SMCC', { ...v, sd2i: v.sd1i })), /zero SD of the change/);
  assert.match(refusal(() => B3.compute('SMCC', { ...v, sd2i: v.sd1i }, true)), /zero change SD/);
});

test('C032: the correction switch is honoured and reported', () => {
  for (const m of SMDS) {
    const on = PP.compute(m, base, { correct: true }), off = PP.compute(m, base, { correct: false });
    assert.ok(on.correct === true && off.correct === false && Math.abs(on.yi) < Math.abs(off.yi), m);
  }
  assert.ok(Math.abs(PP.compute('SMCC', base, { correct: false }).yi - 3 / Math.sqrt(4 + 9 - 6)) < 1e-14);
  assert.match(refusal(() => PP.compute('SMCC', base, { correct: 'false' })), /true or false/);
  assert.ok(B3.compute('SMCC', base, false).yi === 3 / Math.hypot(2 - 3, Math.sqrt(2 * 0.5) * Math.sqrt(2) * Math.sqrt(3)));
});

test('C063: the same SMCC from the two panels of the page has the same estimate and interval', () => {
  for (const n of [3, 4, 10, 50, 1000, 100001, 1000000]) for (const correct of [true, false]) {
    const v = { ...base, ni: n }, a = PP.compute('SMCC', v, { correct }), b = B3.compute('SMCC', v, correct);
    for (const k of ['yi', 'vi', 'lb', 'ub']) assert.ok(Math.abs(a[k] - b[k]) <= 1e-9 * Math.abs(a[k]), `n=${n} ${k}: ${a[k]} vs ${b[k]}`);
  }
});

test('C023, C024: too little data is refused with a reason (no NaN, no g of 0 with a [0, 0] interval)', () => {
  const two = { ...base, ni: 2 };
  for (const m of ['SMCC', 'SMCR', 'SMCRH']) assert.match(refusal(() => PP.compute(m, two)), /more than 1 degree of freedom/);
  assert.match(refusal(() => B3.compute('SMCC', two, true)), /at least 3/);
  assert.match(refusal(() => PP.compute('SMCC', { ...base, ni: 1 })), /At least 2 complete pairs/);
  assert.match(refusal(() => PP.compute('SMCC', { ...base, ni: 2.5 })), /whole number/);
  assert.match(refusal(() => PP.compute('SMCC', { ...base, ri: 1.01 })), /between -1 and 1/);
  assert.match(refusal(() => PP.compute('SMCR', { ...base, sd1i: 0 })), /time-1 SD must be positive/);
  assert.match(refusal(() => PP.compute('SMCC', base, { vtype: 'XX' })), /accepts vtype/);
  const unc = PP.compute('SMCC', two, { correct: false });          // uncorrected d with 2 pairs is defined
  assert.ok(Number.isFinite(unc.yi) && unc.yi !== 0 && unc.ub > unc.lb);
  for (const m of Object.keys(PP.MEASURES)) for (const vt of PP.MEASURES[m].vtypes) for (const n of [2, 3, 4, 5])
    for (const r of [-1, 0, 1]) {
      let res; const msg = refusal(() => { res = PP.compute(m, { ...base, ni: n, ri: r }, { vtype: vt }); });
      if (msg === null) assert.ok([res.yi, res.vi, res.lb, res.ub].every(Number.isFinite) && res.vi > 0, `${m} ${vt} n=${n} r=${r}`);
      else assert.ok(msg.length > 20);
    }
});
