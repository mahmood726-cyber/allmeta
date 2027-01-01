// Bug hunt (agy round, c3 F3): the "→ GRADE" button on multilevel-ma gave no visible message, neither on success nor
// on "Pool at least 2 studies first.", because shared/toast.js was not loaded and grade-push only toasts if Toast exists.
import { test, expect } from '@playwright/test';
test('multilevel-ma "→ GRADE" confirms the push and warns when there is nothing to push', async ({ page }) => {
  await page.goto(new URL('/multilevel-ma/index.html', test.info().project.use.baseURL).href);
  await expect(page.locator('#summary')).toContainText('pooled estimate');
  await page.locator('#alm-grade-push button.gp-btn').click();
  await expect(page.locator('.toast-container')).toContainText('queued for GRADE');
  await page.locator('#src').fill('');
  await page.locator('#btn-run').click();
  await page.locator('#alm-grade-push button.gp-btn').click();
  await expect(page.locator('.toast-container')).toContainText('Pool at least 2 studies first.');
});
