// Pairwise Pro (Pairwiseai bundle), Clinical tab NNT table with "Higher is better".
// Before the fix a pooled risk difference of +0.10 at a baseline risk of 20% gave a treated risk of 10% (it is 30%),
// and for OR and RR the extra responders of a better treatment were labelled "NNH".
// Reference: treated risk = p0 + RD; p0 RR; OR p0 / (1 - p0 + OR p0). The direction setting changes only the label.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../../../../Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', import.meta.url), 'utf8');
const from = src.indexOf('function calculateNNT('), to = src.indexOf('function predictionInterval_Noma(');
const rangeStart = src.indexOf('function computeNntRangeFromPooled('), rangeEnd = src.indexOf('function renderPairwisePoolingSummaryCard(');
const helper = src.indexOf('function nntRowsHigherBetter(');
assert.ok(from > 0 && to > from && rangeStart > 0 && rangeEnd > rangeStart);
const ctx = vm.createContext({});
vm.runInContext(src.slice(from, to) + src.slice(helper > 0 ? helper : rangeStart, rangeEnd), ctx);
const rows = (theta, lo, hi, measure, direction) => JSON.parse(vm.runInContext(
  `JSON.stringify(computeNntRangeFromPooled({theta:${theta},ci_lower:${lo},ci_upper:${hi}},"${measure}","${direction}"))`, ctx));
const at = (r, p) => r.find(x => x.baseline_risk === p);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} vs ${b}`);

test('risk difference: the treated risk is baseline + RD whichever direction is better', () => {
  for (const [rd, higherType] of [[0.1, 'NNT'], [-0.1, 'NNH']]) for (const dir of ['lower', 'higher']) {
    const r = at(rows(rd, rd - 0.05, rd + 0.05, 'RD', dir), 0.2);
    near(r.treatment_risk, 0.2 + rd);
    near(r.ARR, -rd);
    assert.equal(r.type, dir === 'higher' ? higherType : (higherType === 'NNT' ? 'NNH' : 'NNT'));
  }
});

test('OR and RR: more responders are a benefit when higher is better, a harm when lower is better', () => {
  for (const m of ['OR', 'RR']) {
    const args = [Math.log(1.5), Math.log(1.2), Math.log(1.8), m];
    const hi = at(rows(...args, 'higher'), 0.2), lo = at(rows(...args, 'lower'), 0.2);
    near(hi.treatment_risk, m === 'RR' ? 0.3 : 0.3 / 1.1);
    assert.equal(hi.treatment_risk, lo.treatment_risk);
    assert.equal(hi.NNT, lo.NNT);
    assert.equal(hi.type, 'NNT'); assert.equal(lo.type, 'NNH');
    assert.match(hi.ci_interpretation, /^NNT: /);
    assert.equal(at(rows(Math.log(0.7), Math.log(0.5), Math.log(0.9), m, 'higher'), 0.2).type, 'NNH');
  }
});

test('interval across no effect: the two ends swap labels with the direction', () => {
  const a = [Math.log(1.1), Math.log(0.8), Math.log(1.5), 'RR'];
  assert.match(at(rows(...a, 'lower'), 0.2).ci_interpretation, /\(NNT\) to ∞ to \d+ \(NNH\)/);
  assert.match(at(rows(...a, 'higher'), 0.2).ci_interpretation, /\(NNH\) to ∞ to \d+ \(NNT\)/);
  assert.equal(at(rows(0, -0.1, 0.1, 'RD', 'higher'), 0.2).type, 'None');
});
