// dta-glmm: the page shows two BIC values that use different sample sizes (rows of sensitivity and
// specificity in the binomial-normal table, as R lme4; studies in the copula panel). Each must say its n.
import { test, expect } from '@playwright/test';

test('each BIC states the sample size it uses, and the numbers are unchanged', async ({ page }) => {
  await page.goto('/dta-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  const f = await page.evaluate(() => window.__almDtaGlmm.fit);
  expect(f.nobs).toBe(2 * f.k);
  expect(Math.abs(f.BIC - (-2 * f.logLik + 5 * Math.log(f.nobs)))).toBeLessThan(1e-9);
  const main = page.locator('#fitstats');
  await expect(main).toContainText(`BIC with n = ${f.nobs} rows`);
  await expect(main).toContainText('lme4');

  await page.locator('#cop-run').click();
  await expect(page.locator('#cop-table')).toBeVisible({ timeout: 60000 });
  const c = await page.evaluate(() => window.__almDtaCopula.fit);
  expect(Math.abs(c.BIC - (-2 * c.logLik + 5 * Math.log(c.k)))).toBeLessThan(1e-9);
  expect(c.bicN).toBe(c.k);
  const cop = page.locator('#cop-fit');
  await expect(cop).toContainText(`BIC with n = ${c.k} studies`);
  await expect(cop).toContainText('not comparable');
});
