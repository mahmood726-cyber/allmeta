import { test, expect } from '@playwright/test';
// A bootstrap result and its R download must go when the coefficient selection, draws or seed change.
test('rve-meta bootstrap: result and export are cleared by control changes', async ({ page }) => {
  await page.goto('/rve-meta/index.html');
  await page.locator('#btn-example-small').click();
  await page.locator('#cwb-run').click();
  await page.waitForFunction(() => document.getElementById('cwb-p'));
  await expect(page.locator('#cwb-out')).toContainText('intervention, dose_weeks are all 0');
  await page.locator('#cwb-coefs input[value="2"]').uncheck();
  await expect(page.locator('#cwb-p')).toHaveCount(0);
  await expect(page.locator('#cwb-r')).toHaveCount(0);
  await expect(page.locator('#cwb-out')).not.toContainText('F =');
  await page.locator('#cwb-run').click();
  await page.waitForFunction(() => document.getElementById('cwb-p'));
  await expect(page.locator('#cwb-out')).toContainText('Test that intervention is 0');
  // seed / draws changes (inputs are disabled at <= 14 clusters, so exercise the handler on the enabled path via the page API)
  const enabled = await page.locator('#cwb-seed').isEnabled();
  if (enabled) { await page.locator('#cwb-seed').fill('7'); await expect(page.locator('#cwb-p')).toHaveCount(0); }
  await page.locator('#cwb-coefs input[value="2"]').check();
  await expect(page.locator('#cwb-out')).not.toContainText('F =');
});

test('rve-meta bootstrap: with more than 14 clusters, draws and seed changes clear the result', async ({ page }) => {
  await page.goto('/rve-meta/index.html');
  const lines = ['studyid,effectsize,var,x'];
  for (let i = 1; i <= 16; i++) for (let j = 0; j < 2; j++) lines.push(`s${i},${(0.1 + 0.02 * i + 0.03 * j + ((i * 7 + j) % 5) * 0.01).toFixed(3)},${(0.02 + 0.001 * ((i + j) % 4)).toFixed(4)},${(i % 4) + j}`);
  await page.locator('#src').fill(lines.join('\n'));
  await page.locator('#f-names').fill('x');
  await page.locator('#btn-run').click();
  await expect(page.locator('#cwb-seed')).toBeEnabled();
  await page.locator('#cwb-draws').fill('199');
  await page.locator('#cwb-run').click();
  await page.waitForFunction(() => document.getElementById('cwb-p'));
  await page.locator('#cwb-seed').fill('7');
  await expect(page.locator('#cwb-p')).toHaveCount(0);
  await expect(page.locator('#cwb-r')).toHaveCount(0);
  await page.locator('#cwb-run').click();
  await page.waitForFunction(() => document.getElementById('cwb-p'));
  await page.locator('#cwb-draws').fill('299');
  await expect(page.locator('#cwb-p')).toHaveCount(0);
});
