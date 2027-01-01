import { test, expect } from '@playwright/test';

// The "choose a file" label points at a hidden file input, so keyboard users could never open the picker.
test('analyse-my-data: "choose a file" is reachable and operable by keyboard', async ({ page }) => {
  await page.goto('/analyse-my-data/index.html');
  await page.waitForLoadState('networkidle');
  await page.locator('#data').focus();
  // The picker stands just before the data box. Going round the page with Tab depends on the browser (Firefox leaves for its toolbar).
  await page.keyboard.press('Shift+Tab');
  const reached = await page.evaluate(() => {
    const a = document.activeElement;
    return !!a && (a.id === 'file' || (a.tagName === 'LABEL' && a.htmlFor === 'file'));
  });
  expect(reached, 'Shift+Tab from the data box should reach the file picker control').toBe(true);
  await page.evaluate(() => { window.__pickerClicks = 0; document.getElementById('file').addEventListener('click', (e) => { window.__pickerClicks++; e.preventDefault(); }); });
  await page.keyboard.press('Enter');
  // A real picker needs the browser window in front, which parallel test pages do not have, so watch for the request to open it.
  await expect.poll(() => page.evaluate(() => window.__pickerClicks)).toBe(1);
});

test('analyse-my-data: Space also opens the file picker', async ({ page }) => {
  await page.goto('/analyse-my-data/index.html');
  await page.waitForLoadState('networkidle');
  const label = page.locator('label[for="file"]');
  await label.focus();
  await page.evaluate(() => { window.__pickerClicks = 0; document.getElementById('file').addEventListener('click', (e) => { window.__pickerClicks++; e.preventDefault(); }); });
  await page.keyboard.press('Space');
  // A real picker needs the browser window in front, which parallel test pages do not have, so watch for the request to open it.
  await expect.poll(() => page.evaluate(() => window.__pickerClicks)).toBe(1);
});
