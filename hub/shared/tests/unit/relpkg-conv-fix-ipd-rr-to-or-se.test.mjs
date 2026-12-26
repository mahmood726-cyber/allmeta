// IPD-Meta-Pro, convertEffectSizes(): the risk-ratio to odds-ratio conversion returned the wrong standard error.
// The function works on the log scale (it takes log RR and returns log OR), so the SE must be multiplied by
// d log(OR) / d log(RR) = 1 / (1 - p0 RR). The code multiplied by (1 - p0) / (1 - p0 RR)^2, which is dOR / dRR
// on the natural scale: the SE of one scale attached to an estimate on another.
//   baseline risk 0.3, RR 2 (log RR 0.693, SE 0.2):  log OR SE 0.875, correct 0.5
//   baseline risk 0.3, RR 0.5:                         log OR SE 0.194, correct 0.235
// (Class of rows 82 to 87 of related_packages_register.csv: esc attaches the SE of d to f, and of Fisher's z to r.)
// No panel of the page calls this function today; the page and its source module carry the same code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = p => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8');
function fnSrc(src, name) {
  const m = new RegExp('function\\s+' + name + '\\s*\\(').exec(src); assert.ok(m, name);
  let p = m.index + m[0].length - 1, d = 0;
  for (;; p++) { if (src[p] === '(') d++; else if (src[p] === ')') { d--; if (!d) break; } }
  let j = src.indexOf('{', p); d = 0;
  for (;; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) break; } }
  return src.slice(m.index, j + 1);
}
function load(file) {
  const c = vm.createContext({ Math });
  vm.runInContext(fnSrc(read(file), 'convertEffectSizes'), c);
  return (effect, se, from, to, p0) => { c.a = [effect, se, from, to, p0]; return vm.runInContext('convertEffectSizes(a[0], a[1], a[2], a[3], a[4])', c); };
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} for ${b}`);

for (const file of ['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/dev/modules/02_02_advanced-features.js']) {
  test(`${file}: RR to OR: the SE of log OR is SE(log RR) / (1 - p0 RR)`, () => {
    const conv = load(file);
    for (const [p0, RR] of [[0.3, 2], [0.3, 0.5], [0.1, 2], [0.05, 0.8], [0.6, 1.5]]) {
      const r = conv(Math.log(RR), 0.2, 'RR', 'OR', p0);
      near(r.converted, Math.log(RR * (1 - p0) / (1 - p0 * RR)), 1e-12, `log OR at p0 ${p0}, RR ${RR}`);
      near(r.convertedSE, 0.2 / (1 - p0 * RR), 1e-12, `SE at p0 ${p0}, RR ${RR}`);
    }
  });
  test(`${file}: every conversion's SE is the slope of its own point conversion (numerical derivative)`, () => {
    const conv = load(file), h = 1e-6;
    for (const [from, to] of [['OR', 'RR'], ['RR', 'OR'], ['OR', 'RD'], ['SMD', 'OR'], ['OR', 'SMD']])
      for (const p0 of [0.1, 0.3]) for (const x of [-0.7, -0.2, 0.3, 0.6]) {
        const r = conv(x, 0.2, from, to, p0);
        const slope = (conv(x + h, 0.2, from, to, p0).converted - conv(x - h, 0.2, from, to, p0).converted) / (2 * h);
        near(r.convertedSE, 0.2 * Math.abs(slope), 1e-7, `${from} to ${to} at ${x}, p0 ${p0}`);
      }
  });
  test(`${file}: there and back gives the SE you started with`, () => {
    const conv = load(file);
    const there = conv(Math.log(1.6), 0.25, 'RR', 'OR', 0.2), back = conv(there.converted, there.convertedSE, 'OR', 'RR', 0.2);
    near(back.converted, Math.log(1.6), 1e-12, 'log RR'); near(back.convertedSE, 0.25, 1e-12, 'SE');
  });
}

// ---- second review (reviewer B) ----
// 1. When baseline risk x RR is 1 or more the treated risk would be 100% or above: there is no odds ratio. The point
//    conversion was NaN (or the log of an infinite OR) but the SE came back as a finite number (baseline 0.3, RR 4: SE 1.0).
for (const file of ['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/dev/modules/02_02_advanced-features.js']) {
  test(`${file}: RR to OR with baseline risk x RR of 1 or more: no estimate and no SE, with the reason`, () => {
    const conv = load(file);
    for (const [p0, RR] of [[0.3, 4], [0.5, 2], [0.25, 4], [0.9, 1.2]]) {
      const r = conv(Math.log(RR), 0.2, 'RR', 'OR', p0);
      assert.ok(Number.isNaN(r.converted), `estimate at p0 ${p0}, RR ${RR}: ${r.converted}`);
      assert.ok(Number.isNaN(r.convertedSE), `SE at p0 ${p0}, RR ${RR}: ${r.convertedSE}`);
      assert.match(String(r.note), /Not computed.*treated risk/);
    }
    const ok = conv(Math.log(2), 0.2, 'RR', 'OR', 0.3);          // just inside: 0.3 x 2 = 0.6
    near(ok.convertedSE, 0.5, 1e-12, 'ordinary case unchanged');
  });
}
// 2. The retired build script that once inserted this function still held the old statement as its template; if it
//    were run again it would put the fault back. No file under IPD-Meta-Pro/dev/build-scripts may carry the old slope.
test('IPD-Meta-Pro/dev/build-scripts: the RR to OR template has the log-scale SE, not the natural-scale slope', () => {
  const src = read('IPD-Meta-Pro/dev/build-scripts/rsm_editorial_review_v2.py');
  assert.ok(!src.includes('Math.pow(1 - baseline * RR, 2)'), 'old statement still in the template');
  assert.ok(src.includes('result.convertedSE = seEffect / Math.abs(1 - baseline * RR);'));
});
