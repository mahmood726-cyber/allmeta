// Built-in example: Wald p is 4e-55 and the verdict printed "p=0.0000".
import { test, expect } from '@playwright/test';

test('quantile-ma: a vanishing Wald p is floored in the verdict, never "p=0.0000"', async ({ page }) => {
  await page.goto('/quantile-ma/index.html');
  await page.locator('#btn-example').click();
  const verdict = page.locator('#result .verdict');
  await expect(verdict).toContainText('HTE detected');
  const p = await page.evaluate(() => window.__lastQMA.wald.p);
  expect(p).toBeGreaterThan(0);
  expect(p).toBeLessThan(0.0001);
  const txt = await verdict.innerText();
  expect(txt).not.toMatch(/p=0\.0000/);
  expect(txt).toMatch(/p<0\.0001/);
});
