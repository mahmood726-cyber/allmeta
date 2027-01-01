// Every built-in example's label states how many studies it analyses; selecting it must analyse exactly that many.
import { test, expect } from '@playwright/test';

test('each example label states the number of studies the example actually analyses', async ({ page }) => {
  await page.goto('/dta-glmm/index.html');
  await expect(page.locator('#f-example')).toBeVisible();
  const opts = await page.locator('#f-example option').evaluateAll(os => os.map(o => ({ value: o.value, label: o.textContent })).filter(o => o.value));
  expect(opts.length).toBeGreaterThanOrEqual(5);
  for (const o of opts) {
    const stated = Number(/(\d+) studies/.exec(o.label)[1]);
    await page.locator('#f-example').selectOption(o.value);
    const rows = await page.locator('#f-data').inputValue();
    const loaded = rows.trim().split(/\r?\n/).length - 1; // header line
    expect(loaded, o.label).toBe(stated);
  }
});
