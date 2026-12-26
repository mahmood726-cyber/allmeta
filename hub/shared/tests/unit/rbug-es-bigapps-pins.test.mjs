// Pins for behaviour that the larger apps already get right, found while checking them against a register of faults
// reported in the R package effectsize. Each test runs the shipped code (or reads the shipped rule) and compares it
// with exact mathematics written out here. They pass on main; they are here so the behaviour cannot drift unnoticed.
//   - Pairwise Pro / Truthcert1 Clinical Translation: probability of superiority, U3 and overlap for a two-group SMD
//   - Pairwise Pro NNT with a confidence interval that crosses no effect
//   - IPD-Meta-Pro patient prediction: NNT refused for an impossible baseline or treated risk, harm labelled NNH
//   - nma-pro-v2 equivalence test: a ratio margin is symmetric on the log scale
//   - Rhat: the rule in the code and the rule in the text shown to the user are the same number (IPD-Meta-Pro, HTA, nma-pro-v2)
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
function block(src, decl) {
  const s = src.indexOf(decl); assert.ok(s >= 0, decl);
  let i = src.indexOf('{', s), d = 0;
  for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (!d) break; } }
  return src.slice(s, i + 1);
}
function load(file, names) {
  const src = read(file), c = { Math, isFinite, Number, String, Array, JSON };
  vm.createContext(c);
  vm.runInContext(read('shared/upper-tail.js') + ';function pnorm(x){return 1-AlmTail.pnormUpper(x)}', c);
  for (const n of names) vm.runInContext(fnSrc(src, n), c);
  return code => vm.runInContext(code, c);
}
// Independent normal CDF: Taylor series of erf (exact to rounding for |x| < 3), not the page's own tail routine
function Phi(x) {
  const z = x / Math.SQRT2; let term = z, sum = z;
  for (let n = 1; n < 200; n++) { term *= -z * z / n; sum += term / (2 * n + 1); }
  return 0.5 + sum / Math.sqrt(Math.PI);
}
const near = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const BUNDLE = 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
const TC1 = 'Truthcert1/TruthCert-PairwisePro-v1.0-production.html';

for (const file of [BUNDLE, TC1]) {
  test(`${file.split('/')[0]} Clinical Translation: superiority, U3 and overlap use the two-group formulas (register C003)`, () => {
    const run = load(file, ['clinicalTranslation']);
    for (const d of [-1.3, -0.5, 0, 0.2, 1, 2.4]) {
      const r = run(`clinicalTranslation(${d}, 0.2, 0.2, 'SMD')`);
      near(r.probSuperiority, Phi(d / Math.SQRT2));       // two independent groups: d / sqrt(2), not the one-sample d
      near(r.u3, Phi(d));
      near(r.overlap, 2 * Phi(-Math.abs(d) / 2));
      assert.ok(r.probSuperiority >= 0 && r.probSuperiority <= 1 && r.overlap > 0 && r.overlap <= 1);
    }
    // sign: a negative d gives a probability of superiority below one half
    assert.ok(run(`clinicalTranslation(-0.5, 0.2, 0.2, 'SMD')`).probSuperiority < 0.5);
  });
}

test('Pairwise Pro NNT: an interval that crosses no effect gives no numeric NNT limits (register C031)', () => {
  const run = load(BUNDLE, ['calculateNNT', 'calculateNNT_withCI']);
  const r = run('calculateNNT_withCI(0.9, {lower: 0.7, upper: 1.1}, 0.2, "RR")');
  assert.equal(r.ci_lower, null); assert.equal(r.ci_upper, null);
  assert.match(String(r.ci_note), /crosses/);
  assert.match(String(r.ci_interpretation), /∞|infin/i);
  assert.match(String(r.ci_interpretation), /NNT/); assert.match(String(r.ci_interpretation), /NNH/);
  // an interval wholly on the benefit side keeps numeric limits: RR 0.7 (0.6 to 0.85) at 20% -> ceil(1/0.06)=17, 13 to 34
  const b = run('calculateNNT_withCI(0.7, {lower: 0.6, upper: 0.85}, 0.2, "RR")');
  assert.equal(b.type, 'NNT'); assert.equal(b.NNT, 17);
  assert.deepEqual([b.ci_lower, b.ci_upper].sort((x, y) => x - y), [13, 34]);
});

test('IPD-Meta-Pro patient prediction: no NNT for an impossible baseline or treated risk; harm is an NNH (register C086, C030)', () => {
  const src = read('IPD-Meta-Pro/ipd-meta-pro.html');
  const s = src.indexOf('const measure = this.effectMeasureName(config);'); assert.ok(s > 0);
  const e = src.indexOf('return {', s); assert.ok(e > s && e - s < 4000);
  const f = new Function('effect', 'config', 'patientData', src.slice(s, e) + '; return { nnt, nntExact, nntKind, nntNote };');
  const go = (m, effect, p0, outcomeType = 'binary') => f.call({ effectMeasureName: () => m }, effect, { outcomeType }, { baselineRisk: p0 });
  for (const p0 of [0, 1, 1.5, -0.2, NaN]) {
    const r = go('OR', 2, p0);
    assert.equal(r.nnt, null, `baseline ${p0}`); assert.match(r.nntNote, /baseline risk/);
  }
  let r = go('RR', 3, 0.5); assert.equal(r.nnt, null); assert.match(r.nntNote, /outside 0 to 100%/);       // 150%
  r = go('RD', -0.3, 0.2); assert.equal(r.nnt, null); assert.match(r.nntNote, /outside 0 to 100%/);         // -10%
  r = go('OR', 2, 0.2); assert.equal(r.nntKind, 'NNH'); near(r.nntExact, 1 / (2 * 0.2 / (0.8 + 0.4) - 0.2)); assert.equal(r.nnt, 8);
  r = go('OR', 0.5, 0.2); assert.equal(r.nntKind, 'NNT'); near(r.nntExact, 1 / (0.2 - 0.1 / 0.9)); assert.equal(r.nnt, 12);
  r = go('HR', 3, 0.5, 'survival'); assert.equal(r.nntKind, 'NNH'); near(r.nntExact, 1 / (1 - 0.125 - 0.5)); assert.equal(r.nnt, 3);
  r = go('RR', 1, 0.3); assert.equal(r.nnt, null); assert.match(r.nntNote, /does not change/);
});

test('nma-pro-v2 equivalence test: a ratio margin is symmetric on the log scale (register C013, C014)', () => {
  const html = read('nma-pro-v2/nma-pro-v8.0.html');
  const c = { Math }; vm.createContext(c);
  vm.runInContext(read('shared/upper-tail.js'), c);
  vm.runInContext('const MainRNG={random:Math.random};' + block(html, 'const Stats=') + ';function getCritVal(l){return 1.6448536269514722}' +
    ';var AppState={effectMeasure:"OR",confLevel:0.95,midThreshold:0.2,direction:"lower"};' + block(html, 'const EquivalenceNMA=') + ';globalThis.E=EquivalenceNMA;', c);
  const one = est => { c.R = { reference: 'A', treatments: ['A', 'B'], effects: { effects: { B: { estimate: est, se: 0.03, pValue: 0.5 } } } }; return vm.runInContext('E.analyze(R).comparisons[0]', c); };
  // ratios 1.1 and 1/1.1 are equally far from 1; margin 1.2 means 1/1.2 to 1.2
  const up = one(Math.log(1.1)), down = one(-Math.log(1.1));
  assert.equal(up.equivalent, true); assert.equal(down.equivalent, true);
  near(up.pEquiv ?? up.pTOST ?? 0, down.pEquiv ?? down.pTOST ?? 0, 1e-12);
  // just outside either bound: not equivalent on both sides alike
  assert.equal(one(Math.log(1.25)).equivalent, false); assert.equal(one(-Math.log(1.25)).equivalent, false);
});

test('Rhat: the convergence rule in the code is the rule stated to the user (register C097)', () => {
  const ipd = read('IPD-Meta-Pro/ipd-meta-pro.html');
  const rules = [...ipd.matchAll(/\br-?hat\s*<\s*(1\.\d+)/gi)].map(m => m[1]);
  assert.ok(rules.length >= 3); assert.deepEqual([...new Set(rules)], ['1.1']);
  assert.match(ipd, /R-hat &lt; 1\.1/); assert.match(ipd, /Chains have converged \(R-hat < 1\.1\)/);

  const hta = read('HTA/src/engine/nma.js');
  assert.match(hta, /converged:\s*rhat < 1\.1,/);
  // labels run in order and "acceptable" ends exactly where "converged" ends
  assert.match(hta, /rhat < 1\.01 \? 'Excellent convergence'[\s\S]{0,80}rhat < 1\.05 \? 'Good convergence'[\s\S]{0,80}rhat < 1\.1 \? 'Acceptable convergence'[\s\S]{0,80}rhat < 1\.2 \? 'Potential convergence issues'/);

  const nma = read('nma-pro-v2/nma-pro-v8.0.html');
  assert.match(nma, /RHAT_THRESHOLD:1\.1,/);
  assert.match(nma, /const converged=rhatCriterion<NMA_CONSTANTS\.RHAT_THRESHOLD/);
  assert.match(nma, /MCMC converged \(max split R\^ < \$\{NMA_CONSTANTS\.RHAT_THRESHOLD\}/);   // the message prints the constant the rule uses
  assert.match(nma, /Values >1\.1 suggest chains have not mixed well/);
});
