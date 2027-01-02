// RoBMA 5.0.0 register, class F2 (a PET/PEESE term reporting publication bias on unbiased data).
// Pairwise Pro / TruthCert legacy RoBMA (the web worker inside Pairwiseai/app.js, and the same formulas in
// fitPETModel / fitPEESEModel used by Truthcert1/app.min.js): the FE, RE, selection and null models use the full
// normal log-likelihood  -0.5 * sum(log(2 pi v_i) + r_i^2 / v_i), but PET and PEESE use  -0.5 * (k log(2 pi) + RSS):
// the term -0.5 * sum(log v_i) is missing. The BIC difference between the bias models and the others therefore
// contains sum(log se_i), which depends on the UNITS of the outcome:
//   se below 1 (log ratios, SMDs):   PET/PEESE lose about k * |log se| and can hardly ever win;
//   se above 1 (mm Hg, days, scores): PET/PEESE win by the same amount and P(publication bias) = 1.
// Data: 8 simulated meta-analyses, k = 30, mean 0.3, tau 0.1, se ~ U(0.1, 0.5), NO selection (generator below, seeds
// 1001..1008), and the same 8 with every effect and SE multiplied by 100 (a change of units).
// Reference: exact invariance. Model probabilities cannot depend on the unit of measurement, and the true probability
// of publication bias in data simulated without selection is 0.
// Recorded on main 0426cb1: P(bias) 0.027 0.147 0.027 0.020 0.037 0.027 0.027 0.037 in the original units,
// 1.000 in all 8 after x100, with "(likely publication bias)" appended to the interpretation.
// The same x100 run in a browser on Truthcert1/TruthCert-PairwisePro-v1.0-production.html (main-thread engine) gave
// P(bias) = 1 "Strong evidence for effect(likely publication bias)" on 3 of 3.
// NO FIX ON THIS BRANCH: the missing term must be added in app.js, app.min.js, the bundles and Truthcert1/app.min.js,
// and it changes P(bias), P(effect) and the model-averaged effect these panels print: decision needed.
// Run: node --test hub/shared/tests/unit/robma-bench-c-fix-pairwise-legacy-robma-units.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
// The "Run RoBMA" web worker (a separate simplified copy of the model averaging) no longer exists: the button calls robustBayesianMA
// on the main thread. This loads that function, with everything it calls, from Pairwiseai/app.js.
import { createRequire } from 'node:module';
function worker() {
  const P = createRequire(import.meta.url)(path.join(ROOT, 'Pairwiseai/tests/page_closure.cjs'));
  const page = P.loadFrom(path.join(ROOT, 'Pairwiseai/app.js'), ['robustBayesianMA'], ['robustBayesianMA']);
  return (y, se) => page.robustBayesianMA(y, se.map((q) => q * q));
}
function rng(seed) { let a = seed >>> 0; const u = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { u, n: () => { const x = u(), y = u(); return Math.sqrt(-2 * Math.log(x || 1e-300)) * Math.cos(2 * Math.PI * y); } }; }
function sim(seed, k, mu, tau, scale) { const r = rng(seed), y = [], se = []; for (let i = 0; i < k; i++) { const s = (0.1 + 0.4 * r.u()) * scale; se.push(s); y.push((mu + tau * r.n()) * scale + s * r.n()); } return { y, se }; }

test('P(publication bias) does not depend on the units of the outcome', () => {
  const W = worker(), bad = [];
  for (let s = 1001; s <= 1008; s++) {
    const a = sim(s, 30, 0.3, 0.1, 1), b = sim(s, 30, 0.3, 0.1, 100), ra = W(a.y, a.se), rb = W(b.y, b.se);
    if (Math.abs(ra.pBias - rb.pBias) > 1e-6) bad.push({ seed: s, pBias: ra.pBias, pBias_x100: rb.pBias });
  }
  assert.equal(bad.length, 0, `${bad.length} of 8: ` + JSON.stringify(bad));
});

test('unbiased data measured in large units are not flagged "(likely publication bias)"', () => {
  const W = worker(), bad = [];
  for (let s = 1001; s <= 1008; s++) { const b = sim(s, 30, 0.3, 0.1, 100), r = W(b.y, b.se); if (r.pBias > 0.75 || /publication bias/.test(r.interpretation)) bad.push({ seed: s, pBias: r.pBias, text: r.interpretation }); }
  assert.equal(bad.length, 0, `${bad.length} of 8: ` + JSON.stringify(bad));
});

test('the model-averaged effect scales with the units', () => {
  const W = worker(), bad = [];
  for (let s = 1001; s <= 1008; s++) { const a = sim(s, 30, 0.3, 0.1, 1), b = sim(s, 30, 0.3, 0.1, 100), ra = W(a.y, a.se), rb = W(b.y, b.se); if (Math.abs(rb.theta / 100 - ra.theta) > 1e-6) bad.push({ seed: s, theta: ra.theta, theta_x100_over_100: rb.theta / 100 }); }
  assert.equal(bad.length, 0, `${bad.length} of 8: ` + JSON.stringify(bad));
});

// Main-thread copies (fitPETModel / fitPEESEModel / fitFEModel) in every served file: BIC differences between the
// bias models and the fixed-effect model must not move when the unit of the outcome changes (y and se x 100).
function fns(file) {
  const s = fs.readFileSync(path.join(ROOT, file), 'utf8'), get = (name) => { const i = s.indexOf('function ' + name + '('); let d = 0, j = s.indexOf('{', i); for (let p = j; ; p++) { if (s[p] === '{') d++; else if (s[p] === '}' && --d === 0) return s.slice(i, p + 1); } };
  const sb = { Math }; vm.createContext(sb); vm.runInContext(['fitFEModel', 'fitPETModel', 'fitPEESEModel', 'roBMAMetaRegression'].filter((n) => s.includes('function ' + n + '(')).map(get).join('\n') + ';this.F={fe:fitFEModel,pet:fitPETModel,peese:fitPEESEModel}', sb); return sb.F;
}
for (const file of ['Pairwiseai/app.js', 'Pairwiseai/app.min.js', 'Truthcert1/app.min.js', 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', 'Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html', 'Pairwiseai/TruthCert-PairwisePro-v1.0-min.html'])
  test(`${file}: PET and PEESE BIC differences from the fixed-effect model are unit-free`, () => {
    const F = fns(file), d = (y, se) => { const v = se.map((s) => s * s), fe = F.fe(y, v).bic; return [F.pet(y, v, se).bic - fe, F.peese(y, v, se).bic - fe]; };
    for (let s = 1001; s <= 1008; s++) { const a = sim(s, 30, 0.3, 0.1, 1), b = sim(s, 30, 0.3, 0.1, 100), da = d(a.y, a.se), db = d(b.y, b.se);
      assert.ok(Math.abs(da[0] - db[0]) < 1e-6 && Math.abs(da[1] - db[1]) < 1e-6, `seed ${s}: ${da} vs ${db}`);
      // full normal log-likelihood: with an extra parameter PET cannot be worse than FE by more than its log(k) penalty
      assert.ok(da[0] <= Math.log(30) + 1e-9, `seed ${s}: PET - FE BIC ${da[0]}`); }
  });
