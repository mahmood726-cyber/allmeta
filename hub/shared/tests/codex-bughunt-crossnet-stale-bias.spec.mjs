/**
 * codex-bughunt-crossnet-stale-bias.spec.mjs: editing a bias-option input after a run left the old synthesis on screen
 * and in the export, with no sign it predated the edit. The result must be withdrawn until Run is pressed again.
 */
import { test, expect } from '@playwright/test';

test('editing a bias input withdraws the stale result and its export until Run is pressed', async ({ page }) => {
  await page.goto('/cross-network/index.html');
  const before = await page.evaluate(() => window.__almLastCrossNetwork().contrasts.A_vs_B.mu_synthesis);
  expect(before).toBeCloseTo(-0.3021, 4);

  await page.locator('#bp-obs-mean').fill('0');
  await page.locator('#bp-obs-sd').fill('0');

  // the old numbers are gone from the table and from the export source, and the page says to rerun
  expect(await page.evaluate(() => window.__almLastCrossNetwork())).toBeNull();
  await expect(page.locator('#results tbody')).not.toContainText('-0.3021');
  await expect(page.locator('#results tbody')).toContainText('Run');
  await expect(page.locator('#warnings')).toContainText('changed since the last run');

  await page.locator('#btn-run').click();
  const after = await page.evaluate(() => window.__almLastCrossNetwork().contrasts.A_vs_B);
  expect(after.bias_prior).not.toBeNull();
  expect(after.mu_synthesis).toBeCloseTo(-0.4160, 4);
  await expect(page.locator('#results tbody')).toContainText('-0.4160');
  await expect(page.locator('#warnings')).not.toContainText('changed since the last run');
});
