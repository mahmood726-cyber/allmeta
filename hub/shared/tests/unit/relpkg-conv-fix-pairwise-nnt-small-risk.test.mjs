// Pairwise Pro and Truthcert1, "Clinical Translation" card: the number needed to treat was shown as infinity
// whenever the absolute risk reduction was 0.1 percentage points or less. That cut-off is a fixed number in units
// of risk, so for a rare outcome a real effect was reported as "NNT: ∞":
//   control event rate 0.2%, odds ratio 0.6  ->  ARR 0.0799 points, NNT 1,252 (shown: ∞)
//   control event rate 0.1%, risk ratio 0.5  ->  ARR 0.05 points,   NNT 2,000 (shown: ∞)
// Only "no change in risk" has no NNT. (Neighbour of row 232 of related_packages_register.csv, NNT at no effect:
// compute.es returns -1.8e16 there; these pages correctly give infinity at exactly no effect, but the cut-off was too wide.)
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
  vm.runInContext('function pnorm(x){return 0.5}' + fnSrc(read(file), 'clinicalTranslation'), c);
  return (effect, cer, measure) => { c.a = [effect, cer, measure]; return vm.runInContext('clinicalTranslation(a[0], 0.1, a[1], a[2])', c); };
}

for (const file of ['Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', 'Truthcert1/TruthCert-PairwisePro-v1.0-production.html']) {
  const app = file.split('/')[0];
  test(`${app}: a rare outcome with a real effect has a finite NNT`, () => {
    const ct = load(file);
    // OR 0.6 at a control event rate of 0.2%: RR = OR / (1 - p0 + p0 OR), ARR = p0 (1 - RR)
    const rr = 0.6 / (1 - 0.002 + 0.002 * 0.6), arr = 0.002 * (1 - rr);
    let r = ct(Math.log(0.6), 0.002, 'OR');
    assert.ok(Math.abs(r.absoluteRiskReduction - arr) < 1e-15);
    assert.equal(r.nnt, Math.round(1 / arr)); assert.equal(r.nnt, 1252);            // 1 / 0.00079904 = 1251.5
    // RR 0.5 at 0.1%: ARR 0.0005, NNT 2000
    r = ct(Math.log(0.5), 0.001, 'RR'); assert.equal(r.nnt, 2000);
    // a risk difference of -0.0005 entered directly
    r = ct(-0.0005, 0.2, 'RD'); assert.equal(r.nnt, 2000);
    // harm in a rare outcome: RR 2 at 0.05%: the risk rises by 0.0005
    r = ct(Math.log(2), 0.0005, 'RR'); assert.equal(r.nnt, 2000);
  });
  test(`${app}: exactly no change in risk still has no NNT; ordinary cases are unchanged`, () => {
    const ct = load(file);
    assert.equal(ct(0, 0.2, 'RR').nnt, Infinity);
    assert.equal(ct(0, 0.002, 'OR').nnt, Infinity);
    assert.equal(ct(0, 0.2, 'RD').nnt, Infinity);
    assert.equal(ct(Math.log(0.7), 0.2, 'RR').nnt, 17);          // ARR 0.06, 1 / 0.06 = 16.67
    assert.equal(ct(Math.log(0.5), 0.2, 'OR').nnt, 11);          // treated risk 0.1 / 0.9, ARR 0.0889, 11.25
    assert.equal(ct(-0.05, 0.2, 'RD').nnt, 20);
  });
}

// ---- second review (reviewer B): the same pages have a SECOND "Clinical Translation" card, filled by
// computeClinical() (button "Compute Clinical"), and it kept the 0.001 cut-off. With OR 0.6 at a control event rate
// of 0.2% one card said NNT 1252 and the other showed no NNT and "An NNT needs a binary outcome (OR, RR or RD) and
// a control event rate", although both had been given. The -dist, -min and -fast builds of Pairwise Pro have the
// same cut-off in both functions (and multiplied the Zhang-Yu risk ratio by an extra (1 - CER)).
function runComputeClinical(file, theta, se, measure, cer) {
  const box = { innerHTML: '' }, toasts = [];
  const c = vm.createContext({
    Math, console: { log() {}, error() {} }, event: undefined,
    AppState: { results: { pooled: { theta, se }, measure } },
    document: { getElementById: id => id === 'clinicalCER' ? { value: String(cer) } : id === 'clinical-results' ? box : null },
    showToast: (m, k) => toasts.push(k + ': ' + m),
    pnorm: () => 0.5,
  });
  // the bundle and Truthcert1 take the direction of benefit from the page (default: fewer events are better); the older builds do not
  const src = read(file), dir = /function\s+resultHigherIsBetter\s*\(/.test(src) ? fnSrc(src, 'resultHigherIsBetter') + '\n' : '';
  vm.runInContext(dir + fnSrc(src, 'computeClinical') + '\ncomputeClinical();', c);
  assert.deepEqual(toasts, ['success: Clinical translation complete']);
  const m = /stat-card__label">(NN[TH] \((?:benefit|harm)\))<\/div>\s*<div class="stat-card__value">([^<]+)</.exec(box.innerHTML);
  return { label: m ? m[1] : null, nnt: m ? m[2] : null, html: box.innerHTML };
}
const FALSE_SENTENCE = 'An NNT needs a binary outcome';
const BUILDS = ['Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', 'Truthcert1/TruthCert-PairwisePro-v1.0-production.html',
  'Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html', 'Pairwiseai/TruthCert-PairwisePro-v1.0-min.html', 'Pairwiseai/TruthCert-PairwisePro-v1.0-fast.html'];
for (const file of BUILDS) {
  const name = file.split('/').pop();
  test(`${name}: "Compute Clinical" card gives the NNT of a rare outcome (was: no NNT and a false "needs a control event rate")`, () => {
    // OR 0.6 at 0.2%: RR = 0.6 / (1 - 0.002 + 0.002 x 0.6) = 0.600480..., ARR = 0.002 (1 - RR) = 0.00079904, NNT = 1251.5
    const rr = 0.6 / (1 - 0.002 + 0.002 * 0.6), arr = 0.002 * (1 - rr);
    let r = runComputeClinical(file, Math.log(0.6), 0.1, 'OR', 0.002);
    assert.equal(r.label, 'NNT (benefit)'); assert.equal(r.nnt, (1 / arr).toFixed(1)); assert.equal(r.nnt, '1251.5');
    assert.ok(!r.html.includes(FALSE_SENTENCE));
    // RR 0.5 at 0.1%: ARR 0.0005, NNT 2000
    r = runComputeClinical(file, Math.log(0.5), 0.1, 'RR', 0.001);
    assert.equal(r.label, 'NNT (benefit)'); assert.equal(r.nnt, '2000.0');
    // RR 2 at 0.05%: the risk rises by 0.0005, NNH 2000
    r = runComputeClinical(file, Math.log(2), 0.1, 'RR', 0.0005);
    assert.equal(r.label, 'NNH (harm)'); assert.equal(r.nnt, '2000.0');
    // risk difference -0.0005 entered directly
    r = runComputeClinical(file, -0.0005, 0.0002, 'RD', 0.2);
    assert.equal(r.label, 'NNT (benefit)'); assert.equal(r.nnt, '2000.0');
  });
  test(`${name}: "Compute Clinical" card: ordinary cases, and no NNT at exactly no effect`, () => {
    // OR 0.5 at 20%: RR = 0.5 / 0.9 = 0.5556, ARR = 0.2 x 0.4444 = 0.08889, NNT 11.25 (11.3 with one decimal)
    let r = runComputeClinical(file, Math.log(0.5), 0.1, 'OR', 0.2);
    assert.equal(r.nnt, (1 / (0.2 * (1 - 0.5 / 0.9))).toFixed(1)); assert.equal(r.nnt, '11.3');
    r = runComputeClinical(file, Math.log(0.7), 0.1, 'RR', 0.2); assert.equal(r.nnt, '16.7');   // 1 / 0.06
    r = runComputeClinical(file, -0.05, 0.01, 'RD', 0.2); assert.equal(r.nnt, '20.0');
    for (const m of ['OR', 'RR', 'RD']) { const z = runComputeClinical(file, 0, 0.1, m, 0.2); assert.equal(z.nnt, null); assert.ok(!z.html.includes(FALSE_SENTENCE)); }
    assert.equal(runComputeClinical(file, 0.3, 0.1, 'SMD', 0.2).nnt, null);                     // not a binary measure
  });
}
// The "Translate" card of the three older builds: clinicalTranslation(effect, se, cer) reads the estimate as a log odds ratio.
for (const file of BUILDS.slice(2)) {
  const name = file.split('/').pop();
  test(`${name}: "Translate" card gives the NNT of a rare outcome, with the Zhang-Yu risk ratio`, () => {
    const c = vm.createContext({ Math });
    vm.runInContext('function pnorm(x){return 0.5}' + fnSrc(read(file), 'clinicalTranslation'), c);
    const ct = (effect, cer) => { c.a = [effect, cer]; return vm.runInContext('clinicalTranslation(a[0], 0.1, a[1])', c); };
    assert.equal(ct(Math.log(0.6), 0.002).nnt, 1252);                 // 1251.5
    assert.equal(ct(Math.log(0.5), 0.2).nnt, 11);                     // 11.25 (was 9: the extra (1 - CER) factor)
    assert.ok(Math.abs(ct(Math.log(0.5), 0.2).riskRatio - 0.5 / 0.9) < 1e-12);
    assert.equal(ct(0, 0.2).nnt, Infinity);
    assert.equal(ct(0, 0.002).nnt, Infinity);
  });
}
