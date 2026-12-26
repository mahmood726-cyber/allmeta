// Related-package fault register, lane "lik": E-values and the confounded-meta proportion (EValue rows 204-209).
// Expected values are derived here from the published formulas (Mathur & VanderWeele 2020; VanderWeele & Ding
// 2017; Ding & VanderWeele 2016), never copied from the page.
//   204 confounded_meta: SE of the proportion computed as if bias were away from the null when muB.toward.null = TRUE
//   205 the same error when the tail is against the sign of the estimate
//   206 evalue() on a plain number: intended message unreachable;  207 risk difference has no E-value method
//   208 confounded_meta(yr = 0) crashes;  209 evalues.RR(NA) crashes
// Rows 204 and 205: the page reproduces EValue 4.1.4 on purpose (its fixtures are EValue output) and prints a
// warning whenever the SE it shows is not the delta-method SE of the proportion it shows. This file pins the
// correct point value in all eight regimes, the correct SE in the four sound regimes, and the warning in the
// four regimes where the EValue SE is kept. It also records which pinned EValue references sit in that regime.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const B6 = require('../../../../evalue/parity-b6.js');
const B5 = require('../../../../evalue/parity-b5.js');
const EV = require('../../../../shared/evalue.js');
const oracle = JSON.parse(readFileSync(new URL('../../../../evalue/tests/fixtures/b6-oracle.json', import.meta.url), 'utf8'));

// standard normal upper tail by a continued fraction / series for erfc (independent of the page's approximation)
function erfc(x) {
  if (x < 0) return 2 - erfc(-x);
  if (x < 2.5) { let s = x, term = x; for (let n = 1; n < 200; n++) { term *= 2 * x * x / (2 * n + 1); s += term; if (term < 1e-17 * s) break; } return 1 - 2 / Math.sqrt(Math.PI) * Math.exp(-x * x) * s; }
  let f = 0; for (let n = 60; n >= 1; n--) f = n / 2 / (x + f);
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
}
const upper = z => 0.5 * erfc(z / Math.SQRT2);
const phi = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
// Proportion of true effects beyond q after removing a mean log bias muB (away from the null unless toward),
// and its delta-method SE: d/d(yr) = phi(u)/s, d/d(t2) = phi(u) * (q - yc) / (2 s^3), u = (q - yc)/s.
function hand(x) {
  const yc = x.yr - Math.sign(x.yr) * x.muB * (x.toward ? -1 : 1), s2 = x.t2 - (x.sigB || 0) ** 2, s = Math.sqrt(s2), u = (x.q - yc) / s;
  return { prop: x.tail === 'above' ? upper(u) : upper(-u), se: phi(u) * Math.sqrt(x.vyr / s2 + x.vt2 * (x.q - yc) ** 2 / (4 * s2 ** 3)) };
}
const base = { q: 0.1, r: 0.2, muB: 0.2, sigB: 0, t2: 0.1, vyr: 0.01, vt2: 0.002 };
const regimes = [];
for (const yr of [0.4, -0.4]) for (const tail of ['above', 'below']) for (const toward of [false, true]) regimes.push({ yr, tail, toward });
// the EValue SE is sound only when its tail-based numerator q +/- muB - yr equals q - (corrected yr)
const sound = g => (g.tail === 'above') === ((g.yr > 0) !== g.toward);

test('204, 205: the proportion itself is right in all eight direction/tail regimes', () => {
  for (const g of regimes) {
    const out = B6.calculate({ ...base, yr: g.yr, tail: g.tail, 'muB.toward.null': g.toward }), h = hand({ ...base, ...g });
    assert.ok(Math.abs(out.results[0].Est - h.prop) < 2e-7, `${JSON.stringify(g)}: Prop ${out.results[0].Est} vs ${h.prop}`);
  }
});

test('204, 205: the SE is the delta-method SE in the four sound regimes; in the other four the EValue 4.1.4 SE is kept and a warning is shown', () => {
  let nSound = 0, nKept = 0;
  for (const g of regimes) {
    const out = B6.calculate({ ...base, yr: g.yr, tail: g.tail, 'muB.toward.null': g.toward }), h = hand({ ...base, ...g }), se = out.results[0].SE;
    const warned = out.warnings.some(w => /Prop SE uses the EValue 4\.1\.4 tail-based bias direction/.test(w) && /caution/.test(w));
    if (sound(g)) { nSound++; assert.ok(Math.abs(se - h.se) < 1e-12, `${JSON.stringify(g)}: SE ${se} vs ${h.se}`); assert.equal(warned, false); }
    else { nKept++; assert.ok(Math.abs(se - h.se) > 0.01, `${JSON.stringify(g)}: the kept EValue SE ${se} differs from the delta-method SE ${h.se}`); assert.equal(warned, true, 'visible warning'); }
  }
  assert.equal(nSound, 4); assert.equal(nKept, 4);
  // bias toward the null with the default tail (the register's row 204): the SE shown is 2.3 times too large here
  const o = B6.calculate({ ...base, yr: 0.4, 'muB.toward.null': true }), h = hand({ ...base, yr: 0.4, tail: 'above', toward: true });
  assert.ok(o.results[0].SE / h.se > 2.2 && o.warnings.some(w => /tail-based/.test(w)));
});

test('task 3: which pinned EValue 4.1.4 references (evalue/tests/fixtures/b6-oracle.json) carry the faulty SE', () => {
  const withSE = oracle.cases.filter(c => Array.isArray(c.expected) && typeof c.expected[0].SE === 'number' && c.input.muB !== 'NA');
  const faulty = [], fine = [];
  for (const c of withSE) {
    const i = c.input, tail = i.tail == null ? (i.yr > 0 ? 'above' : 'below') : i.tail;
    const g = { yr: i.yr, tail, toward: !!i['muB.toward.null'] };
    const h = hand({ q: i.q, muB: i.muB, sigB: i.sigB, t2: i.t2, vyr: i.vyr, vt2: i.vt2, ...g });
    (Math.abs(c.expected[0].SE - h.se) > 1e-6 ? faulty : fine).push(c.id);
    assert.equal(Math.abs(c.expected[0].SE - h.se) > 1e-6, !sound(g), c.id + ': the reference SE is wrong exactly in the regimes of rows 204/205');
  }
  assert.deepEqual(faulty.sort(), ['-0.4 below FALSE', '-0.4 below TRUE', '0.4 above FALSE', '0.4 above TRUE']);
  assert.ok(fine.length >= 10, 'the other references with an SE are in a sound regime (' + fine.length + ')');
});

test('208: yr = 0 is refused with a reason (no crash, no number); bad tail, negative muB and t2 <= sigB^2 are refused', () => {
  assert.throws(() => B6.calculate({ ...base, yr: 0 }), /yr=0: EValue 4\.1\.4 correction is undefined at zero/);
  assert.throws(() => B5.prop({ yr: 0, t2: 0.1, q: 0.1, muB: 0.2 }), /yr=0/);
  assert.throws(() => B6.calculate({ ...base, yr: 0.4, tail: 'abov' }), /tail="abov"/);
  assert.throws(() => B6.calculate({ ...base, yr: 0.4, muB: -0.1 }), /muB=-0\.1: must be nonnegative/);
  assert.throws(() => B6.calculate({ ...base, yr: 0.4, t2: 0 }), /t2=0: must exceed sigB squared/);
  assert.throws(() => B6.calculate({ ...base, yr: NaN }), /yr=null|yr=NaN|expected a finite number/);
  // a level typed as 95 instead of 0.95 gives no interval and says so
  const o = B6.calculate({ ...base, yr: 0.4, 'CI.level': 95 });
  assert.equal(o.results[0]['CI.lo'], 'NaN'); assert.ok(o.warnings.some(w => /CI\.level=95/.test(w) && /not valid confidence intervals/.test(w)));
});

test('206, 209: E-values by formula; a missing estimate gives no number instead of a crash', () => {
  const e = rr => { const a = rr >= 1 ? rr : 1 / rr; return a + Math.sqrt(a * (a - 1)); };
  const r = EV.eValues('RR', 2, 1.5, 2.7, {});
  assert.ok(Math.abs(r.point - (2 + Math.SQRT2)) < 1e-12 && Math.abs(r.ci - e(1.5)) < 1e-12);
  const p = EV.eValues('RR', 0.6, 0.4, 0.9, {});
  assert.ok(Math.abs(p.point - e(0.6)) < 1e-12 && Math.abs(p.ci - e(0.9)) < 1e-12, 'protective estimate: upper limit is nearest the null');
  assert.equal(EV.eValues('RR', 0.6, 0.4, 1.1, {}).ci, 1, 'interval crossing the null');
  const or = EV.eValues('OR', 2, null, null, {}), orRare = EV.eValues('OR', 2, null, null, { rare: true });
  assert.ok(Math.abs(or.point - e(Math.SQRT2)) < 1e-12 && Math.abs(orRare.point - e(2)) < 1e-12);
  const d = EV.eValues('SMD', -0.5, null, null, {});
  assert.ok(Math.abs(d.point - e(Math.exp(-0.455))) < 1e-12, 'negative SMD uses exp(0.91 d), then its reciprocal');
  for (const na of [NaN, null, undefined]) {
    const m = EV.eValues('RR', na, null, null, {});
    assert.ok(!(m.point > 0) && m.ci == null, 'no E-value for a missing estimate');
  }
  assert.equal(EV.threshold(NaN), null); assert.ok(Number.isNaN(EV.eValue(NaN)));
});

test('207: a risk difference has an E-value from the 2x2 counts (Ding & VanderWeele 2016); a negative one is refused with the reason', () => {
  // p1 = 0.4, p0 = 0.2, f = 0.5: bias factor = [sqrt(d^2 + 4 p1 p0 f (1 - f)) - d] / (2 p0 f), d = p0 (1 - f) - p1 f = -0.1
  // = (sqrt(0.01 + 0.08) + 0.1) / 0.2 = 2, so the E-value is 2 + sqrt(2)
  const r = EV.eValuesRD(40, 60, 20, 80);
  assert.ok(Math.abs(r.rd - 0.2) < 1e-12 && Math.abs(r.biasFactor - 2) < 1e-12 && Math.abs(r.point - (2 + Math.SQRT2)) < 1e-12);
  const half = 1.959963984540054 * Math.sqrt(0.4 * 0.6 / 100 + 0.2 * 0.8 / 100);
  assert.ok(Math.abs(r.rdLo - (0.2 - half)) < 1e-12);
  assert.ok(r.ci > 1 && r.ci < r.point, 'E-value for the lower limit lies between 1 and the point E-value');
  assert.throws(() => EV.eValuesRD(20, 80, 40, 60), /RD < 0: relabel the exposure/);
  assert.equal(EV.eValuesRD(21, 79, 20, 80).ci, 1, 'interval includes 0');
});
