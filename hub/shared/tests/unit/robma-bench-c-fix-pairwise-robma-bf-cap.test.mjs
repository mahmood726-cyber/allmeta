// RoBMA 5.0.0 register, class F5 ("a BF that is a bound exported as a plain number").
// Pairwise Pro (Pairwiseai/main-screen.html): the RoBMA panel is served by tcEnhancedRobustBayesianMA in
// expert_upgrade_additions.js. It clamps the null model's weight to [1e-6, 1 - 1e-6], so every Bayes factor above
// 999999 IS 999999: the result object and the audit-bundle export (pairwise_gap_snapshot.robma.bf10) carry the cap as a
// plain number, while the page prints ">100". Evidence 10^120000 and evidence 10^6 are the same exported number.
// Reference (closed form): BF10 here is the BIC-weight ratio of the effect models to the null model, so it is at least
// the fixed-effect model's share:  BF10 >= exp(-(BIC_FE - BIC_null) / 2) = exp(z^2 / 2 - log(k) / 2),
// with z = (inverse-variance mean) / (its SE), because logLik_FE - logLik_null = z^2 / 2 exactly.
//   seed 1003 (k = 30, simulated, no bias): z = 9.4903, bound = 6.63e+18
//   40 studies 0.800..0.804, se 0.01:        z = 507.228, bound = 10^55867.19
// Run: node --test hub/shared/tests/unit/robma-bench-c-fix-pairwise-robma-bf-cap.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const AlmTail = createRequire(import.meta.url)(path.join(ROOT, 'shared/upper-tail.js'));
function load() {
  let s = fs.readFileSync(path.join(ROOT, 'Pairwiseai/expert_upgrade_additions.js'), 'utf8'); const i = s.lastIndexOf('})();');
  s = s.slice(0, i) + ';globalThis.__tc = { robma: tcEnhancedRobustBayesianMA, bundle: tcBuildAuditBundle };\n' + s.slice(i);
  const noop = () => {}, el = () => null;
  const document = { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener: noop, readyState: 'loading', createElement: () => ({ style: {}, appendChild: noop, setAttribute: noop }), body: { appendChild: noop } };
  const sb = { console, Math, document, setTimeout: noop, setInterval: noop, clearInterval: noop, AlmTail, addEventListener: noop, navigator: { userAgent: 'node' }, location: { href: 'http://localhost/' } }; sb.window = sb; sb.globalThis = sb;
  vm.createContext(sb); vm.runInContext(s, sb); return sb.__tc;
}
function rng(seed) { let a = seed >>> 0; const u = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { u, n: () => { const x = u(), y = u(); return Math.sqrt(-2 * Math.log(x || 1e-300)) * Math.cos(2 * Math.PI * y); } }; }
function sim(seed, k, mu, tau) { const r = rng(seed), y = [], se = []; for (let i = 0; i < k; i++) { const s = 0.1 + 0.4 * r.u(); se.push(s); y.push(mu + tau * r.n() + s * r.n()); } return { y, se }; }
// log of the closed-form lower bound exp(z^2 / 2 - log(k) / 2)
function logBound(y, se) { let sw = 0, swy = 0; y.forEach((v, i) => { const w = 1 / (se[i] * se[i]); sw += w; swy += w * v; }); const z = swy / sw * Math.sqrt(sw); return 0.5 * z * z - 0.5 * Math.log(y.length); }

test('a Bayes factor of 6.6e18 or more is not reported as 999999', () => {
  const T = load(), d = sim(1003, 30, 0.3, 0.1), lb = logBound(d.y, d.se);
  assert.ok(Math.abs(lb - 43.3381) < 1e-3, String(lb));                // log(6.63e18)
  const r = T.robma(d.y, d.se.map((s) => s * s));
  assert.notEqual(r.bf10, 999999);
  assert.ok(Math.log(r.bf10) >= lb - 1e-9, `bf10 ${r.bf10}, closed-form lower bound ${Math.exp(lb)}`);
});

test('a Bayes factor beyond the double range is a bound with its log10, in the result and in the audit bundle', () => {
  const T = load(), y = Array.from({ length: 40 }, (_, i) => 0.8 + 0.001 * (i % 5)), se = y.map(() => 0.01), lb10 = logBound(y, se) / Math.LN10;
  assert.ok(Math.abs(lb10 - 55867.19) < 0.01, String(lb10));
  const r = T.robma(y, se.map((s) => s * s));
  assert.notEqual(r.bf10, 999999);
  assert.ok(r.log10Bf10 >= lb10 - 1e-6, `log10 BF10 ${r.log10Bf10}, closed-form lower bound ${lb10}`);
  const ex = JSON.parse(JSON.stringify(T.bundle())).pairwise_gap_snapshot.robma;
  assert.ok(ex.log10_bf10 >= lb10 - 1e-6);
  assert.equal(typeof ex.bf10, 'string', 'no plain finite number for a BF that is not representable: ' + JSON.stringify(ex.bf10));
  assert.match(ex.bf10, /^> 1\.797/);
});

test('stronger evidence never gives a smaller exported Bayes factor', () => {
  const T = load(), ys = [0.2, 0.3, 0.5, 0.8];
  const l = ys.map((m) => { const y = Array.from({ length: 30 }, (_, i) => m + 0.01 * (i % 7)), r = T.robma(y, y.map(() => 0.05 * 0.05)); return r.log10Bf10; });
  for (let i = 1; i < l.length; i++) assert.ok(l[i] > l[i - 1], l.join(' '));
});

test('an ordinary Bayes factor is unchanged (weak evidence: 8 null studies)', () => {
  const T = load(), d = sim(3001, 30, 0, 0), r = T.robma(d.y, d.se.map((s) => s * s));
  assert.ok(Math.abs(r.bf10 - 0.4810030772651821) < 1e-9, String(r.bf10));   // value on main 0426cb1 (far from the clamp)
});
