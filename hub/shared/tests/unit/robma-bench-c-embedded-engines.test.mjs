// RoBMA 5.0.0 register, class F2 (a bias term reporting publication bias on unbiased data), lane C pins for the
// "RoBMA-style" BIC engines inside the larger apps: what they do NOT show on the tested inputs.
// Run: node --test hub/shared/tests/unit/robma-bench-c-embedded-engines.test.mjs
//
// Data: 8 simulated meta-analyses with NO selection and NO small-study effect (unbiased by construction), k = 30,
// true mean 0.3, tau 0.1, se ~ U(0.1, 0.5); generator below (mulberry32 + Box-Muller, seeds 1001..1008).
// Reference: the simulation design itself (the true probability of publication bias is 0), plus the exact invariance
// that multiplying every effect and SE by 100 (a change of units) cannot change a model probability.
// Values recorded on main 0426cb1 are in the comments beside each assertion.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const require = createRequire(import.meta.url);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const AlmTail = require(path.join(ROOT, 'shared/upper-tail.js'));

function rng(seed) { let a = seed >>> 0; const u = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { u, n: () => { const x = u(), y = u(); return Math.sqrt(-2 * Math.log(x || 1e-300)) * Math.cos(2 * Math.PI * y); } }; }
function sim(seed, k, mu, tau, scale) { const r = rng(seed), y = [], se = []; for (let i = 0; i < k; i++) { const s = (0.1 + 0.4 * r.u()) * scale; se.push(s); y.push((mu + tau * r.n()) * scale + s * r.n()); } return { y, se }; }
const UNBIASED = Array.from({ length: 8 }, (_, i) => sim(1001 + i, 30, 0.3, 0.1, 1));

// HTA: AdvancedPublicationBias.robma() (HTA/src/engine/frontierMeta.js), the "Model-averaged estimate, BIC weights" method
function hta() {
  const s = read('HTA/src/engine/frontierMeta.js'), a = s.indexOf('class AdvancedPublicationBias {'), b = s.indexOf('\n}\n', a) + 3;
  const sb = { AlmTail, Math, console }; vm.createContext(sb); vm.runInContext(s.slice(a, b) + ';this.C = AdvancedPublicationBias', sb); return new sb.C();
}
test('HTA simplified RoBMA-style weights: no publication-bias weight on 8 unbiased datasets, and none from a change of units', () => {
  const H = hta();
  // recorded: 0.0371 0.0085 0.0085 0.0140 0.0140 0.0085 0.0371 0.0228
  UNBIASED.forEach((d, i) => {
    const p = H.robma(d.y.map((y, j) => ({ effect: y, se: d.se[j] }))).posteriorProbabilities.publicationBias;
    assert.ok(p >= 0 && p < 0.05, `seed ${1001 + i}: weight for publication bias ${p}`);
    const d100 = sim(1001 + i, 30, 0.3, 0.1, 100);
    const p100 = H.robma(d100.y.map((y, j) => ({ effect: y, se: d100.se[j] }))).posteriorProbabilities.publicationBias;
    assert.ok(Math.abs(p100 - p) < 1e-9, `seed ${1001 + i}: units x100 changes the weight from ${p} to ${p100}`);
  });
});

// Pairwise Pro, the engine the served page uses (Pairwiseai/expert_upgrade_additions.js replaces window.robustBayesianMA)
function pairwiseEnhanced() {
  let s = read('Pairwiseai/expert_upgrade_additions.js'); const i = s.lastIndexOf('})();');
  s = s.slice(0, i) + ';globalThis.__tcRobma = tcEnhancedRobustBayesianMA;\n' + s.slice(i);
  const noop = () => {}, el = () => null;
  const document = { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener: noop, readyState: 'loading', createElement: () => ({ style: {}, appendChild: noop, setAttribute: noop }), body: { appendChild: noop } };
  const sb = { console, Math, document, setTimeout: noop, setInterval: noop, clearInterval: noop, AlmTail, addEventListener: noop }; sb.window = sb; sb.globalThis = sb;
  vm.createContext(sb); vm.runInContext(s, sb); return sb.__tcRobma;
}
test('Pairwise Pro enhanced model averaging: P(bias) stays below its own 0.75 flag on 8 unbiased datasets and does not move with the units', () => {
  const f = pairwiseEnhanced();
  // recorded: 0.2859 0.5886 0.2552 0.2734 0.3636 0.3549 0.2574 0.2522 (never "Bias-sensitive models receive high posterior support")
  UNBIASED.forEach((d, i) => {
    const r = f(d.y, d.se.map((s) => s * s));
    assert.ok(r.ok && r.pBias < 0.75, `seed ${1001 + i}: P(bias) ${r.pBias}`);
    assert.doesNotMatch(r.interpretation, /Bias-sensitive/);
    const d100 = sim(1001 + i, 30, 0.3, 0.1, 100), r100 = f(d100.y, d100.se.map((s) => s * s));
    assert.ok(Math.abs(r100.pBias - r.pBias) < 1e-6, `seed ${1001 + i}: units x100 changes P(bias) from ${r.pBias} to ${r100.pBias}`);
  });
});

// nma-dose-response-app: its RobustBayesianMA class returns placeholders; the control must stay refused
test('nma-dose-response-app: the RoBMA control is refused before any Bayes factor or probability is shown', () => {
  const s = read('nma-dose-response-app/app.js');
  assert.match(s, /runRoBMA: "robust Bayesian model averaging returns placeholder values/);
  const h = s.slice(s.indexOf('dom.runRoBMA.addEventListener("click"'));
  assert.match(h.slice(0, 200), /^dom\.runRoBMA\.addEventListener\("click", \(\) => \{\s*if \(refuseUnvalidated\(dom\.robmaResult, "runRoBMA"\)\) return;/);
  assert.doesNotMatch(read('nma-dose-response-app/index.html'), /bfEffect|bfSelection/);
});
