// B9 browser sweep 2 (25 Dec 2026): screen "Reset" must clear the status line left by the cleared project.
import { test, expect } from '@playwright/test';

test('screen: Reset clears a stale "Import failed" status line', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.goto('/screen/index.html');
  await page.locator('#btn-example').click();
  await page.locator('#file-import').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
  await expect(page.locator('#workflow-status')).toContainText('Import failed');
  await page.locator('#btn-reset').click();
  await expect(page.locator('#stats')).toContainText(/records/i);
  await expect(page.locator('#workflow-status')).toHaveText('');
});

test('screen: Reset clears the "Saved decision" line after decisions', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.goto('/screen/index.html');
  await page.locator('#btn-example').click();
  await page.keyboard.press('i');
  await expect(page.locator('#workflow-status')).toContainText('Saved decision');
  await page.locator('#btn-reset').click();
  await expect(page.locator('#workflow-status')).toHaveText('');
});
