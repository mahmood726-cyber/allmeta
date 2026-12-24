// HTA page, Mathur-VanderWeele panel (shared/pubbias-sensitivity.js, svalue()): the S-value of the interval limit.
// Class P15 (method-specific: S-value "not possible" logic), found while checking the page against fault classes seen in
// publication-bias R packages (PublicationBias 2.4.0 register row 3: the worst-case interval feeds the "Not possible" decision).
//
// When no selection ratio up to the largest one searched (200) brings the lower interval limit to q, the page has to say
// either "above 200" (a larger ratio does it) or "not possible" (no ratio does). It decided this from the interval of the
// worst case (nonaffirmative studies only). That interval is not the limit of the corrected intervals:
//   - fixed-effects model with the small-sample correction: the corrected interval uses t with k - 1 df, the worst case z;
//   - robust model with one nonaffirmative study: the corrected interval shrinks onto the estimate, the worst case keeps
//     that study's own standard error.
// So the page said "not possible" where a ratio of 882 does it (R: pubbias_svalue gives 881.629683463314), and "above 200"
// where no ratio does. The decision is now taken from the corrected interval itself at much larger ratios.
//
// Reference: PublicationBias 2.4.0 sources run in webR (R 4.5.1), pubbias_svalue(yi, vi, q = 0, model_type = "fixed",
// favor_positive = TRUE)$stats$sval_ci = 881.629683463314; pubbias_meta ci_lower at ratio 200 = 0.0161283092440815,
// at 882 = -2.06565920074508e-06, at 1e8 = -0.00497757969238261. The second case is checked with the page's own
// corrected-interval function over ratios up to 1e10.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const P = require(path.join(root, 'shared/pubbias-sensitivity.js'));

// nine studies, one nonaffirmative group whose pooled estimate is 0.355
const Y1 = [0.4901, 0.4422, 0.326, 0.6992, 0.2398, 0.909, 0.5307, -0.1723, 0.397];
const V1 = [0.03515, 0.073059, 0.009921, 0.011075, 0.006636, 0.026769, 0.090368, 0.149239, 0.104705];
// four studies, a single nonaffirmative one (the third)
const Y2 = [0.2278, 0.372, 0.2615, 0.2602];
const V2 = [0.008636, 0.009471, 0.052854, 0.005779];

test('fixed model: the interval limit reaches 0 at a selection ratio of 882, so the answer at a maximum of 200 is "above 200", not "not possible"', () => {
  const base = { yi: Y1, vi: V1, modelType: 'fixed', favorPositive: true, q: 0 };
  // the corrected lower limit is above 0 at 200 and below 0 at 1000 (R: 0.01613 and, at 882, -2.1e-06)
  const lo = (eta) => P.meta({ ...base, selectionRatio: eta }).stats.ciLower;
  assert.ok(Math.abs(lo(200) - 0.0161283092440815) < 1e-12);
  assert.ok(lo(1000) < 0);
  const wide = P.svalue({ ...base, selectionRatioMax: 10000 });
  assert.equal(wide.ci.status, 'ok');
  assert.ok(Math.abs(wide.ci.value - 881.629683463314) < 1e-8, `S-value ${wide.ci.value}, R 881.629683463314`);
  const s = P.svalue(base);   // largest ratio 200, as on the page
  assert.equal(s.ci.status, 'above-max', `status is "${s.ci.status}"; a ratio of 882 moves the limit to 0`);
  assert.equal(s.ci.value, null);
  // mirrored data with the other favoured direction: the same answer
  const m = P.svalue({ ...base, yi: Y1.map((y) => -y), favorPositive: false });
  assert.equal(m.ci.status, 'above-max');
});

test('robust model, one nonaffirmative study: no selection ratio moves the interval limit to 0, so the answer is "not possible", not "above 200"', () => {
  const base = { yi: Y2, vi: V2, modelType: 'robust', favorPositive: true, q: 0 };
  // the corrected lower limit stays above 0 however large the ratio
  for (const eta of [1, 10, 200, 1e3, 1e4, 1e6, 1e8, 1e10]) {
    const lo = P.meta({ ...base, selectionRatio: eta }).stats.ciLower;
    assert.ok(lo > 0, `ratio ${eta}: lower limit ${lo}`);
  }
  const s = P.svalue(base);
  assert.equal(s.ci.status, 'not-possible', `status is "${s.ci.status}"`);
});

test('unchanged: an interval limit that is reached below the maximum, and one that the uncorrected interval already contains', () => {
  const a = P.svalue({ yi: Y1, vi: V1, modelType: 'fixed', favorPositive: true, q: 0.1 });
  assert.equal(a.ci.status, 'ok');
  const lo = P.meta({ yi: Y1, vi: V1, modelType: 'fixed', favorPositive: true, selectionRatio: a.ci.value }).stats.ciLower;
  assert.ok(Math.abs(lo - 0.1) < 1e-10);
  assert.ok(Math.abs(a.ci.value - 31.8195005025) < 1e-8);   // R prints 31.8
  const b = P.svalue({ yi: Y1, vi: V1, modelType: 'fixed', favorPositive: true, q: 0.4 });
  assert.equal(b.ci.status, 'already');
  // the estimate: its limit is the worst-case estimate (0.355), so 0 is out of reach and 0.4 is not
  assert.equal(P.svalue({ yi: Y1, vi: V1, modelType: 'fixed', favorPositive: true, q: 0 }).estimate.status, 'not-possible');
  assert.equal(P.svalue({ yi: Y1, vi: V1, modelType: 'fixed', favorPositive: true, q: 0.4 }).estimate.status, 'ok');
});
