// Complete separation (no failures or no successes in a modelled outcome across all studies) has no
// finite maximum-likelihood estimate; lme4::glmer refuses ("Response is constant"). The page must refuse too.
import { test, expect } from '@playwright/test';

async function run(page, rows) {
  await page.goto('/dta-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  await page.locator('#f-data').fill(rows);
  await page.locator('#btn-run').click();
}
const perfect = ['S1', 'S2', 'S3', 'S4', 'S5'].map(s => s + ',100,0,0,100').join('\n');

test('five perfect studies are refused, not reported with absurd variances', async ({ page }) => {
  await run(page, perfect);
  await expect(page.locator('#result')).toContainText('No result');
  await expect(page.locator('#result')).toContainText(/sensitivity/i);
  await expect(page.locator('#result')).toContainText(/specificity/i);
  await expect(page.locator('#result')).not.toContainText('infinite');
  await expect(page.locator('#tbl-main')).toHaveCount(0);
  await expect(page.locator('#btn-csv')).toBeDisabled();
});

test('only the separated side is named: perfect sensitivity, imperfect specificity', async ({ page }) => {
  await run(page, ['S1,50,0,5,40', 'S2,60,0,8,60', 'S3,40,0,2,30', 'S4,30,0,6,55'].join('\n'));
  await expect(page.locator('#result')).toContainText('No result');
  await expect(page.locator('#result')).toContainText(/sensitivity/i);
  await expect(page.locator('#result')).not.toContainText(/specificity/i);
  await expect(page.locator('#tbl-main')).toHaveCount(0);
});

test('an identifiable table (a zero cell but not complete separation) still fits', async ({ page }) => {
  await run(page, ['S1,50,0,5,40', 'S2,60,3,8,60', 'S3,40,2,2,30', 'S4,30,4,6,55'].join('\n'));
  await expect(page.locator('#tbl-main')).toBeVisible();
});
