import { test, expect } from '@playwright/test';

test('design: the API key box hides what is typed', async ({ page }) => {
  await page.goto('/design/');
  await expect(page.locator('#ai-key')).toHaveAttribute('type', 'password');
});
