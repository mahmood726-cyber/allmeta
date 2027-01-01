// allmeta vs metaSEM 2.0 register, lane B, classes M2 / M4 / M1. TEST ONLY: red on main 0426cb1, no fix on this
// branch (possible overlap with open drafts #906 and #1540, which rework the Pairwiseai estimators; Truthcert1
// already carries the corrected version of the same functions and passes the same checks in the lane-B pins).
// Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html (the page the hub opens through Pairwiseai/main-screen.html):
//   "Run Meta-Regression" (window.runMetaRegression)
//     - a study with no year is given the year 2000 + its row number, a study with no sample size is given 100
//       per arm, and both stay in the regression with no message;
//     - the weights use the tau2 of the model without the moderator;
//     - "R2: x% of heterogeneity explained" is a weighted sum-of-squares ratio, not the fall in tau2.
//   metaRegression() (the automatic sample-size regression of the main analysis)
//     - residual tau2 is a moment estimate on Q computed with the null model's random-effects weights, so it is 0
//       and R2 is 100% whenever the moderator explains anything.
// Data: 30 simulated studies (lane-B set, seed 20261224), 8 with no moderator; year = 1990 + round(2x), n = round(100x).
// Reference on the 22 complete studies (hand GLS; null model on the same 22):
//   year, DL:  slope 0.048330 (SE 0.007280), tau2 0.020445, null tau2 0.078259, R2 73.9%
//   n, REML:   slope 0.00099042, tau2 0.023937, null tau2 0.101035, R2 76.31%, QE 56.963
// Run from hub/shared/tests/:  npx playwright test rbug-msem-b-pairwiseai-metareg.spec.mjs --reporter=list
import { test, expect } from '@playwright/test';

const D = [['S01', 1.1777, 0.128, 9.6], ['S02', -0.4737, 0.153, 1.7], ['S03', -0.7023, 0.125, null], ['S04', 0.7828, 0.108, 4.9], ['S05', 0.4744, 0.079, 3.8], ['S06', 1.655, 0.122, null],
  ['S07', 0.9098, 0.117, 9.5], ['S08', 0.545, 0.087, 4.1], ['S09', 0.6333, 0.111, 6], ['S10', 1.7586, 0.063, null], ['S11', 0.2529, 0.063, 1.2], ['S12', 0.9199, 0.146, 7.8],
  ['S13', 0.5635, 0.153, 7.4], ['S14', 2.2789, 0.091, null], ['S15', 0.3501, 0.104, 2.9], ['S16', 0.5006, 0.136, 8], ['S17', 0.7942, 0.131, 9.8], ['S18', 1.8793, 0.132, null],
  ['S19', 0.8422, 0.113, 7.2], ['S20', 0.507, 0.065, 3.6], ['S21', 0.6921, 0.159, 7.5], ['S22', 2.0737, 0.114, null], ['S23', 0.5697, 0.082, 6.3], ['S24', 0.3997, 0.148, 2.2],
  ['S25', 0.7154, 0.127, 5.1], ['S26', 2.1578, 0.105, null], ['S27', 0.6343, 0.063, 6.4], ['S28', 1.135, 0.088, 9.7], ['S29', -1.2738, 0.125, null], ['S30', 0.1817, 0.113, 3.8]];

async function open(page) {
  test.setTimeout(90_000);
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html');
  await page.waitForFunction(() => typeof window.runMetaRegression === 'function' && typeof metaRegression === 'function' && document.getElementById('metaregCovariateSelect') && document.getElementById('metaregResults'));
}
const panel = (page, rows, cov, tau2) => page.evaluate(([rows, cov, tau2]) => {
  const studies = rows.map((r) => { const s = { name: r[0], yi: r[1], vi: r[2] * r[2], sei: r[2] }; if (r[3] !== null) { s.year = 1990 + Math.round(2 * r[3]); s.n_t = Math.round(50 * r[3]); s.n_c = Math.round(50 * r[3]); } return s; });
  AppState.results = { studies, heterogeneity: { tau2 } };   // the main analysis' REML tau2 without a moderator: 0.6227 (30 studies), 0.1010 (22)
  document.getElementById('metaregCovariateSelect').value = cov;
  const box = document.getElementById('metaregResults'); box.innerHTML = '';
  window.runMetaRegression();
  return box.innerText.replace(/\s+/g, ' ');
}, [rows, cov, tau2]);

test('Run Meta-Regression: a study with no year, or no sample size, is not given an invented value', async ({ page }) => {
  await open(page);
  const year = await panel(page, D, 'year', 0.6227);
  expect(year, 'year: 8 studies have none').toMatch(/not run|not every study/i);
  const n = await panel(page, D, 'n_total', 0.6227);
  expect(n, 'sample size: 8 studies have none').toMatch(/not run|not every study/i);
});

test('Run Meta-Regression on the 22 complete studies: slope, SE and R2 are those of a meta-regression with its own residual tau2', async ({ page }) => {
  await open(page);
  const out = await panel(page, D.filter((r) => r[3] !== null), 'year', 0.1010);
  expect(out).toContain('Year 0.0483 0.0073');
  expect(out).toContain('R²: 73.9% of heterogeneity explained');
});

test('metaRegression(): R2 and residual tau2 against the REML null model on the same 22 studies, not 100% and 0', async ({ page }) => {
  await open(page);
  const a = await page.evaluate((rows) => { const r = metaRegression(rows.map((q) => q[1]), rows.map((q) => q[2] * q[2]), rows.map((q) => (q[3] === null ? NaN : Math.round(100 * q[3]))), 'Sample Size', 'REML');
    return { k: r.k, slope: r.slope, tau2: r.tau2_residual, R2: r.R2, QE: r.Q_E }; }, D);
  expect(a.k).toBe(22);
  expect(Math.abs(a.tau2 - 0.023937), 'residual tau2 ' + a.tau2).toBeLessThan(2e-6);
  expect(Math.abs(a.R2 - 76.31), 'R2 ' + a.R2).toBeLessThan(0.01);
  expect(Math.abs(a.QE - 56.963), 'QE ' + a.QE).toBeLessThan(1e-3);
  expect(Math.abs(a.slope - 0.00099042), 'slope ' + a.slope).toBeLessThan(2e-8);
});

// GENQ has no version for a covariate: the card says that REML was used. Truthcert1 always uses REML here.
for (const [file, chosen, used] of [['Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', 'SJ', 'SJ'], ['Pairwiseai/TruthCert-PairwisePro-v1.0-fast.html', 'SJ', 'SJ'],
  ['Pairwiseai/TruthCert-PairwisePro-v1.0-fast.html', 'GENQ', 'REML'], ['Truthcert1/TruthCert-PairwisePro-v1.0-production.html', 'SJ', 'REML']])
  test(`${file}, ${chosen}: the Meta-Regression card names the estimator of its residual tau2`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
    await page.goto('/' + file);
    await page.waitForFunction(() => typeof runFullAnalysis === 'function' && typeof loadDemoDataset === 'function' && typeof metaRegression === 'function');
    await page.evaluate(() => loadDemoDataset('METAREG_DOSE'));
    await page.locator('#tau2MethodSelect').selectOption(chosen);
    await page.locator('#runAnalysisBtn').click();
    await page.waitForFunction(() => AppState.results && AppState.results.studies);
    await page.evaluate(() => runFullAnalysis());
    await page.waitForFunction(() => AppState.results.metareg && AppState.results.metareg.available && document.getElementById('metaregPlot'));
    const r = await page.evaluate(() => { const m = AppState.results.metareg, c = document.getElementById('metaregPlot').closest('.card'); return { method: m.tau2_method, tau2: m.tau2_residual.toFixed(4), text: c.textContent.replace(/\s+/g, ' ') }; });
    expect(r.method).toBe(used);
    if (chosen === 'GENQ') expect(r.text).toContain('Residual tau2 by REML: the GENQ estimator has no version here');
    expect(r.text).toContain(`${r.tau2} τ² residual (${r.method})`);
  });
