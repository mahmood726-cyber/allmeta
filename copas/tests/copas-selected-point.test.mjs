/**
 * copas-selected-point.test.mjs — the page shows which (gamma0, gamma1) pair its adjusted estimate comes from, the
 * publication probability the model gives there to the least and the most precise study, and an R script that prints
 * the page's result beside that of metasens::copas().
 *
 * Reference: the exported script itself, run on 27 Dec 2026 in R 4.5.1 (webR) with meta 8.3-0 and metasens 1.5-3 on
 * the page's own 10-study example. It printed
 *   page:     0.174980 (0.106053 to 0.243908), gamma -0.5664, 0.0811, p 0.3003
 *   metasens: 0.194493 (0.125565 to 0.263420), gamma -0.3746, 0.0854, p 0.2415
 *
 *   node --test copas/tests/copas-selected-point.test.mjs      (from the repo root)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const CC = require('../../shared/copas-core.js');
const ADV = require('../copas-advanced.js');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const TE = [0.25, 0.18, 0.40, 0.30, 0.12, 0.55, 0.22, 0.32, 0.45, 0.28];
const seTE = [0.08, 0.10, 0.15, 0.09, 0.07, 0.20, 0.08, 0.12, 0.17, 0.10];
const fit = extra => CC.copas({ TE, seTE, ...CC.metaforREML(TE, seTE), ngrid: 20, sign_rsb: 0.1, level_ma: 0.95, ...extra });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

test('the estimate is unchanged, and the fit carries the pair it comes from', () => {
  const f = fit();
  near(f.TE_adjust, 0.174980, 1e-6, 'adjusted estimate');
  near(f.lower_adjust, 0.106053, 1e-6, 'lower limit');
  near(f.upper_adjust, 0.243908, 1e-6, 'upper limit');
  assert.ok(f.selected_point, 'selected_point missing');
  near(f.selected_point.gamma0, -0.5664, 5e-5, 'gamma0');
  near(f.selected_point.gamma1, 0.0811, 5e-5, 'gamma1');
  // The most precise study is published with probability 0.723 here, not "near-always".
  near(f.selected_point.publprob_seTE_min, 0.723, 5e-4, 'probability of the most precise study');
  near(f.selected_point.publprob_seTE_max, f.publprob[f.sel_adj - 1], 0, 'probability of the least precise study');
});

test('the single start of metasens carries its own pair', () => {
  const s = fit().single_start;
  near(s.TE_adjust, 0.194493, 1e-6, 'one-start estimate');
  near(s.selected_point.gamma0, -0.3746, 5e-5, 'one-start gamma0');
  near(s.selected_point.gamma1, 0.0854, 5e-5, 'one-start gamma1');
});

test('no pair when the adjusted estimate is withheld', () => {
  const y = [0.5, 0.3, 0.8, 0.1, 0.6, 0.45, 0.35, 0.55], se = [0.15, 0.2, 0.1, 0.25, 0.12, 0.18, 0.22, 0.14];
  const f = CC.copas({ TE: y, seTE: se, ...CC.metaforREML(y, se), ngrid: 20, sign_rsb: 0.1, level_ma: 0.95 });
  assert.equal(f.sel_adj, null);
  assert.equal(f.selected_point, null);
});

test('the page shows the pair, both probabilities and the sensitivity note', () => {
  assert.match(html, /Selected point of the selection model/);
  assert.match(html, /publprob_seTE_min\.toFixed\(3\)/);
  assert.match(html, /Note: sensitive to the starting values/);
  assert.doesNotMatch(html, /near-always-published/);
});

test('the R script adds the second start, and the start at tau = 0 only when it is on', () => {
  const snap = { TE, seTE, labels: TE.map((_, i) => String(i + 1)), method_tau: 'REML', ngrid: 20, level_ma: 0.95,
    sign_rsb: 0.1, settings: {}, shown: { te: NaN } };
  const off = ADV.rScript(snap), on = ADV.rScript({ ...snap, tau0_start: true });
  for (const s of [off, on]) {
    assert.match(s, /fit <- metasens::copas\(m, ngrid = 20, level\.ma = 0\.95, sign\.rsb = 0\.1\)/);
    assert.match(s, /keep_better\(i, c\(fit\$TE\.slope\[i\], fit\$rho\.slope\[i\], fit\$tau\.slope\[i\], 0\)\)/);
    assert.match(s, /show\("Result shown on the page/);
    assert.match(s, /show\("Recalculated in R with the page's extra start"/);
    assert.match(s, /show\("metasens::copas\(\) with these settings \(one start\)"/);
    assert.equal((s.match(/\{/g) || []).length, (s.match(/\}/g) || []).length);
  }
  assert.doesNotMatch(off, /start at tau = 0/);
  assert.match(on, /start at tau = 0/);
});

// Found in the second check of 27 Dec 2026: on these eight studies the page's search from the second start stops at
// p 0.946 at the fourth point and R's own search gets to 0.469, so R selects another point (0.250307, not 0.260105).
test('the R script carries the result shown on the page, so R cannot print another one under that name', () => {
  const y = [0.25, 0.255, 0.108, 0.725, 0.065, 0.817, 0.354, 0.428];
  const se = [0.067, 0.183, 0.382, 0.326, 0.145, 0.411, 0.2, 0.136];
  const base = { TE: y, seTE: se, ngrid: 20, level_ma: 0.95, sign_rsb: 0.5 };
  const f = CC.copas({ ...base, ...CC.metaforREML(y, se) });
  near(f.TE_adjust, 0.260105, 1e-6, 'estimate on the page');
  const snap = { ...base, labels: y.map((_, i) => String(i)), method_tau: 'REML', settings: {} };
  const s = ADV.rScript({ ...snap, shown: { te: f.TE_adjust, se: f.seTE_adjust, lower: f.lower_adjust, upper: f.upper_adjust,
    gamma0: f.selected_point.gamma0, gamma1: f.selected_point.gamma1, pval: f.pval_rsb_adj } });
  assert.ok(s.includes(`page <- list(te = ${f.TE_adjust}, se = ${f.seTE_adjust},`), s);
  assert.match(s, /show\("Result shown on the page \(copied from the page\)", page\)/);
  assert.match(s, /R's search ended at another point than the page's search/);
  assert.match(ADV.rScript({ ...snap, shown: { te: NaN } }), /page <- list\(te = NA_real_/);
  assert.throws(() => ADV.rScript(snap), /displayed result is missing/);
});

// Codex, 27 Dec 2026: on such data the page says "no selection-adjusted estimate" and shows the estimate at no
// selection under its own label, but the script printed that number as "adjusted estimate".
test('the R script does not call the estimate at no selection an adjusted estimate', () => {
  const y = [0.31, 0.31, 0.28], se = [0.28, 0.23, 0.24];
  const base = { TE: y, seTE: se, ngrid: 20, level_ma: 0.95, sign_rsb: 0.1 };
  const f = CC.copas({ ...base, ...CC.metaforREML(y, se) });
  assert.equal(f.warning, 'orthogonal-line.empty');
  near(f.TE_adjust, 0.299375, 1e-6, 'estimate at no selection');
  const shown = { te: f.TE_adjust, se: f.seTE_adjust, lower: f.lower_adjust, upper: f.upper_adjust, line_empty: true };
  const snap = { ...base, labels: ['a', 'b', 'c'], method_tau: 'REML', settings: {} };
  const s = ADV.rScript({ ...snap, shown });
  assert.match(s, /line_empty = TRUE\)/);
  assert.match(s, /line_empty <- length\(fit\$TE\.slope\) == 1/);
  assert.match(s, /no selection-adjusted estimate: the approximate orthogonal line is the no-selection point alone/);
  assert.match(s, /if \(r\$line_empty\) "estimate at no selection \(TE\.adjust of metasens\)" else "adjusted estimate"/);
  assert.match(ADV.rScript({ ...snap, shown: { ...shown, line_empty: false } }), /line_empty = FALSE\)/);
  assert.match(html, /line_empty: fit\.warning === 'orthogonal-line\.empty'/);
});
