import { test, expect } from '@playwright/test';

// F14: before a MAP prior is derived, header "Export CSV" did nothing at all and "Export PNG" only logged to the
// console. Export R Code already says "Please derive the MAP prior first."; the other two must say it too.
test('mapriors Export CSV and Export PNG tell the user to derive a prior first', async ({ page }) => {
  const dialogs = [];
  page.on('dialog', async d => { dialogs.push(d.message()); await d.accept(); });
  await page.goto('/mapriors/index.html');
  await page.waitForTimeout(800);
  await page.locator('header button', { hasText: 'Export CSV' }).click();
  await page.locator('header button', { hasText: 'Export PNG' }).click();
  expect(dialogs).toEqual(['Please derive the MAP prior first.', 'Please derive the MAP prior first.']);
});
