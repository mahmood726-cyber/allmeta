// invalid-n.test.cjs: the page must refuse a sample size that is not a whole number >= 2.
//   node --test median-to-mean/tests/invalid-n.test.cjs
// E13 (KNOWN_BUGS): ported from the P24 validation archive, fix/0001-median-to-mean-failing-test-invalid-
// sample-size-must.patch (written before the fix; 19 of its 21 checks failed on the page at 1cb3f84, allmeta
// v1.8.0). The fix reached main in PR #506 but this test did not, so nothing guarded the refusal. The cases and
// assertions are the archived ones; only the driver changed, to the shared page-harness.cjs, because the page now
// loads workflow.js and the archive's stand-alone DOM stub no longer runs it.
// Before the fix, n = 0, -5, 1.5, 0.2, 1 or blank produced displayed and exported "estimates" (e.g. SD 0.000 for
// n = 0) although the Wan/Shi formulas are undefined there (R: qnorm(p) is NaN for p < 0).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {page} = require('./page-harness.cjs');

for (const scenario of ['C1', 'C2', 'C3']) for (const n of ['0', '-5', '1.5', '0.2', '1', '']) {
  test(`${scenario} n=${JSON.stringify(n)} is refused`, () => {
    const p = page(); p.set({scenario, n});
    const last = p.ctx.__almLastM2M();
    assert.equal(p.document.getElementById('results-body').children.length, 0, 'result rows displayed');
    assert.equal(last.refused, true, 'export not marked refused');
    assert.equal(last.estimates.length, 0, 'estimates exported');
    assert.match(p.document.getElementById('warn-slot').innerHTML, /whole number/, 'no input-check message');
  });
}

test('valid n = 50 still estimates (C1: 3 rows, Wan mean 5.1)', () => {
  const p = page(); p.set({scenario: 'C1', n: '50'});
  const last = p.ctx.__almLastM2M();
  assert.equal(p.document.getElementById('results-body').children.length, 3);
  assert.notEqual(last.refused, true);
  assert.ok(Math.abs(last.estimates[0].mean - (2.1 + 7 + 9.6 + 12.2 + 9.9) / 8) < 1e-12);
});

test('valid n = 2 estimates with the small-n warning', () => {
  const p = page(); p.set({scenario: 'C2', n: '2'});
  assert.equal(p.document.getElementById('results-body').children.length, 2);
  assert.match(p.document.getElementById('warn-slot').innerHTML, /very small/);
});

test('normal quantile is NaN outside [0, 1] (as R qnorm)', () => {
  const p = page();
  assert.ok(Number.isNaN(p.ctx.__almM2M('C2', 0.2, 1, NaN, 5, NaN, 9).wan.sd));
});

// The pure-compute hook window.__almM2M (used by the R-parity specs and any script) is a route too: it returned the
// Wan/Luo mean for n = 0 or 1 (and a negative SD for 0 < n < 1), although the page refuses those. It must refuse the
// same inputs: every number NaN and refused:true.
for (const scenario of ['C1', 'C2', 'C3']) for (const n of [-1, 0, 0.5, 1, 1.5, NaN, Infinity, 2 ** 53]) {
  test(`__almM2M ${scenario} n=${n} refuses (no mean, no SD)`, () => {
    const p = page();
    const r = p.ctx.__almM2M(scenario, n, 1, 2, 3, 4, 5);
    assert.equal(r.refused, true);
    for (const v of [r.wan.mean, r.wan.sd, r.luoMean, r.shiSD]) assert.ok(Number.isNaN(v), 'number returned: ' + v);
  });
}
for (const scenario of ['C1', 'C2', 'C3']) test(`__almM2M ${scenario} n=2 still estimates`, () => {
  const p = page();
  const r = p.ctx.__almM2M(scenario, 2, 1, 2, 3, 4, 5);
  assert.notEqual(r.refused, true);
  assert.ok(Number.isFinite(r.wan.mean) && Number.isFinite(r.wan.sd));
});
