// "Load from bus" on bayesian-nma and nma-global-inconsistency reports through Toast.show, but neither page loaded
// shared/toast.js, so with an empty bus (or a bus the page cannot use) the button did nothing at all and said nothing.
// Found by the browser audit of the 17 Dec 2026 merges; the fault is older than those merges.
import { test, expect } from '@playwright/test';

for (const name of ['bayesian-nma', 'nma-global-inconsistency']) {
  test(`${name}: Load from bus says so when the shared bus is empty`, async ({ page }) => {
    await page.goto(`/${name}/index.html`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const before = await page.locator('textarea').first().inputValue();
    await page.locator('#btn-bus-load').click();
    await expect(page.locator('.toast-item')).toContainText('Shared network bus is empty');
    expect(await page.locator('textarea').first().inputValue()).toBe(before);   // the data on screen is left alone
  });
}
