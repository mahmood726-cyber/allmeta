// B4 pages must not export an empty "result" after a refused or failed fit: the CSV says no result yet.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

async function csvText(page) {
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'CSV', exact: true }).first().click(),
  ]);
  return readFileSync(await d.path(), 'utf8');
}

test('component-nma: refused fit exports no-result CSV', async ({ page }) => {
  await page.goto('/component-nma/index.html');
  await page.locator('#inactive').selectOption('exercise');
  await page.getByRole('button', { name: /^Fit/ }).first().click();
  await expect(page.getByText(/Not calculated/).first()).toBeVisible();
  expect(await csvText(page)).toContain('No results yet');
});

test('nma-meta-reg: refused fit exports no-result CSV', async ({ page }) => {
  await page.goto('/nma-meta-reg/index.html');
  await page.locator('#f-input').selectOption('arm-binary');
  await page.getByRole('button', { name: /^Fit network/ }).click();
  await page.waitForTimeout(800);
  expect(await csvText(page)).toContain('No results yet');
});
