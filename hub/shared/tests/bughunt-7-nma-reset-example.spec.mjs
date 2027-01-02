import { test, expect } from '@playwright/test';
const B = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('nma: Reset puts the example selector back, so it does not name a dataset that is no longer loaded', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.goto(B + '/nma/index.html');
  const sel = page.locator('#f-example');
  const first = await sel.evaluate(el => el.options[0].value);
  const other = await sel.evaluate(el => Array.from(el.options).map(o => o.value).find((v, i) => i > 0));
  await sel.selectOption(other);
  await expect(page.locator('#f-data')).not.toHaveValue('');
  await page.locator('#btn-reset').click();
  await expect(page.locator('#f-data')).toHaveValue('');
  await expect(sel).toHaveValue(first);
});
