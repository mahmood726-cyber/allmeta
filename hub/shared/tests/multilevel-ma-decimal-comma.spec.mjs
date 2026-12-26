// Rows with decimal commas and commas between fields ("1, 0,35, 0,12") were read as effect 0, SE 35 and pooled as
// 0.000 [-22.417, 22.417] beside a warning. They are refused with the line number; ";" rows are still corrected.
import { test, expect } from '@playwright/test';

const ROWS = [['1', '0,35', '0,12'], ['1', '0,28', '0,11'], ['2', '0,18', '0,09'], ['2', '0,22', '0,10'], ['3', '0,50', '0,15']];
const text = sep => ROWS.map(r => r.join(sep)).join('\n');
const fit = async (page, v) => { await page.locator('#src').fill(v); await page.locator('#btn-run').click(); };

test.beforeEach(async ({ page }) => { await page.goto('/multilevel-ma/index.html'); });

for (const sep of [', ', ','])
  test(`decimal commas with "${sep}" between fields are refused by line, and no result is left on screen`, async ({ page }) => {
    await fit(page, text(sep));
    await expect(page.locator('#parse-msg')).toContainText('line 1: 5 columns with numbers that may be split at a decimal comma');
    await expect(page.locator('#parse-msg')).toContainText('use "." for decimals or separate the fields with ";"');
    await expect(page.locator('#summary')).toContainText('no result is shown');
    await expect(page.locator('#summary')).not.toContainText('pooled estimate');
    await expect(page.locator('#body tr')).toHaveCount(0);
    expect(await page.evaluate(() => window._almLastMlma())).toBeNull();
    await page.locator('#alm-plus-run').click();
    await expect(page.locator('#alm-plus-status')).toContainText('Extras refused: Row 1: 5 columns');
  });

test('the same rows separated by ";" are read as the point version is', async ({ page }) => {
  await fit(page, text('; '));
  const semi = await page.evaluate(() => window._almLastMlma());
  await fit(page, ROWS.map(r => r.map(x => x.replace(',', '.')).join(', ')).join('\n'));
  const point = await page.evaluate(() => window._almLastMlma());
  expect(semi.k).toBe(5);
  expect([semi.mu, semi.seMu]).toEqual([point.mu, point.seMu]);
});

test('one refused row among good rows is left out and named', async ({ page }) => {
  await fit(page, 'A, 0,35, 0,12\n' + ROWS.map(r => r.map(x => x.replace(',', '.')).join(', ')).join('\n'));
  await expect(page.locator('#parse-msg')).toContainText('1 line(s) not used — line 1:');
  expect((await page.evaluate(() => window._almLastMlma())).k).toBe(5);
});

test('a CSV with whole-number SEs and year labels loads, and the correlated effects panel still reads it', async ({ page }) => {
  await page.evaluate(() => window.__almLoad([['A', 5, 2, 2020], ['A', 4, 1, 2021], ['B', 3, 2, 2019], ['B', 6, 1, 2022], ['C', 2, 1, 2018]]
    .map(([study, effect, SE, label]) => ({ study, effect: String(effect), SE: String(SE), label: String(label) }))));
  await page.locator('#btn-run').click();
  expect((await page.evaluate(() => window._almLastMlma())).k).toBe(5);
  await page.getByRole('button', { name: 'Fit correlated effects model' }).click();
  await expect(page.locator('#alm-che [role=status]')).toContainText('k = 5 effect sizes in 3 studies');
});

test('the way out that the refusal names for a whole-number SE is read', async ({ page }) => {
  const rows = se => `A, 5, ${se}, 2020\nA, 4.5, 1.5, a\nB, 3, 1.2, b\nC, 2, 1.1, c`;
  await fit(page, rows('2'));
  await expect(page.locator('#parse-msg')).toContainText('If SE 2 was meant, write it as 2.0');
  expect((await page.evaluate(() => window._almLastMlma())).k).toBe(3);
  await fit(page, rows('2.0'));
  expect((await page.evaluate(() => window._almLastMlma())).k).toBe(4);
});
