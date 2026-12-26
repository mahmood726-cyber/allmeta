// The "Cite as" dialog (shared/citation.js, on most pages) could not be used from the keyboard: Escape did not close
// it and focus stayed on the page underneath. Found by the browser audit of the 17 Dec 2026 merges (older fault).
import { test, expect } from '@playwright/test';

for (const name of ['cross-network', 'sequential-ma', 'everything-model', 'tsa']) {
  test(`${name}: the Cite-as dialog takes focus, keeps Tab inside, and closes on Escape`, async ({ page }) => {
    await page.goto(`/${name}/index.html`);
    const opener = page.locator('#alm-cite-mount button').first();
    await expect(opener).toBeVisible();
    await opener.focus();
    await page.keyboard.press('Enter');
    const overlay = page.locator('#alm-cite-overlay');
    await expect(overlay).toBeVisible();
    expect(await page.evaluate(() => document.getElementById('alm-cite-overlay').contains(document.activeElement))).toBe(true);
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.getElementById('alm-cite-overlay').contains(document.activeElement)), `Tab ${i + 1}`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    expect(await page.evaluate(() => !!document.activeElement.closest('#alm-cite-mount'))).toBe(true);
    // the close button and a click on the backdrop still work
    await opener.click(); await page.locator('#alm-cite-close').click(); await expect(overlay).toHaveCount(0);
    await opener.click(); await overlay.click({ position: { x: 5, y: 5 } }); await expect(overlay).toHaveCount(0);
  });
}
