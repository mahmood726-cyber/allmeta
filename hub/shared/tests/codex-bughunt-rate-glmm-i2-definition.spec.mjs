// The R export's meta comparison must use the same I2 definition as the page
// (tau2 / (tau2 + typical sampling variance) = metafor's); meta's default is the Q-based one.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

for (const [kind, example] of [['single rate', 'hart1'], ['rate ratio', 'hart']]) {
  test(`rate-glmm R export (${kind}): meta section requests the tau2-based I2`, async ({ page }) => {
    await page.goto('/rate-glmm/index.html');
    await page.locator('#f-example').selectOption(example);
    await page.locator('#btn-run').click();
    await expect(page.locator('#het')).toContainText('I²');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-r')]);
    const s = readFileSync(await dl.path(), 'utf8');
    expect(s).toMatch(/m <- meta(rate|inc)\([^\n]*method\.I2 = "tau2"/);
  });
}
