// "Which numbers to double-check first" on Analyse my data.
import { test, expect } from '@playwright/test';

async function open(page, example) {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/analyse-my-data/index.html'); await page.locator('#example').selectOption(example);
  await expect(page.locator('#cf-go')).toBeVisible(); return errors;
}
test('BCG example: the decisive numbers are listed, and typing the first example into the data changes the conclusion', async ({ page }) => {
  const errors = await open(page, 'binary-bcg'); await page.locator('#cf-go').click();
  const out = page.locator('#cf-out'); await expect(out).toContainText('of the 52 numbers', { timeout: 20000 });
  await expect(out).toContainText('not how likely any number is to be wrong');
  const c = await out.locator('tbody tr').first().locator('td').allTextContents(), study = c[0].replace(/^1\. /, ''), other = c[4].split(' ')[0];
  const head = (await page.locator('#data').inputValue()).split('\n'), col = head[0].split(',').indexOf(c[1]);
  const lines = head.map(l => { const p = l.split(','); if (p[0] === study) { expect(p[col]).toBe(c[2]); p[col] = other; } return p.join(','); });
  await expect(page.locator('#out')).toContainText('The interval excludes 1');
  await page.locator('#data').fill(lines.join('\n')); await page.locator('#go').click();
  await expect(page.locator('#out')).toContainText('The interval includes 1');
  await expect(page.locator('#cf-out')).toBeEmpty(); // the old list does not outlive the data it was made for
  expect(errors).toEqual([]);
});
test('changing the measure while it runs drops the unfinished list', async ({ page }) => {
  const errors = await open(page, 'binary-bcg'); await page.locator('#cf-go').click(); await page.locator('#mbin').selectOption('RR');
  await page.waitForTimeout(1500); await expect(page.locator('#cf-out')).toBeEmpty(); expect(errors).toEqual([]);
});
test('single proportions: no conclusion to change, and the page says so', async ({ page }) => {
  await open(page, 'proportion'); await page.locator('#cf-go').click();
  await expect(page.locator('#cf-out')).toContainText("no 'no effect' value"); await expect(page.locator('#cf-out th').last()).toHaveText('Largest move (standard errors)');
});
test('no sideways scroll at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await open(page, 'continuous'); await page.locator('#cf-go').click(); await expect(page.locator('#cf-out table').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
