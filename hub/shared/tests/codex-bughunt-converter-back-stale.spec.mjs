// effect-size-converter: after browser Back the screen must show the conversion the address names
// (on main it kept the newer input, so the page, its JSON export and its share link disagreed).
import { test, expect } from '@playwright/test';

test('Back restores the earlier input and conversion; Forward returns', async ({ page }) => {
  await page.goto('/effect-size-converter/index.html');
  await expect(page.locator('#in-est')).toHaveValue('0.75');
  const urlA = page.url();
  await page.locator('#in-est').fill('2');
  await page.locator('#btn-convert').click();
  await page.waitForTimeout(400);
  expect(page.url()).not.toBe(urlA);
  let steps = 0;
  do { await page.goBack(); await page.waitForTimeout(400); steps++; } while (page.url() !== urlA && steps < 5);
  expect(page.url()).toBe(urlA);
  await expect(page.locator('#in-est')).toHaveValue('0.75');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#alm-export-mount [data-action=json]').click()]);
  const json = JSON.parse((await import('node:fs')).readFileSync(await dl.path(), 'utf8'));
  expect(json.input_estimate).toBe(0.75);
  await page.goForward();
  await page.waitForTimeout(400);
  await expect(page.locator('#in-est')).toHaveValue('2');
});
