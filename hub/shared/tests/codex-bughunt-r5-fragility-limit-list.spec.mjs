import { test, expect } from '@playwright/test';

// When the fragility search hits its computation limit there is no completed path, yet the
// page listed every partial +1-event step (100000 <li>) under the "no completed path" state.
test('fragility: computation limit shows no partial modification list', async ({ page }) => {
  await page.goto('/fragility/index.html');
  await page.evaluate(() => { document.getElementById('data').value = '1000000,100000000,2000000,100000000\n500000,50000000,900000,50000000'; });
  await page.click('#btn-run');
  await expect(page.locator('#tbody')).toContainText('computation limit');
  const n = await page.locator('#mods li').count();
  expect(n).toBe(1);
  await expect(page.locator('#mods')).toContainText('no completed path');
});
