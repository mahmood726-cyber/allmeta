// living-rob-pool: ratings the engine counts with a bias must not be listed as "counted as no bias".
import { test, expect } from '@playwright/test';

test('printed rating labels are not reported as "not in the bias map"', async ({ page }) => {
  await page.goto('/living-rob-pool/');
  const src = page.locator('#src');
  const example = await src.inputValue();
  for (const label of ['Some concerns', 'No information', 'High risk', 'some_concerns']) {
    await src.fill(example.replace('|low', '|' + label));
    await page.locator('#btn-run').click();
    await expect(page.locator('#series tbody tr').first()).toBeVisible();
    await expect(page.locator('#rob-issues')).toHaveText('');
  }
});

test('an unknown rating is still refused by name', async ({ page }) => {
  await page.goto('/living-rob-pool/');
  const src = page.locator('#src');
  await src.fill((await src.inputValue()).replace('|low', '|Somewhat low'));
  await page.locator('#btn-run').click();
  await expect(page.locator('body')).toContainText('RoB rating "Somewhat low" is not in the bias map');
});
