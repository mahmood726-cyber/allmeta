// r-shiny pages must show a visible message when the shinylive app never renders (blocked network).
import { test, expect } from '@playwright/test';
for (const app of ['annualised-plot', 'dta-diagnostic', 'mean-single-group']) {
  test(`r-shiny/${app} shows a load-failure message when WebR assets are blocked`, async ({ page }) => {
    await page.route(/(repo\.r-wasm\.org|webr\.r-wasm\.org|unpkg\.com|fonts\.googleapis\.com|cdn\.jsdelivr\.net)/, (r) => r.abort());
    await page.route(/\/shinylive\/webr\//, (r) => r.abort());
    await page.goto(`/r-shiny/${app}/?guardMs=3000`);
    const msg = page.locator('#shiny-load-failed');
    await expect(msg).toBeVisible({ timeout: 15_000 });
    await expect(msg).toContainText('has not loaded');
  });
}
