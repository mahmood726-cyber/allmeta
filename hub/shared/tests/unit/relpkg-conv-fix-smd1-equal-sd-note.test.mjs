// effect-size-converter, "From study data": SMD1 (difference standardised by the SD of group 2, Glass's delta).
// Its variance 1/n1 + 1/n2 + g^2/(2 n2) is the one metafor::escalc("SMD1") gives and assumes that the two groups
// have the same SD. The panel does not ask for the SD of group 1, so it cannot tell; when the SDs differ, which is
// the usual reason for choosing this measure, the variance is far too small and nothing on the page said so.
// (Same class as row 131 of related_packages_register.csv: effsize gives Glass's delta the pooled-SD variance.)
// The number stays as escalc gives it; the result must say what it assumes and name SMD1H.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import EA from '../../../../shared/effect-size-accuracy.js';

function esPlus() {
  const w = { AlmEffectAccuracy: EA }; w.window = w;
  vm.runInContext(readFileSync(new URL('../../../../effect-size-converter/es-plus.js', import.meta.url), 'utf8'),
    vm.createContext({ window: w, document: { getElementById: () => null, addEventListener() {}, readyState: 'loading' } }));
  return w.AlmEsPlus;
}
function rng(seed) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}

test('SMD1 keeps the escalc number', () => {
  const o = esPlus().compute('SMD1', { m1i: 13, n1i: 40, m2i: 10, sd2i: 2, n2i: 40 });
  // J(39) by the exact gamma ratio is 0.98062; variance 1/n1 + 1/n2 + g^2 / (2 n2)
  assert.ok(Math.abs(o.yi - 0.98062 * 1.5) < 2e-5);
  assert.ok(Math.abs(o.vi - (1 / 40 + 1 / 40 + o.yi * o.yi / 80)) < 1e-14);
});

test('when the SDs differ the SMD1 variance is far below the real one (simulation), and SMD1H is not', () => {
  // group 1 ~ N(2, 2^2), group 2 ~ N(0, 1), 40 per group: true delta 2, real variance about 4/40 + 1/40 + 4/80 = 0.175
  const E = esPlus(), R = rng(20261224), n = 40, reps = 20000, est = []; let v1 = 0, v1h = 0;
  for (let k = 0; k < reps; k++) {
    let s1 = 0, q1 = 0, s2 = 0, q2 = 0;
    for (let i = 0; i < n; i++) { const a = 2 + 2 * R.n(), b = R.n(); s1 += a; q1 += a * a; s2 += b; q2 += b * b; }
    const m1 = s1 / n, m2 = s2 / n, sd1 = Math.sqrt((q1 - n * m1 * m1) / (n - 1)), sd2 = Math.sqrt((q2 - n * m2 * m2) / (n - 1));
    const a = E.compute('SMD1', { m1i: m1, n1i: n, m2i: m2, sd2i: sd2, n2i: n });
    est.push(a.yi); v1 += a.vi / reps;
    v1h += E.compute('SMD1H', { m1i: m1, sd1i: sd1, n1i: n, m2i: m2, sd2i: sd2, n2i: n }).vi / reps;
  }
  const mean = est.reduce((x, y) => x + y, 0) / reps, emp = est.reduce((x, y) => x + (y - mean) * (y - mean), 0) / (reps - 1);
  assert.ok(emp > 0.16 && emp < 0.20, `simulated variance ${emp}`);
  assert.ok(v1 < 0.62 * emp, `SMD1 variance ${v1} is under two thirds of ${emp}`);
  assert.ok(Math.abs(v1h - emp) / emp < 0.08, `SMD1H variance ${v1h}`);
});

test('the SMD1 result says that its variance assumes equal SDs and names SMD1H', () => {
  const E = esPlus(), o = E.compute('SMD1', { m1i: 13, n1i: 40, m2i: 10, sd2i: 2, n2i: 40 });
  assert.match(o.note, /same SD|equal SDs/i);
  assert.match(o.note, /SMD1H/);
  assert.match(E.MEASURES.SMD1.label, /equal SDs/i);
  // the heteroscedastic measure and the pooled-SD SMD carry no such note
  assert.doesNotMatch(E.compute('SMD1H', { m1i: 13, sd1i: 6, n1i: 40, m2i: 10, sd2i: 2, n2i: 40 }).note, /SMD1H/);
  assert.equal(E.compute('SMD', { m1i: 13, sd1i: 2, n1i: 40, m2i: 10, sd2i: 2, n2i: 40 }).note, '');
});

test('the measure list on the page says it too', () => {
  const html = readFileSync(new URL('../../../../effect-size-converter/index.html', import.meta.url), 'utf8');
  const opt = /<option value="SMD1">([^<]*)<\/option>/.exec(html);
  assert.ok(opt); assert.match(opt[1], /equal SDs/i);
});

// ---- second review (reviewer B): the error runs both ways. When group 1 varies LESS than group 2 the escalc SMD1
// variance is too LARGE; the note spoke only of "far too small".
test('when group 1 has the smaller SD the SMD1 variance is above the real one (simulation)', () => {
  // group 1 ~ N(2, 0.5^2), group 2 ~ N(0, 1), 40 per group: real variance about 0.25/40 + 1/40 + 4/80 = 0.081; SMD1 formula 0.10
  const E = esPlus(), R = rng(20261225), n = 40, reps = 20000, est = []; let v1 = 0, v1h = 0;
  for (let k = 0; k < reps; k++) {
    let s1 = 0, q1 = 0, s2 = 0, q2 = 0;
    for (let i = 0; i < n; i++) { const a = 2 + 0.5 * R.n(), b = R.n(); s1 += a; q1 += a * a; s2 += b; q2 += b * b; }
    const m1 = s1 / n, m2 = s2 / n, sd1 = Math.sqrt((q1 - n * m1 * m1) / (n - 1)), sd2 = Math.sqrt((q2 - n * m2 * m2) / (n - 1));
    const a = E.compute('SMD1', { m1i: m1, n1i: n, m2i: m2, sd2i: sd2, n2i: n });
    est.push(a.yi); v1 += a.vi / reps;
    v1h += E.compute('SMD1H', { m1i: m1, sd1i: sd1, n1i: n, m2i: m2, sd2i: sd2, n2i: n }).vi / reps;
  }
  const mean = est.reduce((x, y) => x + y, 0) / reps, emp = est.reduce((x, y) => x + (y - mean) * (y - mean), 0) / (reps - 1);
  assert.ok(emp > 0.075 && emp < 0.095, `simulated variance ${emp}`);
  assert.ok(v1 > 1.1 * emp, `SMD1 variance ${v1} is more than 10% above ${emp}`);
  assert.ok(Math.abs(v1h - emp) / emp < 0.08, `SMD1H variance ${v1h}`);
});
test('the SMD1 note says the variance can be wrong in either direction', () => {
  const o = esPlus().compute('SMD1', { m1i: 13, n1i: 40, m2i: 10, sd2i: 2, n2i: 40 });
  assert.match(o.note, /too small/); assert.match(o.note, /too large/);
});
