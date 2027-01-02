// Test bench: faults registered for R package meta 9.0-0 (register rows 24, 25, 125), run against
// prediction-interval-ma (shared/pima.js, a port of R pimeta). In meta a Kenward-Roger adjustment is reported for
// three-level and user-weighted models although the classic interval is returned (rows 24, 25), and Kenward-Roger
// degrees of freedom are rounded to two decimals before subgroup intervals are computed (row 125). The page offers
// Kenward-Roger for the ordinary random-effects model only. Pins, on the tested inputs:
//   - its KR confidence interval and degrees of freedom equal meta 8.3-0 metagen(method.random.ci = "KR") (which is
//     right for this model), so the KR label is on a KR interval;
//   - the degrees of freedom are used unrounded;
//   - KR differs from the approximate (classic variance) interval of the same page.
// Reference: fixtures/meta-bench-D-heterogeneity-kenward-roger.json, made by meta-bench-D-heterogeneity-kenward-roger.R
// (22 data sets: the register data, the same without study 5, 20 random sets with 3 to 12 studies).
// The KR prediction interval is not compared: the page follows pimeta (Partlett and Riley: t on nu - 1 df), meta uses
// another convention.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../../shared/pima.js');
const F = JSON.parse(readFileSync(new URL('../fixtures/meta-bench-D-heterogeneity-kenward-roger.json', import.meta.url), 'utf8'));
const near = (a, b, what, tol) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);

test('rows 24, 25: the Kenward-Roger interval of the page is meta\'s Kenward-Roger interval, not the classic one (22 data sets)', () => {
  assert.equal(F.provenance.meta, '8.3.0'); assert.equal(F.cases.length, 22);
  let compared = 0, differs = 0;
  for (const c of F.cases) {
    const r = P.pima(c.y, c.se, { method: 'KR', tight: true }), apx = P.pima(c.y, c.se, { method: 'APX', tight: true }), tag = `k=${c.y.length}`;
    assert.equal(r.method, 'KR');
    near(r.tau2h, c.tau2, tag + ' REML tau2', 1e-8); near(r.muhat, c.mu, tag + ' estimate', 1e-8);
    near(r.nuc, c.kr[2], tag + ' KR df', 1e-6);                       // row 125: full precision, never rounded
    near(Math.sqrt(r.vmuhat), c.kr[3], tag + ' KR SE', 1e-7);
    // with df far below 1 the t quantile is astronomically large and the limits are not comparable numbers
    if (c.kr[2] >= 1) { near(r.lci, c.kr[0], tag + ' KR lower', 1e-6); near(r.uci, c.kr[1], tag + ' KR upper', 1e-6); compared++; }
    assert.equal(apx.nuc, c.y.length - 1);
    if (Math.abs(r.lci - apx.lci) > 1e-6) differs++;
    assert.ok(r.lci <= r.muhat && r.muhat <= r.uci);
  }
  assert.ok(compared >= 17, 'intervals compared: ' + compared);
  assert.ok(differs >= 20, 'KR is not the approximate interval under another name: differs in ' + differs + ' of 22');
});

test('row 125: the degrees of freedom are not rounded before use', () => {
  const c = F.cases[0], r = P.pima(c.y, c.se, { method: 'KR', tight: true });
  assert.ok(Math.abs(r.nuc - Number(r.nuc.toFixed(2))) > 1e-6, 'df carries more than two decimals: ' + r.nuc);
  assert.equal(r.nup, r.nuc - 1);
  // the interval is the one of the unrounded df: meta's limits (df 5.910019...) are met to 1e-9, which a df of 5.91 would miss
  near(r.lci, c.kr[0], 'lower', 1e-9); near(r.uci, c.kr[1], 'upper', 1e-9);
});
