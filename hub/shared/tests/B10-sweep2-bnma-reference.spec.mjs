// B10 sweep 2 (25 Dec 2026): a reference treatment that is not in the network was replaced by the first treatment without
// any message, while the Reference box kept the typed name.
import { test, expect } from '@playwright/test';
const ROWS = 'metf, plac, -1.9, 0.1414\nmetf, plac, -0.82, 0.0992\nrosi, plac, -1.34, 0.1435\nrosi, metf, -0.14, 0.2239\nmetf, acar, -0.2, 0.3579\nacar, plac, -0.8, 0.1432';
async function fit(page, ref) {
  await page.goto(new URL('/bayesian-nma/', test.info().project.use.baseURL).href);
  await page.locator('#src').fill(ROWS);
  await page.locator('#ref').fill(ref);
  await page.locator('#btn-run').click();
  await expect(page.locator('#eff-body tr').first()).toContainText(' vs ');
}
test('an unknown reference is reported and the treatment used is named', async ({ page }) => {
  await fit(page, 'placebo');
  const warn = page.locator('#parse-warn');
  await expect(warn).toBeVisible();
  await expect(warn).toContainText('Reference "placebo" is not in the network');
  await expect(warn).toContainText('"acar" is used');
  await expect(page.locator('#eff-body')).toContainText('vs acar');
});
test('a reference that is in the network gives no such message', async ({ page }) => {
  await fit(page, 'plac');
  await expect(page.locator('#parse-warn')).toBeHidden();
  await expect(page.locator('#eff-body')).toContainText('vs plac');
});
