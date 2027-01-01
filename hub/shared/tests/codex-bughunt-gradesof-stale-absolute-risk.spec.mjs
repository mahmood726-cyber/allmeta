// grade-sof: a corresponding risk produced by "Compute from effect" must follow later edits of its source fields
// (effect, limits, assumed risk). On main an edited RR 0.90 still sat beside the old 61 per 1,000, in the preview,
// exports and after reload. A corresponding risk the user typed by hand is never overwritten.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const corr = page => page.locator('[data-field=corresponding]').first();

test('computed corresponding risk follows edits to its source fields, also after reload', async ({ page }) => {
  await page.goto('/grade-sof/index.html');
  await page.locator('[data-action=compute-abs]').first().click();
  await expect(corr(page)).toHaveValue('61 per 1,000 (49 to 76)');
  await page.locator('[data-field=effect]').first().fill('0.90');
  await expect(corr(page)).toHaveValue('65 per 1,000 (49 to 76)');
  await expect(page.locator('.sof-wrap')).toContainText('65 per 1,000 (49 to 76)');
  await expect(page.locator('.sof-wrap')).not.toContainText('61 per 1,000');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-json')]);
  const json = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  expect(json.outcomes[0].corresponding).toBe('65 per 1,000 (49 to 76)');
  await page.reload();
  await expect(corr(page)).toHaveValue('65 per 1,000 (49 to 76)');
  await page.locator('[data-field=assumed]').first().fill('50 per 1,000');
  await expect(corr(page)).toHaveValue('45 per 1,000 (34 to 53)');
});

test('an effect that cannot give a risk clears the computed value instead of leaving it stale', async ({ page }) => {
  await page.goto('/grade-sof/index.html');
  await page.locator('[data-action=compute-abs]').first().click();
  await page.locator('[data-field=effect]').first().fill('abc');
  await expect(corr(page)).toHaveValue('');
  await page.locator('[data-field=effect]').first().fill('0.80');
  await expect(corr(page)).not.toHaveValue('');
});

test('a hand-typed corresponding risk is left alone', async ({ page }) => {
  await page.goto('/grade-sof/index.html');
  await corr(page).fill('60 per 1,000 (50 to 70)');
  await page.locator('[data-field=effect]').first().fill('0.90');
  await expect(corr(page)).toHaveValue('60 per 1,000 (50 to 70)');
});
