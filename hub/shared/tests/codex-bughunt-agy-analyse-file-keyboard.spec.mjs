import { test, expect } from '@playwright/test';

// The "choose a file" label points at a hidden file input, so keyboard users could never open the picker.
test('analyse-my-data: "choose a file" is reachable and operable by keyboard', async ({ page }) => {
  await page.goto('/analyse-my-data/index.html');
  await page.locator('#data').focus();
  let reached = false;
  for (let i = 0; i < 15 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() => {
      const a = document.activeElement;
      return !!a && (a.id === 'file' || (a.tagName === 'LABEL' && a.htmlFor === 'file'));
    });
  }
  expect(reached, 'Tab should reach the file picker control').toBe(true);
  const chooser = page.waitForEvent('filechooser', { timeout: 3000 });
  await page.keyboard.press('Enter');
  await chooser;
});

test('analyse-my-data: Space also opens the file picker', async ({ page }) => {
  await page.goto('/analyse-my-data/index.html');
  const label = page.locator('label[for="file"]');
  await label.focus();
  const chooser = page.waitForEvent('filechooser', { timeout: 3000 });
  await page.keyboard.press('Space');
  await chooser;
});
