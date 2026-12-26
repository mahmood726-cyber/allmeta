// transportability: a pasted trial repeated verbatim must be refused, not pooled twice.
import { test, expect } from '@playwright/test';

const rows = (extra) => `A,0.5,0.1,30\n${extra}B,0.4,0.1,40\nC,0.3,0.1,50\nD,0.2,0.1,60`;

test('identical repeated trial row is refused with a message and no result', async ({ page }) => {
  await page.goto('/transportability/index.html');
  await page.fill('#f-data', rows('A,0.5,0.1,30\n'));
  await page.fill('#f-target', '35');
  await page.click('#btn-run');
  await expect(page.locator('#result')).toContainText('Duplicate trial');
  await expect(page.locator('#result')).not.toContainText('Transported to');
});

test('same label with different numbers is still analysed', async ({ page }) => {
  await page.goto('/transportability/index.html');
  await page.fill('#f-data', rows('A,0.45,0.1,35\n'));
  await page.fill('#f-target', '35');
  await page.click('#btn-run');
  await expect(page.locator('#result')).toContainText('Transported to');
});
