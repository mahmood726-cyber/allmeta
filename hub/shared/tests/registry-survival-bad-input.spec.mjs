// registry-survival: results of an earlier trial stayed on screen beside "Invalid trial JSON", and posted events above N were
// cut by the engine without a word.
import { test, expect } from '@playwright/test';

test('malformed JSON clears the curves, the summary and the CIF of the trial before it', async ({ page }) => {
  await page.goto('/registry-survival/index.html');
  await page.click('#btn-ex-cr');
  await expect(page.locator('#cif tr', { hasText: 'Drug' })).toBeVisible();
  await page.fill('#f-trial', '{"arms": [');
  await expect(page.locator('#verdict-box')).toContainText('Invalid trial JSON');
  await expect(page.locator('#km svg')).toHaveCount(0);
  await expect(page.locator('#surv-summary')).toHaveText('No survival summary at this tier.');
  await expect(page.locator('#cif-panel')).toBeHidden();
});

test('more events than patients is said; a label with a quote stays inside its attribute', async ({ page }) => {
  await page.goto('/registry-survival/index.html');
  await page.click('#btn-ex-cr');
  await expect(page.locator('#verdict-box')).not.toContainText('More events than patients');
  const t = JSON.parse(await page.locator('#f-trial').inputValue());
  t.arms[0].competing_events = 90; t.arms[0].label = 'Drug" data-x="1';
  await page.fill('#f-trial', JSON.stringify(t));
  await expect(page.locator('#verdict-box')).toContainText('131 events and 90 competing events in 200 patients');
  await expect(page.locator('#km svg').first()).toHaveAttribute('aria-label', 'Reconstructed survival for Drug" data-x="1');
  await expect(page.locator('[data-x]')).toHaveCount(0);
});
