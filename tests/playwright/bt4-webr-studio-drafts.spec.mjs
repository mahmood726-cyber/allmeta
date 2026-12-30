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
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Restore the example data and code' }).click();
  await expect(page.locator('#data')).toHaveValue(example);
  await page.reload();
  await expect(page.locator('#data')).toHaveValue(example);
});

test('restoring the example asks first, and No keeps the data', async ({ page }) => {
  await page.goto('/webr-studio/index.html');
  await page.locator('#data').fill(DATA);
  page.once('dialog', d => d.dismiss());
  await page.getByRole('button', { name: 'Restore the example data and code' }).click();
  await expect(page.locator('#data')).toHaveValue(DATA);
  await page.reload();
  await expect(page.locator('#data')).toHaveValue(DATA);
});

test('a second tab does not wipe what the first one kept', async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await a.goto('/webr-studio/index.html');
  await b.goto('/webr-studio/index.html');
  await a.locator('#data').fill(DATA);
  await b.locator('#tpl').selectOption('trimfill');
  await b.locator('#data').fill('0.5, 0.1, Other');
  await a.reload();
  await expect(a.locator('#data')).toHaveValue('0.5, 0.1, Other');   // the analysis used last
  await a.locator('#tpl').selectOption('rma');
  await expect(a.locator('#data')).toHaveValue(DATA);
});

test('changes that cannot be stored are reported, and unreadable stored drafts do not stop the page', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.seen) { sessionStorage.seen = 1; localStorage.setItem('webr-studio-drafts-v1', '5'); } });
  await page.goto('/webr-studio/index.html');
  await page.locator('#data').fill(DATA);
  await page.reload();
  await expect(page.locator('#data')).toHaveValue(DATA);
  await expect(page.locator('#draft-note')).toBeEmpty();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); }; });
  await page.locator('#data').fill('0.9, 0.1, New');
  await expect(page.locator('#draft-note')).toContainText('could not be stored');
});

test('text put back to the example is not kept as a draft', async ({ page }) => {
  await page.goto('/webr-studio/index.html');
  const example = await page.locator('#r-code').inputValue();
  await page.locator('#r-code').fill(CODE);
  await page.locator('#r-code').fill(example);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('webr-studio-drafts-v1')).rma)).toBeUndefined();
});
