// living-rob-pool: the alpha-spending boundary table against gsDesign 4.0.0 (R, Lan-DeMets O'Brien-Fleming, one-sided 0.025,
// the same information fractions: gsDesign(k=6, test.type=1, alpha=0.025, sfu=sfLDOF, timing=fr)$upper$bound).
// The page's default spends the TOTAL two-sided alpha (Lan-DeMets 1983); gsDesign / rpact / RTSA spend alpha/2 on each side.
// The convention is selectable on the page; this test pins both sets of numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/living-rob-pool.js');
const FR = [0.362, 0.480, 0.647, 0.765, 0.963, 1];
const GSDESIGN = [3.547, 3.048, 2.581, 2.378, 2.076, 2.100];   // gsDesign 4.0.0, printed to 3 dp
const TOTAL = [3.256, 2.859, 2.482, 2.334, 2.098, 2.139];      // page's table as dictated (fractions rounded to 3 dp), total two-sided convention
const REQ = 1000;
const series = FR.map((t, i) => { const I = t * REQ; return { date: '2022-0' + (i + 1) + '-01', mu: 0.5 / Math.sqrt(I), se: 1 / Math.sqrt(I) }; });
const bounds = o => M.sequentialOverlay(series, Object.assign({ requiredInfo: REQ }, o)).looks.map(l => l.boundary);

test('per-side convention reproduces gsDesign sfLDOF boundaries (3 dp)', () => {
  const b = bounds({ spendingConvention: 'per-side' });
  b.forEach((x, i) => assert.ok(Math.abs(x - GSDESIGN[i]) < 6e-4, `look ${i + 1}: ${x} vs ${GSDESIGN[i]}`));
});
test('default (total two-sided) boundaries unchanged and labelled', () => {
  const r = M.sequentialOverlay(series, { requiredInfo: REQ });
  r.looks.forEach((l, i) => assert.ok(Math.abs(l.boundary - TOTAL[i]) < 3e-3, `look ${i + 1}`));
  assert.equal(r.spending_convention, 'total');
  assert.equal(M.sequentialOverlay(series, { requiredInfo: REQ, spendingConvention: 'per-side' }).spending_convention, 'per-side');
});
test('the page offers the convention and passes it to the engine', () => {
  const html = readFileSync(new URL('../../../../living-rob-pool/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="f-spend"/);
  assert.match(html, /spendingConvention: document\.getElementById\("f-spend"\)\.value/);
  assert.match(html, /Per-side α\/2 \(gsDesign, rpact, RTSA\)/);
});
