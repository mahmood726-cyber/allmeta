// A pooled value that rounds to zero must not print a minus sign (true mu -3.6e-19 showed "-0.000").
import { test, expect } from '@playwright/test';

async function run(page, rows) {
  await page.goto('/heterogeneity/index.html');
  await page.locator('#f-data').fill(rows.join('\n'));
  const btn = page.getByRole('button', { name: 'Run analysis', exact: true });
  if (await btn.count()) await btn.click();
  await expect(page.locator('#stats-wrap')).toContainText('RE pooled');
}

test('balanced effects: no "-0.000" in cards or results paragraph', async ({ page }) => {
  await run(page, Array.from({ length: 100 }, (_, i) => `S${i},${((i % 5) - 2) * 0.1},0.1`));
  const stats = await page.locator('#stats-wrap').innerText();
  const body = await page.locator('body').innerText();
  expect(stats).not.toMatch(/-0\.0+(?![0-9])/);
  expect(body).not.toMatch(/-0\.0+(?![0-9])/);
  expect(stats).toMatch(/0\.000 \[-0\.028, 0\.028\]/);
});

test('genuinely nonzero pooled effect that rounds to zero keeps significant digits', async ({ page }) => {
  await run(page, Array.from({ length: 4 }, (_, i) => `S${i},-0.0004,0.1`));
  const stats = await page.locator('#stats-wrap').innerText();
  expect(stats).toContain('-0.00040');
});
