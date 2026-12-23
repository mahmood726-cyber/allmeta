import { test, expect } from '@playwright/test';
import fs from 'node:fs';

async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/median-to-mean/index.html');
  await page.locator('#un-open').click();
  return errors;
}

test('uncertainty panel: estimate, deterministic, download holds the inputs and the numbers, changing an input clears it', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#scenario').selectOption('C2');
  await page.locator('#n').fill('50'); await page.locator('#a').fill('0.4'); await page.locator('#m').fill('1.2'); await page.locator('#b').fill('9.5');
  await page.locator('#un-run').click();
  await expect(page.locator('#un-out')).toContainText('Standard error of the converted mean');
  const first = await page.locator('#un-out').textContent();
  await page.locator('#un-run').click();
  expect(await page.locator('#un-out').textContent()).toBe(first); // seeded
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#un-dl').click()]);
  const j = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  expect(j.input).toEqual({ n: 50, median: 1.2, min: 0.4, max: 9.5 }); expect(j.seed).toBe(1); expect(j.result.seConverted).toBeGreaterThan(0);
  expect(first).toContain(Number(j.result.seConverted).toPrecision(6));
  await page.locator('#m').fill('1.3');
  await expect(page.locator('#un-out')).toContainText('Inputs changed');
  await expect(page.locator('#un-dl')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('uncertainty panel refuses non-positive values and blank fields in words', async ({ page }) => {
  await open(page);
  await page.locator('#scenario').selectOption('C2');
  await page.locator('#n').fill('50'); await page.locator('#a').fill('-1'); await page.locator('#m').fill('1.2'); await page.locator('#b').fill('9');
  await page.locator('#un-run').click();
  await expect(page.locator('#un-out')).toContainText('positive');
  await page.locator('#a').fill('');
  await page.locator('#un-run').click();
  await expect(page.locator('#un-out')).toContainText('Fill in every field');
});

test('Box-Cox converter option runs from the panel', async ({ page }) => {
  await open(page);
  await page.locator('#scenario').selectOption('C3');
  await page.locator('#n').fill('60'); await page.locator('#q1').fill('0.7'); await page.locator('#m').fill('1.3'); await page.locator('#q3').fill('2.9');
  await page.locator('#un-est').selectOption('bc'); await page.locator('#un-run').click();
  await expect(page.locator('#un-out')).toContainText('Box-Cox mean');
});
