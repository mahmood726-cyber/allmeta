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
