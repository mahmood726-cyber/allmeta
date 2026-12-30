// funnel-plot: a study whose SE puts its inverse-variance weight out of range must not freeze the page on the
// previous plot (render() used to throw from trim-and-fill after the data box had changed).
import { test, expect } from '@playwright/test';

const VALID = 'A, 0.2, 0.1\nB, 0.3, 0.1\nC, 0.1, 0.2\nD, 0.5, 0.3\nE, 0.1, 0.15';
for (const se of ['1e-300', '1e-200']) {
  test(`SE ${se}: no uncaught error, plot redrawn, reason stated`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/funnel-plot/index.html');
    await page.waitForTimeout(800);
    await page.locator('#f-data').fill(VALID);
    const before = await page.locator('#svg-host').innerHTML();
    await page.locator('#f-data').fill(VALID.replace('C, 0.1, 0.2', `C, 0.1, ${se}`));
    await expect(page.locator('#warn-banner')).toContainText(/Trim-and-fill was not computed/);
    expect(await page.locator('#svg-host').innerHTML()).not.toBe(before);
    expect(errors).toEqual([]);
  });
}
