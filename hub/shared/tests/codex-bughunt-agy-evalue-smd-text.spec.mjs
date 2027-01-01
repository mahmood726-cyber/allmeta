import { test, expect } from '@playwright/test';
const APP_URL = '/evalue/index.html';

async function run(page, measure, point, lo, hi) {
  await page.goto(APP_URL);
  await page.locator('#measure').selectOption(measure);
  await page.locator('#point').fill(point);
  await page.locator('#lo').fill(lo);
  await page.locator('#hi').fill(hi);
  await page.locator('#btn-run').click();
  return (await page.locator('#interp').innerText()).replace(/\s+/g, ' ');
}

test('SMD interval sentence does not claim the CI limit is shifted to 1 (null for d is 0)', async ({ page }) => {
  const txt = await run(page, 'SMD', '0.5', '0.2', '0.8');
  expect(txt).toContain('could shift the CI limit nearest the null');
  expect(txt).not.toMatch(/nearest the null to 1\./);
});

test('RR interval sentence is still produced with a sensible null reference', async ({ page }) => {
  const txt = await run(page, 'RR', '2', '1.5', '2.7');
  expect(txt).toContain('could shift the CI limit nearest the null to');
  expect(txt).toContain('2.366');
});
