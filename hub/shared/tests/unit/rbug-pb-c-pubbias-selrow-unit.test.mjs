// pubbias-tests main table, row "Selection model (Vevea-Hedges, ML)" (shared/selmodel.js): where the adjusted mean,
// the weight or the likelihood-ratio p-value depend on the unit of the effects, the page says so.
// Earlier decision: the row keeps its numbers (no silent rescaling); the page refits on standardised effects and shows
// a warning on the row and a note under the table when that fit differs.
// Round four (needs Mahmood's yes, it reverses that decision): fit() standardises internally, so the row is the better
// fit in every unit and the page's warning no longer appears for these data. The text below describes main before it.
//
// Fault class P1 (unit invariance), found while checking the page against fault classes seen in publication-bias R
// packages (weightr: a different fit after multiplying the effects by a constant). shared/selmodel.js searches with
// Nelder-Mead from a simplex with an absolute step (0.3 in the unit of the effects) and starts tau^2 at
// max(1e-6, tau^2). With effects in a smaller unit the search can end at tau^2 = 0 with a lower likelihood.
//
// 12 simulated studies (below). Per original unit:
//   as entered          mu 0.18759  delta2 100  LRT 2.1770  p 0.1401  tau^2 0.0162
//   effects, SEs x 0.1  mu 0.13658  delta2 100  LRT 1.9372  p 0.1640  tau^2 0
// Reference: the page's own selection-model panel (pubbias-tests/selmodel-panel.js, checked against metafor 4.8-0)
// gives mu 0.18759, LRT 2.1770, tau^2 0.0162 in both units; the pinned row values are main's.
// In 200 simulated data sets (k = 5 to 20) the row changed at the precision the page shows (3 decimals) in 13 with
// effects x 0.01, 5 with x 0.0001, 2 with x 0.1 and 1 each with x 10 and x 100.
// The check: selUnitCheck() fits the same studies divided by the median SE and flags a likelihood-ratio statistic
// different by more than 0.001 or a mean different by more than 1% of the median SE.
// PR #1614 (open) makes the SE of this engine unit-free; the SE is not shown in this row and this file does not test it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const P = require('../../../../pubbias-tests/selmodel-panel.js');
const page = loadPage('pubbias-tests/index.html', { shared: ['shared/ma-core.js', 'shared/selmodel.js'], pick: (s) => s.includes('window.__almPubBiasEngine = {') });
const E = page.ctx.__almPubBiasEngine, SM = page.ctx.AlmSelModel;

const yi = [0.2123, -0.0961, 0.8336, 0.4608, 0.801, -0.1904, -0.2452, -0.1302, 0.3787, 0.0879, 0.03, -0.328];
const vi = [0.012737, 0.145025, 0.191657, 0.195726, 0.229271, 0.047632, 0.22673, 0.10665, 0.079247, 0.035131, 0.009763, 0.096805];
const rows = (c) => yi.map((y, i) => ({ te: y * c, se: Math.sqrt(vi[i]) * c }));
const row = (c) => SM.fit(yi.map((y) => y * c), vi.map((v) => v * c * c), { steps: [0.025], method: 'REML' });   // the page's call
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, msg + ': ' + a + ' vs ' + b);

// Round four: shared/selmodel.js now standardises by the median SE inside fit(), so the row is the same in every unit
// and equals metafor selmodel (multi-start, 4.8-0): mu 0.187587645, SE 0.194110, tau^2 0.0162118, LRT 2.176956,
// p 0.140091. Old pinned x 0.1 row (mu 0.13658, LRT 1.9372, p 0.1640, tau^2 0) was the local maximum.
test('the row is the same in every unit and equals metafor', () => {
  for (const c of [1, 0.1, 0.01, 1e-4, 100]) {
    const b = row(c);
    near(b.mu / c, 0.187587645, 2e-6, 'mean x ' + c); near(b.LRT, 2.176956, 2e-5, 'LRT x ' + c); near(b.LRTp, 0.140091, 2e-6, 'p x ' + c);
    near(b.tau2 / c / c, 0.0162118, 2e-6, 'tau2 x ' + c); near(b.se / c, 0.19411, 2e-5, 'SE x ' + c);
  }
});

test('as entered the row agrees with the validated panel and with its standardised refit: no warning', () => {
  const a = row(1), p = P.fit(yi, vi, { type: 'stepfun', steps: [0.025] }), u = E.selUnitCheck(rows(1), a);
  near(a.mu, p.mu, 1e-4, 'row against panel'); near(a.LRT, p.LRT, 1e-4, 'LRT against panel');
  assert.equal(u.differs, false);
});

for (const c of [0.1, 0.01]) test('effects and SEs x ' + c + ': the page check finds no difference (the row is already the standardised fit)', () => {
  const b = row(c), u = E.selUnitCheck(rows(c), b);
  assert.equal(u.differs, false);
  near(u.mu / c, 0.18759, 5e-5, 'standardised mean per original unit'); near(u.LRT, 2.177, 5e-4, 'standardised LRT'); near(u.LRTp, 0.1401, 5e-4, 'standardised p');
  near(b.LRT, u.LRT, 1e-9, 'row equals its refit');
});

test('opts.standardise = false gives the old unit-dependent fit (kept for comparison)', () => {
  const b = SM.fit(yi.map((y) => y * 0.1), vi.map((v) => v * 0.01), { steps: [0.025], method: 'REML', standardise: false });
  near(b.mu / 0.1, 0.13658, 5e-5, 'old mean x 0.1'); near(b.LRT, 1.9372, 5e-4, 'old LRT x 0.1');
});

test('the standardised refit is the same in every unit', () => {
  const u1 = E.selUnitCheck(rows(1), row(1));
  for (const c of [0.1, 0.01, 1e-4, 100]) { const u = E.selUnitCheck(rows(c), row(c)); near(u.mu / c, u1.mu, 1e-7, 'mean x ' + c); near(u.LRT, u1.LRT, 1e-7, 'LRT x ' + c); }
});

test('the page: note line hidden by default, flag on the row and export field only when the refit differs', () => {
  const html = readFileSync(new URL('../../../../pubbias-tests/index.html', import.meta.url), 'utf8');
  assert.match(html, /<p id="sel-unit" class="hint" role="status" hidden/);
  assert.match(html, /selUnit && selUnit\.differs \? '<br><strong class="sel-unit-flag">depends on the unit of the effects/);
  assert.match(html, /if \(selUnit && selUnit\.differs\) _lastResults\.sel_unit_check = selUnit;/);
  assert.match(html, /<strong>agrees with metafor <code>selmodel<\/code> for &#956; and the LRT p \(169 corpus data sets\)/, 'the existing label is left as it is');
});

test('control: the validated panel gives the same fit in both units', () => {
  const p1 = P.fit(yi, vi, { type: 'stepfun', steps: [0.025] }), p2 = P.fit(yi.map((y) => y * 0.1), vi.map((v) => v * 0.01), { type: 'stepfun', steps: [0.025] });
  assert.ok(Math.abs(p1.mu - p2.mu / 0.1) < 1e-6 && Math.abs(p1.LRT - p2.LRT) < 1e-6);
});
