// The one-file B1 page: where the page refuses the Peto result, the R script must not call rma.peto(), which stops the script
// before the inverse-variance lines.
import { test, expect } from '@playwright/test';

test('no Peto call in the R script when the page gives no Peto result; the rest is still there', async ({ page }) => {
  await page.goto('/paper-interactive/b1-rosiglitazone/index.html');
  const script = () => page.evaluate(() => [...document.querySelectorAll('pre, textarea')].map(e => e.value || e.textContent).find(t => t.includes('library(metafor)')));
  expect(await script()).toContain('p <- rma.peto(');
  const boxes = page.getByRole('checkbox', { name: /^Include / });
  const n = await boxes.count(), keep = [20, 31, 33, 38];
  expect(n).toBe(42);
  for (let i = 0; i < n; i++) if (!keep.includes(i + 1)) await boxes.nth(i).uncheck();
  await expect(page.locator('body')).toContainText('no trial has a usable difference between the groups');
  const s = await script();
  expect(s).not.toContain('p <- rma.peto(');
  expect(s).toContain('# Peto: no script');
  expect(s).toContain("v <- rma(yi, vi, data = d, method = 'EE')");
});
