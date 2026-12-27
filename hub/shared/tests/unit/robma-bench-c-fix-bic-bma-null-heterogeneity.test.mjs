// RoBMA 5.0.0 register, class F2 neighbour: a model term absorbing a component the comparison model lacks, and the
// result being read as evidence. In RoBMA a PET term absorbs a missing intercept and reports bias. In three BIC
// "RoBMA-style" engines here the only no-effect model is the FIXED-effect null (mu = 0, tau = 0): there is no
// "no effect, heterogeneous" model (IPD-Meta-Pro lists H0_RE but gives it the tau = 0 likelihood). On heterogeneous
// studies centred on zero, the random-effects effect model beats that null by its heterogeneity alone, and the engines
// report strong evidence FOR AN EFFECT with P(effect) = 1.
//
// Data: 8 simulated meta-analyses, k = 30, TRUE MEAN 0, tau 0.5, se ~ U(0.1, 0.5), no selection (generator below,
// seeds 2001..2008).
// Reference: the four-model average (effect x heterogeneity, mu ~ N(0, 1), tau ~ Half-N(0, 1)), python/numpy with
// Gauss-Legendre on the tau scale (see robma-bench-c-bayes-factors.test.mjs on the lane branch): inclusion BF10 =
//   0.2318 0.1269 0.1316 0.1339 0.1055 0.0856 0.1640 0.4962   (all below 1: the data favour no effect)
// and the inverse-variance mean has |z| below 1.96 in 5 of the 8 (z = -1.35 -4.16 1.52 0.61 -0.53 -0.19 1.84 -3.02,
// with Q between 97 and 297 on 29 df).
// Recorded on main 0426cb1: all three engines say "strong evidence for an effect" on 8 of 8.
// NO FIX ON THIS BRANCH: adding a heterogeneous null model changes every number these panels print; needs a decision.
// Run: node --test hub/shared/tests/unit/robma-bench-c-fix-bic-bma-null-heterogeneity.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const AlmTail = createRequire(import.meta.url)(path.join(ROOT, 'shared/upper-tail.js'));
const noop = () => {};
function rng(seed) { let a = seed >>> 0; const u = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { u, n: () => { const x = u(), y = u(); return Math.sqrt(-2 * Math.log(x || 1e-300)) * Math.cos(2 * Math.PI * y); } }; }
function sim(seed, k, mu, tau) { const r = rng(seed), y = [], se = []; for (let i = 0; i < k; i++) { const s = 0.1 + 0.4 * r.u(); se.push(s); y.push(mu + tau * r.n() + s * r.n()); } return { y, se }; }
const NULLHET = Array.from({ length: 8 }, (_, i) => sim(2001 + i, 30, 0, 0.5));
const REF_BF10 = [0.2318, 0.1269, 0.1316, 0.1339, 0.1055, 0.0856, 0.1640, 0.4962];

test('the simulated data are what the header says (inverse-variance z and the page-independent reference)', () => {
  const z = NULLHET.map((d) => { let sw = 0, swy = 0; d.y.forEach((v, i) => { const w = 1 / d.se[i] ** 2; sw += w; swy += w * v; }); return swy / Math.sqrt(sw); });
  assert.deepEqual(z.map((x) => x.toFixed(2)), ['-1.35', '-4.16', '1.52', '0.61', '-0.53', '-0.19', '1.84', '-3.02']);
  // Ahmadmeta's own four-model page engine agrees with the python reference on these data
  const R = createRequire(import.meta.url)(path.join(ROOT, 'shared/robma.js'));
  NULLHET.forEach((d, i) => assert.ok(Math.abs(R.analysis(d.y, d.se).bfEffect - REF_BF10[i]) < 5e-4, `seed ${2001 + i}`));
});

test('Pairwise Pro (served engine, expert_upgrade_additions.js): no "strong evidence for an effect" on heterogeneous null data', () => {
  let s = read('Pairwiseai/expert_upgrade_additions.js'); const i = s.lastIndexOf('})();');
  s = s.slice(0, i) + ';globalThis.__tcRobma = tcEnhancedRobustBayesianMA;\n' + s.slice(i);
  const el = () => null, document = { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener: noop, readyState: 'loading', createElement: () => ({ style: {}, appendChild: noop, setAttribute: noop }), body: { appendChild: noop } };
  const sb = { console, Math, document, setTimeout: noop, setInterval: noop, clearInterval: noop, AlmTail, addEventListener: noop }; sb.window = sb; sb.globalThis = sb;
  vm.createContext(sb); vm.runInContext(s, sb);
  const bad = NULLHET.map((d, j) => { const r = sb.__tcRobma(d.y, d.se.map((x) => x * x)); return { seed: 2001 + j, pEffect: r.pEffect, bf10: r.bf10, text: r.interpretation }; }).filter((r) => r.pEffect > 0.95 || /Strong evidence/.test(r.text));
  assert.equal(bad.length, 0, `${bad.length} of 8: ` + JSON.stringify(bad));
});

test('Pairwise Pro / TruthCert legacy worker (Pairwiseai/app.js): no "Strong evidence for effect" on heterogeneous null data', () => {
  const line = read('Pairwiseai/app.js').split('\n').find((l) => l.includes('new Blob(["\\n        // Statistical functions needed by RoBMA'));
  const src = JSON.parse(line.match(/new Blob\(\[("(?:[^"\\]|\\.)*")\]/)[1]), out = [];
  const sb = { self: { postMessage: (x) => out.push(x) }, Math, console }; vm.createContext(sb); vm.runInContext(src, sb);
  const bad = NULLHET.map((d, j) => { out.length = 0; sb.self.onmessage({ data: { yi: d.y, vi: d.se.map((x) => x * x) } }); const r = out.find((x) => x.type === 'result').data; return { seed: 2001 + j, pEffect: r.pEffect, bf10: r.bf10, text: r.interpretation }; }).filter((r) => r.pEffect > 0.95);
  assert.equal(bad.length, 0, `${bad.length} of 8: ` + JSON.stringify(bad));
});

test('IPD-Meta-Pro bayesianModelAveraging: no "Strong evidence for effect" on heterogeneous null data', () => {
  const sb = { Math, console: { log: noop, warn: noop, error: noop }, window: { addEventListener: noop }, document: { addEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], readyState: 'loading' }, getConfZ: () => 1.959963984540054, APP: {}, setTimeout: noop };
  sb.window.document = sb.document; vm.createContext(sb); vm.runInContext(read('IPD-Meta-Pro/dev/modules/02_22_beyond-r40.js') + ';this.B = BeyondR40', sb);
  const bad = NULLHET.map((d, j) => { const r = sb.B.bayesianModelAveraging(d.y.map((y, i) => ({ yi: y, vi: d.se[i] ** 2, sei: d.se[i], se: d.se[i] })));
    return { seed: 2001 + j, pEffect: r.posteriorProbEffect, bf10_re: r.bayesFactors.bf10_randomEffects, text: r.bayesFactors.interpretation.effect }; }).filter((r) => r.pEffect > 0.95 || /Strong/.test(r.text));
  assert.equal(bad.length, 0, `${bad.length} of 8: ` + JSON.stringify(bad));
});
