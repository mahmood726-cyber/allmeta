import { test, expect } from '@playwright/test';

// k = 2, 3 (Mahmood 2026-10-31: where R fits, fit exactly as R does and warn visibly; where R fails, refuse and say why).
// Reference: R 4.6.0, mada 0.5.12 reitsma() (mvmeta 1.0.3), correction 0.5, correction.control "all". mada fits the
// k = 2, 3 cases below and warns "There are very few primary studies!" (checkdata, k < 5).
// A single study and a saturated meta-regression (as many coefficients per outcome as studies) are refused, as on
// main: mada still returns numbers there, but they are numerical residue (review of PR 222: AUC 0.622 against mada's
// 0.584 for one study; an FPR intercept SE of 1.0e7 for 3 studies with a 3-level covariate).
const APP = 'dta-sroc';
const ROWS = [[80, 12, 20, 138], [60, 14, 19, 105], [115, 22, 37, 205]];
async function run(page, rows, method = 'reml', cov = '') {
  await page.goto('/' + APP + '/index.html');
  await page.waitForFunction(a => !!window.AlmFeatures?.get(a)?.share, APP);
  const data = rows.map((r, i) => 'S' + (i + 1) + ', ' + r.join(', ')).join('\n');
  await page.evaluate(({ a, data, method, cov }) => { const b = AlmFeatures.get(a).share; b.set({ ...b.get(), data, method, cc: 'all', cov }); }, { a: APP, data, method, cov });
  return page.evaluate(() => window.__almResults());
}
const close = (a, b, tol) => expect(Math.abs(a - b) / Math.max(1, Math.abs(b)), a + ' vs ' + b).toBeLessThan(tol);
const T = 1e-6; // the existing mada tolerance of features-dta-sroc-edge.spec.mjs

async function smallKWarning(page, r, k) {
  const w = page.locator('#warn-banner');
  await expect(w).toBeVisible();
  await expect(w).toContainText('Only k = ' + k + ' stud');
  await expect(w).toContainText('There are very few primary studies!');
  await expect(w).toContainText('interpret with great caution');
  expect(r.errors.join(' ')).toContain('Only k = ' + k + ' stud');
  await expect(page.locator('#stats-wrap')).toContainText('Summary Se');
}

test('SMALLK k = 3 (REML) is fitted as mada fits it, with a visible small-k warning', async ({ page }) => {
  const r = await run(page, ROWS);
  expect(r.bivariate, 'the k = 3 fit must not be refused').not.toBeNull();
  close(r.bivariate.mu_logit_se, 1.20702899280995, T); close(r.bivariate.mu_logit_fpr, -2.22367374893239, T);
  close(r.bivariate.sens, 0.769772841446796, T);
  close(r.bivariate.sens_ci[0], 0.721237481543719, T); close(r.bivariate.sens_ci[1], 0.812059738943326, T);
  close(r.bivariate.vcov[0][0], 0.0171163119668337, T); close(r.bivariate.vcov[1][1], 0.0231156244422854, T);
  close(r.bivariate.logLik, 12.3916679636759, T); close(r.bivariate.AIC, -14.7833359273518, T);
  await smallKWarning(page, r, 3);
});

test('SMALLK k = 2 with each estimator matches mada', async ({ page }) => {
  const two = ROWS.slice(0, 2);
  let r = await run(page, two, 'reml');
  close(r.bivariate.mu_logit_se, 1.27219398159216, T); close(r.bivariate.mu_logit_fpr, -2.2205698810233, T);
  close(r.bivariate.Psi[0][0], 0.00917743579210246, T); close(r.bivariate.Psi[0][1], -0.0165949423726603, T); close(r.bivariate.Psi[1][1], 0.0300075226464459, T);
  close(r.bivariate.sens_ci[0], 0.709479420619021, T); close(r.bivariate.logLik, 7.76479253707854, T);
  await smallKWarning(page, r, 2);
  r = await run(page, two, 'ml');
  close(r.bivariate.mu_logit_se, 1.27419652127283, T); close(r.bivariate.mu_logit_fpr, -2.2166297674566, T); close(r.bivariate.logLik, 9.1653836477278, T);
  r = await run(page, two, 'mm');
  close(r.bivariate.mu_logit_se, 1.27193619394276, T); close(r.bivariate.Psi[0][0], 0.0117302672125275, T); close(r.bivariate.Psi[1][1], 0.0270979473900834, T);
  r = await run(page, two, 'vc');
  close(r.bivariate.mu_logit_se, 1.27193840812629, T); close(r.bivariate.mu_logit_fpr, -2.22036536405468, T); close(r.bivariate.Psi[0][0], 0.0117118028892578, T);
});

test('SMALLK k = 1 is refused with the reason by every estimator: no summary point, SROC curve or AUC', async ({ page }) => {
  for (const one of [[[57, 131, 87, 239]], ROWS.slice(0, 1)]) {
    for (const m of ['reml', 'ml', 'fixed', 'mm', 'vc']) {
      const r = await run(page, one, m);
      expect(r.bivariate, m + ': a single study must not be fitted').toBeNull();
      const w = page.locator('#warn-banner');
      await expect(w).toContainText('Bivariate model:');
      await expect(w).toContainText('needs at least 2 studies (got k=1)');
      await expect(w).toContainText('not estimable');
      await expect(w).not.toContainText('Only k = 1');
      await expect(w).not.toContainText('so does this page');
      expect(r.errors.join(' ')).toContain('needs at least 2 studies (got k=1)');
      await expect(page.locator('#stats-wrap')).not.toContainText('Summary Se');
      await expect(page.locator('#stats-wrap')).not.toContainText('AUC');
    }
  }
});

test('SMALLK saturated meta-regression (3 studies, 3-level covariate) is refused by every estimator; the plain fit stays', async ({ page }) => {
  const rows = ROWS.map((x, i) => x.concat(['ABC'[i]]));
  for (const m of ['mm', 'reml', 'ml', 'fixed', 'vc']) {
    const r = await run(page, rows, m, 'last');
    expect(r.meta_regression, m + ': a saturated meta-regression must not be fitted').toBeNull();
    const w = page.locator('#warn-banner');
    await expect(w).toContainText('Meta-regression: too few studies for this many covariates');
    await expect(w).toContainText('k=3 studies and 3 regression coefficients per outcome');
    expect(r.bivariate, m + ': the k = 3 fit without the covariate is kept').not.toBeNull();
    await expect(w).toContainText('Only k = 3 studies');
  }
  // 2 studies with a numeric covariate (intercept + slope) is saturated too.
  const r2 = await run(page, ROWS.slice(0, 2).map((x, i) => x.concat([i])), 'reml', 'last');
  expect(r2.meta_regression).toBeNull();
  await expect(page.locator('#warn-banner')).toContainText('too few studies for this many covariates');
});

test('SMALLK k = 3 bivariate meta-regression (REML) matches mada', async ({ page }) => {
  const r = await run(page, ROWS.map((x, i) => x.concat([[0, 1, 0][i]])), 'reml', 'last');
  expect(r.meta_regression, 'the k = 3 meta-regression must not be refused').not.toBeNull();
  const R = [1.22576616965978, -0.0758605866041191, -2.30711317455905, 0.292210154016788];
  r.meta_regression.coefficients.forEach((c, i) => close(c.estimate, R[i], T));
  close(r.meta_regression.logLik, 12.3559515657184, T);
  await expect(page.locator('#warn-banner')).toContainText('Only k = 3 studies');
});

test('SMALLK k >= 4 carries no small-k warning; no studies says what to enter', async ({ page }) => {
  await run(page, ROWS.concat([[50, 6, 9, 95]]));
  await expect(page.locator('#warn-banner')).not.toContainText('Only k =');
  await page.locator('#f-data').fill('');
  await expect(page.locator('#svg-host')).toContainText('Enter at least one study');
  await expect(page.locator('#warn-banner')).toContainText('currently 0');
});
