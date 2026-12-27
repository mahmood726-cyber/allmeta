// "Check your numbers against the papers" on Analyse my data.
import { test, expect } from '@playwright/test';

const TEXT = 'BCG trial in 1948.\nTuberculosis developed in 4 of 123 vaccinated and 11 of 139 control children (<b>P</b> = 0.1).';
async function open(page, example) {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/analyse-my-data/index.html'); await page.locator('#example').selectOption(example); await page.locator('#sc summary').click(); return errors;
}
test('typed numbers are found in the pasted text, with the sentence marked', async ({ page }) => {
  const errors = await open(page, 'binary-bcg'); await page.locator('#sc-text').fill(TEXT);
  const rows = page.locator('#sc-out tbody tr'); await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText('with the numbers it belongs with'); await expect(rows.nth(0).locator('mark').first()).toHaveText('4');
  await expect(rows.nth(0)).toContainText('<b>P</b>'); // shown as text
  await expect(page.locator('#sc-total')).toHaveText('1 of 13 studies checked: 4 of 4 numbers found where they belong.');
  await expect(page.locator('#sc-study option').first()).toContainText('all found'); expect(errors).toEqual([]);
});
test('a mistyped number is pointed out and named, texts survive a correction and are dropped by Clear', async ({ page }) => {
  await open(page, 'binary-bcg'); const good = await page.locator('#data').inputValue();
  await page.locator('#data').fill(good.replace('Aronson 1948,4,123,11,139', 'Aronson 1948,4,123,11,193')); await page.locator('#go').click();
  await page.locator('#sc summary').click(); await page.locator('#sc-text').fill(TEXT);
  await expect(page.locator('#sc-out')).toContainText('one slip away is: 139 (two digits exchanged)');
  await expect(page.locator('#sc-total')).toContainText('1 to look at');
  await page.locator('#data').fill(good); await page.locator('#go').click();
  await expect(page.locator('#sc-total')).toContainText('4 of 4 numbers found');
  await page.locator('#clear').click(); await page.locator('#data').fill(good); await page.locator('#go').click();
  await page.locator('#sc summary').click(); await expect(page.locator('#sc-text')).toHaveValue('');
});
test('each study keeps its own text; nothing is stored or sent', async ({ page }) => {
  const sent = []; await open(page, 'binary-bcg'); page.on('request', r => sent.push(r.url()));
  await page.locator('#sc-text').fill(TEXT); await expect(page.locator('#sc-out table')).toBeVisible();
  await page.locator('#sc-study').selectOption('Ferguson & Simes 1949'); await expect(page.locator('#sc-text')).toHaveValue(''); await expect(page.locator('#sc-out')).toBeEmpty();
  await page.locator('#sc-text').fill('6/306 v 29/303'); await expect(page.locator('#sc-total')).toContainText('2 of 13 studies checked: 8 of 8');
  await page.locator('#sc-study').selectOption('Aronson 1948'); await expect(page.locator('#sc-text')).toHaveValue(TEXT);
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('vaccinated'); expect(sent).toEqual([]);
});
test('no sideways scroll at 390 px; kinds of data the page only routes have no panel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await open(page, 'binary-bcg'); await page.locator('#sc-text').fill(TEXT); await expect(page.locator('#sc-out table')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.locator('#example').selectOption('network'); await expect(page.locator('#sc')).toHaveCount(0);
});
