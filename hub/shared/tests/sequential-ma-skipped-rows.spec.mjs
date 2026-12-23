// sequential-ma: rows the page cannot read (decimal comma, SE <= 0) must be named on the page, not dropped silently.
import { test, expect } from '@playwright/test';

async function run(page, text) {
  await page.goto('/sequential-ma/index.html');
  await page.locator('#src').fill(text);
  await page.getByRole('button', { name: /^(Run|Compute)/ }).first().click();
}

test('decimal-comma rows are reported, not read as t, z', async ({ page }) => {
  await run(page, '0,5 0,12\n0,3 0,1');
  await expect(page.locator('#skipped-rows')).toContainText('Line 1: decimal comma');
  await expect(page.locator('#skipped-rows')).toContainText('Line 2: decimal comma');
  await expect(page.locator('#overall')).toContainText('No looks to analyse');
});

test('a row with SE = 0 is reported when the other rows are analysed', async ({ page }) => {
  await run(page, '-0.5, 0.2, 100\n-0.4, 0, 200');
  await expect(page.locator('#skipped-rows')).toContainText('Line 2');
});

// Decimal commas next to a whole number (the usual total N) or split by semicolons: these were analysed as y = 0, se = 5.
for (const [name, text] of [
  ['y, se with decimal commas and a whole N', '-0,5 0,2 100\n-0,4 0,15 200'],
  ['semicolon-separated', '0,5;0,12;100'],
  ['t whole, z with a decimal comma', '1 2,5'],
  ['trailing text in a number', '0.5, 1.2abc'],
]) test(`${name}: reported and not analysed`, async ({ page }) => {
  await run(page, text);
  await expect(page.locator('#skipped-rows')).toContainText('Line 1: ');
  await expect(page.locator('#overall')).toContainText('No looks to analyse');
  await expect(page.locator('#looks tbody tr')).toHaveCount(0);
});

test('valid rows, exponents and signs are still read', async ({ page }) => {
  await run(page, '# comment\n5e-1, +1.5\n1, -.5');
  await expect(page.locator('#skipped-rows')).toBeEmpty();
  await expect(page.locator('#looks tbody tr')).toHaveCount(2);
  await expect(page.locator('#looks tbody tr').first()).toContainText('1.500');
});

// Decimal commas with comma separators give four or more fields: "0,5, 1,2" was analysed as y = 0, se = 5, n = 1.
for (const text of ['0,5, 1,2', '0,5, 1,2, 100', '0.5, 0.2, 100, 7']) test(`more than three fields (${text}): reported and not analysed`, async ({ page }) => {
  await run(page, text);
  await expect(page.locator('#skipped-rows')).toContainText('Line 1: ');
  await expect(page.locator('#overall')).toContainText('No looks to analyse');
  await expect(page.locator('#looks tbody tr')).toHaveCount(0);
});

test('a trailing comma after three fields is still read', async ({ page }) => {
  await run(page, '0.5, 0.2, 100,');
  await expect(page.locator('#skipped-rows')).toBeEmpty();
});
