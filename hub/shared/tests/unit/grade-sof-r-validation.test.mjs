// grade-sof: the Integrity panel's numbers against R (archived reference: grade-sof-r-validation.R -> .json;
// metafor 4.8.0, EValue 4.1.4 run from its CRAN source, R 4.5.1).
//  - Egger's test, 40 study sets (k 3-30, effects in units 0.01 to 100): intercept, SE, t, p against
//    lm(est/se ~ I(1/se)); t and p also equal metafor::regtest(model = "lm", predictor = "sei").
//  - E-values, 60 pooled results (RR, OR, HR, SMD): point and nearest-limit E-value against EValue.
// The engines are called exactly as shared/integrity-panel-v1.js calls them, and the panel's own printed
// verdicts are checked to the decimals it prints. Result: no fault.
// The rest of the page (effects, risks per 1000, GRADE ratings) is entered or loaded text: nothing to check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Egger = require('../../../../shared/egger.js');
const EValue = require('../../../../shared/evalue.js');
const Panel = require('../../../../shared/integrity-panel-v1.js');
const REF = JSON.parse(readFileSync(new URL('./grade-sof-r-validation.json', import.meta.url), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

test('grade-sof: reference holds 40 Egger sets and 60 E-value cases', () => {
  assert.equal(REF.egger.length, 40);
  assert.equal(REF.evalue.length, 60);
});

test('grade-sof integrity panel: Egger intercept, SE, t and p match lm() and metafor regtest', () => {
  let worst = 0;
  for (const c of REF.egger) {
    const r = Egger.eggerTest(c.y.map((y, i) => ({ y, se: c.se[i] })));
    assert.equal(r.k, c.k, c.name);
    assert.equal(r.df, c.k - 2, c.name);
    for (const [got, want, what] of [[r.intercept, c.intercept, 'intercept'], [r.se, c.se_int, 'SE'], [r.t, c.t, 't']]) {
      worst = Math.max(worst, rel(got, want));
      assert.ok(rel(got, want) <= 1e-9, `${c.name} ${what}: ${got} vs R ${want}`);
    }
    assert.ok(Math.abs(r.p - c.p) <= 1e-9 + 1e-6 * c.p, `${c.name} p: ${r.p} vs R ${c.p}`);
    // regtest tests the same hypothesis (sign convention aside)
    assert.ok(rel(Math.abs(r.t), Math.abs(c.regtest_t)) <= 1e-9, `${c.name} regtest t`);
    assert.ok(Math.abs(r.p - c.regtest_p) <= 1e-9 + 1e-6 * c.regtest_p, `${c.name} regtest p`);
    // the panel prints p to 3 and the intercept to 2 decimals
    const chk = Panel.eggerCheck(c.y.map((y, i) => ({ est: y, se: c.se[i] })));
    assert.ok(chk.verdict.includes('p=' + c.p.toFixed(3)), `${c.name} printed p: ${chk.verdict}`);
    assert.ok(chk.detail.includes('bias intercept ' + c.intercept.toFixed(2)), `${c.name} printed intercept: ${chk.detail}`);
    assert.equal(chk.status, c.p < 0.10 ? 'flag' : 'ok', c.name);
  }
  assert.ok(worst <= 1e-9);
});

test('grade-sof integrity panel: E-values match EValue (point and the limit nearer the null)', () => {
  let n = 0;
  for (const c of REF.evalue) {
    const ev = EValue.eValues(c.measure, c.point, c.lo, c.hi, {});
    assert.ok(rel(ev.point, c.e_point) <= 1e-12, `${c.measure} ${c.point} point: ${ev.point} vs EValue ${c.e_point}`);
    const want = c.e_lo !== null ? c.e_lo : c.e_hi;   // EValue reports the limit nearer the null; NA for the other
    assert.ok(want !== null);
    assert.ok(rel(ev.ci, want) <= 1e-12, `${c.measure} ${c.point} (${c.lo}, ${c.hi}) limit: ${ev.ci} vs EValue ${want}`);
    const chk = Panel.eValueCheck({ pointEstimate: c.point, ciLo: c.lo, ciHi: c.hi, measure: c.measure });
    assert.ok(chk.verdict.startsWith('E-value ' + c.e_point.toFixed(2) + ' (nearest-CI-bound ' + want.toFixed(2) + ')'), chk.verdict);
    n++;
  }
  assert.equal(n, 60);
});

test('grade-sof integrity panel: for an SMD the limit E-value differs from evalues.MD only by its 1.78 rounding of 0.91 x 1.96', () => {
  // evalues.MD(d, se) uses exp(0.91 d -/+ 1.78 se); the panel converts the limits it is given, exp(0.91 x limit).
  let worst = 0;
  for (const c of REF.evalue.filter(x => x.measure === 'SMD')) {
    const ev = EValue.eValues('SMD', c.point, c.lo, c.hi, {});
    assert.ok(rel(ev.point, c.md[0]) <= 1e-12);
    const md = c.md[1] !== null ? c.md[1] : c.md[2];
    worst = Math.max(worst, rel(ev.ci, md));
  }
  assert.ok(worst < 0.01, `largest relative difference ${worst}`);
});
