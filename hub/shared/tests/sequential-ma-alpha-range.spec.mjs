// sequential-ma accepted any α. An empty field showed "α=NaN" above a table made with 0.05; α = 0, 1, -5 or 1e9
// gave boundaries of dashes, "α spent 999999998" or "reject-H0". Found by the browser audit of the 17 Dec 2026
// merges (older fault). An α outside (0, 1) is now refused and nothing is shown or exported.
import { test, expect } from '@playwright/test';

test('an α outside (0, 1) is refused; a valid α gives the same table as before', async ({ page }) => {
  await page.goto('/sequential-ma/index.html');
  await expect(page.locator('#looks tbody tr')).toHaveCount(4);
  const valid = await page.locator('#looks tbody').innerText();
  // O'Brien-Fleming first look at α = 0.05. #889 sets t = cumulative N / RIS, so the default example's first look
  // is at t = 0.186 and the boundary is ±4.545 (it was ±4.383 when t was N / last N). Checked by #889's R oracle.
  expect(valid).toContain('±4.545');
  for (const bad of ['', '-5', '0', '1', '1e9']) {
    await page.locator('#f-alpha').fill(bad);
    await page.locator('#btn-run').click();
    await expect(page.locator('#overall'), `α "${bad}"`).toContainText('Nothing was calculated: α must be a number above 0 and below 1');
    await expect(page.locator('#looks tbody tr')).toHaveCount(0);
    await expect(page.locator('#plot-host svg')).toHaveCount(0);
    expect(await page.evaluate(() => window.__almLastSequentialMA())).toBeNull();
    expect(await page.locator('body').innerText()).not.toMatch(/NaN|999999998/);
  }
  await page.locator('#f-alpha').fill('0.05');
  await page.locator('#btn-run').click();
  await expect(page.locator('#overall')).toContainText('α=0.05');
  expect(await page.locator('#looks tbody').innerText()).toBe(valid);
  await page.locator('#f-alpha').fill('0.025');
  await page.locator('#btn-run').click();
  await expect(page.locator('#overall')).toContainText('α=0.025');
  await expect(page.locator('#looks tbody tr')).toHaveCount(4);
});
