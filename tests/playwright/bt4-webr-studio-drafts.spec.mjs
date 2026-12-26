import { test, expect } from '@playwright/test';

// WebR Studio: choosing another analysis, or reloading, replaced the pasted data and the edited R
// code with the example, without asking and without a way back.

const DATA = '0.11, 0.05, Mine 1\n0.22, 0.06, Mine 2';
const CODE = 'library(metafor)\n# my own call\nprint(1)';

test('pasted data and edited code survive a change of template and a reload', async ({ page }) => {
  await page.goto('/webr-studio/index.html');
  await page.locator('#data').fill(DATA);
  await page.locator('#r-code').fill(CODE);
  await page.locator('#tpl').selectOption('trimfill');
  await expect(page.locator('#r-code')).toHaveValue(/trimfill\(res\)/);
  await page.locator('#tpl').selectOption('rma');
  await expect(page.locator('#data')).toHaveValue(DATA);
  await expect(page.locator('#r-code')).toHaveValue(CODE);
  await page.reload();
  await expect(page.locator('#tpl')).toHaveValue('rma');
  await expect(page.locator('#data')).toHaveValue(DATA);
  await expect(page.locator('#r-code')).toHaveValue(CODE);
});

test('the example can be restored', async ({ page }) => {
  await page.goto('/webr-studio/index.html');
  const example = await page.locator('#data').inputValue();
  await page.locator('#data').fill(DATA);
  await page.getByRole('button', { name: 'Restore the example data and code' }).click();
  await expect(page.locator('#data')).toHaveValue(example);
  await page.reload();
  await expect(page.locator('#data')).toHaveValue(example);
});
