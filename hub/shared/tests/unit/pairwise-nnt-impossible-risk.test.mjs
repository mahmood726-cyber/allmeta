// Pairwise Pro (Pairwiseai bundle) Clinical tab NNT table, and the "Clinical Translation" card of the bundle and of
// Truthcert1: no NNT where the inputs describe no possible risk.
// Before the fix: a pooled RR of 2.5 gave "Treatment Risk 125.00%, ARR -75.00%, NNH 2" at a 50% baseline risk; a
// pooled HR was applied as if it were a risk ratio (HR 3 at 50%: 150%), although the page's own R export uses
// 1 - (1 - p0)^HR; a risk difference larger than the baseline risk was cut to a treated risk of 0%; and the Clinical
// Translation card accepted a control event rate of 1.5 (OR 2 -> "RR 0.80, ARR 30%, NNT 3") and printed harm as "NNT".
// Reference: risk_t = p0 RR; OR p0 / (1 - p0 + OR p0); 1 - (1 - p0)^HR (Altman & Andersen 1999); ARR = p0 - risk_t.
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
function load(file, names) {
  const src = read(file), c = { Math, isFinite, Number, String, Array, JSON };
  vm.createContext(c);
  vm.runInContext(read('shared/upper-tail.js') + ';function pnorm(x){return 1-AlmTail.pnormUpper(x)}', c);
  for (const n of names) vm.runInContext(fnSrc(src, n), c);
  return (code) => vm.runInContext(code, c);
}
const BUNDLE = 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
const near = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('bundle NNT table: a risk ratio that takes the treated risk above 100% gives no NNT at that baseline risk', () => {
  const run = load(BUNDLE, ['calculateNNT', 'calculateNNT_withCI', 'calculateNNT_range', 'computeNntRangeFromPooled']);
  const rows = run('computeNntRangeFromPooled({theta:Math.log(2.5),ci_lower:Math.log(1.8),ci_upper:Math.log(3.4)},"RR")');
  const at = p => rows.find(r => r.baseline_risk === p);
  assert.equal(at(0.5).type, 'Not estimable');
  assert.ok(!(at(0.5).treatment_risk > 1) && !isFinite(at(0.5).NNT) && at(0.5).NNT !== Infinity, JSON.stringify(at(0.5)));
  assert.match(at(0.5).not_estimable, /100%/);
  // RR 2.5 at 30%: the point is possible (75%) but the upper limit 3.4 is not (102%): NNH kept, no interval
  assert.equal(at(0.3).type, 'NNH'); near(at(0.3).treatment_risk, 0.75); assert.equal(at(0.3).NNT, 3);
  assert.equal(at(0.3).ci_lower, null); assert.equal(at(0.3).ci_upper, null); assert.match(at(0.3).ci_note, /limit/);
  // unchanged where everything is possible: RR 2.5 at 10% -> 25%, NNH ceil(1/0.15) = 7, limits ceil(1/0.24) = 5 to ceil(1/0.08) = 13
  assert.deepEqual([at(0.1).type, at(0.1).NNT, at(0.1).ci_lower, at(0.1).ci_upper], ['NNH', 7, 5, 13]);
  for (const r of rows) assert.ok(r.treatment_risk === undefined || (r.treatment_risk >= 0 && r.treatment_risk <= 1), JSON.stringify(r));
});

test('bundle NNT table: a hazard ratio uses 1 - (1 - p0)^HR, as the page\'s R export does, and never leaves 0 to 100%', () => {
  const run = load(BUNDLE, ['calculateNNT', 'calculateNNT_withCI', 'calculateNNT_range', 'computeNntRangeFromPooled']);
  const rows = run('computeNntRangeFromPooled({theta:Math.log(3),ci_lower:Math.log(2),ci_upper:Math.log(4.5)},"HR")');
  for (const r of rows) {
    const want = 1 - Math.pow(1 - r.baseline_risk, 3);
    near(r.treatment_risk, want); near(r.ARR, r.baseline_risk - want);
    assert.equal(r.type, 'NNH'); assert.equal(r.NNT, Math.ceil(1 / (want - r.baseline_risk) * (1 - 1e-12)));
  }
  const ben = run('computeNntRangeFromPooled({theta:Math.log(0.7),ci_lower:Math.log(0.6),ci_upper:Math.log(0.8)},"HR")').find(r => r.baseline_risk === 0.2);
  near(ben.treatment_risk, 1 - Math.pow(0.8, 0.7)); assert.equal(ben.type, 'NNT');
});

test('bundle NNT table: odds ratios are unchanged; a non-positive ratio or a baseline risk outside (0, 1) gives no NNT', () => {
  const run = load(BUNDLE, ['calculateNNT', 'calculateNNT_withCI']);
  const r = run('calculateNNT(2, 0.2, "OR")');
  near(r.treatment_risk, 1 / 3); assert.equal(r.type, 'NNH'); assert.equal(r.NNT, 8);
  const x = run('calculateNNT_withCI(0.8,{lower:0.6,upper:1.1},0.2,"OR")');
  assert.equal(x.ci_lower, null); assert.match(x.ci_interpretation, /15 \(NNT\) to ∞ to 64 \(NNH\)/);
  for (const call of ['calculateNNT(-2, 0.5, "OR")', 'calculateNNT(0, 0.5, "RR")', 'calculateNNT(2, 1.5, "OR")', 'calculateNNT(2, 0, "RR")', 'calculateNNT(NaN, 0.2, "OR")'])
    assert.equal(run(call).type, 'Not estimable', call);
});

test('bundle NNT table: a risk difference larger than the baseline risk gives no NNT there (it was cut to a treated risk of 0%)', () => {
  const run = load(BUNDLE, ['calculateNNT', 'calculateNNT_withCI', 'calculateNNT_range', 'computeNntRangeFromPooled']);
  const rows = run('computeNntRangeFromPooled({theta:-0.2},"RD","lower")');
  const at = p => rows.find(r => r.baseline_risk === p);
  for (const p of [0.01, 0.05, 0.1]) assert.equal(at(p).type, 'Not estimable', JSON.stringify(at(p)));
  for (const p of [0.3, 0.5]) { assert.equal(at(p).type, 'NNT'); assert.equal(at(p).NNT, 5); near(at(p).ARR, 0.2); }
  near(at(0.2).treatment_risk, 0); assert.equal(at(0.2).NNT, 5);
});

for (const file of [BUNDLE, 'Truthcert1/TruthCert-PairwisePro-v1.0-production.html']) {
  test(`${file.split('/')[0]} Clinical Translation: control event rate outside (0, 1) and impossible risks are not translated; harm is labelled NNH`, () => {
    const run = load(file, ['clinicalTranslation']);
    let r = run('clinicalTranslation(Math.log(2), 0.1, 1.5, "OR")');
    assert.equal(r.riskRatio, undefined); assert.equal(r.nnt, undefined); assert.ok(r.notComputed.some(s => /control event rate/i.test(s)));
    r = run('clinicalTranslation(Math.log(2), 0.1, 0, "RR")');
    assert.equal(r.nnt, undefined); assert.ok(r.notComputed.some(s => /control event rate/i.test(s)));
    r = run('clinicalTranslation(Math.log(6), 0.1, 0.2, "RR")');       // 0.2 x 6 = 120%
    assert.equal(r.nnt, undefined); assert.equal(r.absoluteRiskReduction, undefined); assert.ok(r.notComputed.some(s => /100%/.test(s)));
    r = run('clinicalTranslation(Math.log(3), 0.1, 0.3, "OR")');       // RR 1.875, ARR -0.2625, NNH 4
    near(r.riskRatio, 1.875); near(r.absoluteRiskReduction, -0.2625); assert.equal(r.nnt, 4); assert.equal(r.nntType, 'NNH');
    r = run('clinicalTranslation(Math.log(0.5), 0.1, 0.2, "RR")');     // ARR 0.10, NNT 10
    near(r.absoluteRiskReduction, 0.1); assert.equal(r.nnt, 10); assert.equal(r.nntType, 'NNT');
    r = run('clinicalTranslation(0.3, 0.1, 0.2, "RD")');               // treated risk higher: harm
    assert.equal(r.nntType, 'NNH'); assert.equal(r.nnt, 3);
    r = run('clinicalTranslation(1, 0.1, 0.2, "SMD")');                // two-group normal model: Phi(d / sqrt 2), U3 = Phi(d)
    near(r.probSuperiority, 0.7602499389065233, 1e-12); near(r.u3, 0.8413447460685429, 1e-12);
    assert.match(fnSrc(read(file), 'runClinicalTranslation'), /nntType/);   // the card prints the label
  });
}

test('bundle NNT: an NNT that is a whole number is not pushed up by rounding error', () => {
  const run = load(BUNDLE, ['calculateNNT', 'calculateNNT_withCI']);
  // RR 0.8 at 20%: ARR is exactly 0.04, NNT 25. Floating point gives 1 / 0.03999999999999998 = 25.00000000000001 (was 26)
  assert.equal(run('calculateNNT(0.8, 0.2, "RR").NNT'), 25);
  assert.equal(run('calculateNNT(0.75, 0.4, "RR").NNT'), 10);   // ARR 0.1 (was 11)
  assert.equal(run('calculateNNT(0.5, 0.2, "RR").NNT'), 10);
  assert.equal(run('calculateNNT(0.7, 0.2, "RR").NNT'), 17);    // 16.67 still rounds up
  const r = run('calculateNNT_withCI(0.7, {lower: 0.6, upper: 0.8}, 0.2, "RR")');
  assert.deepEqual([r.ci_lower, r.ci_upper], [13, 25]);
  // whole-number NNTs up to 20: baseline b, ARR 1/k (larger k loses more than rounding error in b - b RR itself)
  for (const b of [0.2, 0.25, 0.4, 0.5]) for (let k = 2; k <= 20; k++) { if (1 / k >= b) continue;
    assert.equal(run(`calculateNNT(${(b - 1 / k) / b}, ${b}, "RR").NNT`), k, `b ${b} k ${k}`); }
});

// Direction setting. Before the fix, "higher is better" turned RD +0.10 at a 20% baseline risk into a treated risk of
// 10%, and called every OR, RR or HR above 1 an NNH although more events were the benefit. By hand: risk_t = p0 + RD,
// p0 RR, or odds p0 / (1 - p0) x OR turned back into a risk; ARR = p0 - risk_t; NNT = 1 / |ARR|, rounded up.
for (const file of [BUNDLE, 'Pairwiseai/app.js']) test(`${file}: the direction setting changes NNT to NNH and nothing else`, () => {
  const run = load(file, ['calculateNNT', 'calculateNNT_withCI', 'calculateNNT_range', 'computeNntRangeFromPooled']);
  const row = (measure, theta, dir, p0 = 0.2) => run(`computeNntRangeFromPooled({theta:${theta}},"${measure}"${dir ? `,"${dir}"` : ''})`).find(r => r.baseline_risk === p0);
  // measure, pooled effect, treated risk and NNT at 20%; more events with treatment?
  for (const [m, theta, risk, nnt, more] of [['RD', 0.1, 0.3, 10, true], ['RD', -0.1, 0.1, 10, false], ['RD', 0.05, 0.25, 20, true],
    ['RR', Math.log(1.52), 0.304, 10, true], ['RR', Math.log(0.7), 0.14, 17, false], ['OR', Math.log(3), 3 / 7, 5, true], ['OR', Math.log(0.4), 1 / 11, 10, false]])
    for (const dir of ['lower', 'higher', undefined]) {
      const r = row(m, theta, dir), at = `${m} ${theta} ${dir}: ${JSON.stringify(r)}`;
      assert.ok(Math.abs(r.treatment_risk - risk) < 1e-12, at); assert.ok(Math.abs(r.ARR - (0.2 - risk)) < 1e-12, at); assert.ok(Math.abs(r.ARR_pct - 100 * r.ARR) < 1e-12, at);
      assert.equal(r.NNT, nnt, at); assert.equal(r.type, more === (dir === 'higher') ? 'NNT' : 'NNH', at);
    }
  for (const dir of ['lower', 'higher']) for (const m of ['RD', 'RR', 'OR']) { const r = row(m, 0, dir); assert.equal(r.type, 'None'); assert.equal(r.NNT, Infinity); }
  const ci = dir => run(`computeNntRangeFromPooled({theta:Math.log(1.52),ci_lower:Math.log(1.26),ci_upper:Math.log(1.95)},"RR","${dir}")`).find(r => r.baseline_risk === 0.2);
  assert.match(ci('higher').ci_interpretation, /^NNT: 10 \(95% CI: 6 to 20\)/); assert.match(ci('lower').ci_interpretation, /^NNH: 10 \(95% CI: 6 to 20\)/);
});

test('bundle NNT table: with "higher is better" a risk difference is refused only where the treated risk leaves 0 to 100%', () => {
  const run = load(BUNDLE, ['calculateNNT', 'calculateNNT_withCI', 'calculateNNT_range', 'computeNntRangeFromPooled']);
  const refused = theta => run(`computeNntRangeFromPooled({theta:${theta}},"RD","higher")`).filter(r => r.not_estimable).map(r => r.baseline_risk);
  assert.deepEqual([...refused(0.1)], []); assert.deepEqual([...refused(0.6)], [0.5]); assert.deepEqual([...refused(-0.15)], [0.01, 0.05, 0.1]);
});
