import { test, expect } from '@playwright/test';

// Leave-one-out study toggles were click-only table rows: invisible to keyboard users.
test('forest-plot: leave-one-out study toggles work by keyboard and keep focus', async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  await page.locator('#btn-loo').focus();
  await page.keyboard.press('Enter');
  const toggles = page.locator('#loo-host tr.study [role="checkbox"]');
  await expect(toggles.first()).toBeVisible();
  expect(await toggles.count()).toBeGreaterThan(1);
  await expect(toggles.first()).toHaveAttribute('aria-checked', 'true');

  await toggles.first().focus();
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => window.__almLOO().dropped)).toEqual([0]);
  await expect(toggles.first()).toHaveAttribute('aria-checked', 'false');
  // focus survives the re-render so the next key press still lands on the same toggle
  expect(await page.evaluate(() => document.activeElement.closest('tr') && document.activeElement.closest('tr').getAttribute('data-loo-idx'))).toBe('0');

  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.__almLOO().dropped)).toEqual([]);

  // Tab order reaches the second toggle
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement.closest('tr').getAttribute('data-loo-idx'))).toBe('1');
});

test('forest-plot: mouse click on a leave-one-out row still toggles', async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  await page.locator('#btn-loo').click();
  await page.locator('#loo-host tr.study').nth(1).click();
  expect(await page.evaluate(() => window.__almLOO().dropped)).toEqual([1]);
});
