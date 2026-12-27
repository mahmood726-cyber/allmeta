// r-shiny pages must show a visible message when the shinylive app never renders (blocked network).
import { test, expect } from '@playwright/test';
// Service workers off: a SW-handled fetch bypasses page.route in Firefox, and the page 'load' event never fires
// while the blocked assets hang, so navigation waits for DOMContentLoaded only.
test.use({ serviceWorkers: 'block' });
for (const app of ['annualised-plot', 'dta-diagnostic', 'mean-single-group']) {
  test(`r-shiny/${app} shows a load-failure message when WebR assets are blocked`, async ({ page }) => {
    await page.route(/(repo\.r-wasm\.org|webr\.r-wasm\.org|unpkg\.com|fonts\.googleapis\.com|cdn\.jsdelivr\.net)/, (r) => r.abort());
    await page.route(/\/shinylive\/webr\//, (r) => r.abort());
    await page.goto(`/r-shiny/${app}/?guardMs=3000`, { waitUntil: 'domcontentloaded' });
    const msg = page.locator('#shiny-load-failed');
    await expect(msg).toBeVisible({ timeout: 15_000 });
    await expect(msg).toContainText('has not loaded');
  });
}

// A slow first load (WebR and packages can take longer than the guard's wait) is not a failed load:
// once the app's loading animation is gone the "has not loaded" message must go too.
test('r-shiny load-failure message is removed when the app finishes loading after the guard fired', async ({ page }) => {
  await page.route(/(repo\.r-wasm\.org|webr\.r-wasm\.org|unpkg\.com|fonts\.googleapis\.com|cdn\.jsdelivr\.net)/, (r) => r.abort());
  await page.route(/\/shinylive\/webr\//, (r) => r.abort());
  await page.goto('/r-shiny/mean-single-group/?guardMs=3000', { waitUntil: 'domcontentloaded' });
  const msg = page.locator('#shiny-load-failed');
  await expect(msg).toBeVisible({ timeout: 15_000 });
  // still loading: the message stays
  await page.waitForTimeout(2_500);
  await expect(msg).toBeVisible();
  // what shinylive does when the app renders: the loading wrapper leaves the page
  await page.evaluate(() => document.querySelectorAll('#root .loading-wrapper').forEach((e) => e.remove()));
  await expect(msg).toHaveCount(0, { timeout: 5_000 });
});
