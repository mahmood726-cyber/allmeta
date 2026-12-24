// Anytime-valid view on the sequential-ma page: shown for y_cum/se_cum/n_cum rows, numbers equal the engine, hidden otherwise.
import { test, expect } from '@playwright/test';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/sequential-ma/index.html');
  await expect(page.locator('#looks tbody tr')).not.toHaveCount(0);
  return errors;
}

test('default magnesium example: anytime-valid table matches the engine and the plain-English lead is present', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#anytime-panel')).toBeVisible();
  await expect(page.locator('#anytime-looks tbody tr')).toHaveCount(4);
  const expected = await page.evaluate(() => {
    const rows = [[-1.080435, 0.353405], [-0.764204, 0.261630], [-0.893485, 0.197228], [-0.510732, 0.117643]].map(([est, se]) => ({ est, se }));
    const seq = window.AlmAnytime.sequence(rows, { alpha: 0.05, plannedInfo: 4011 * (1 / (0.117643 * 0.117643)) / 4342 });
    return seq.looks.map(l => [l.lo.toFixed(3), l.hi.toFixed(3)]);
  });
  for (let i = 0; i < 4; i++) {
    const cell = await page.locator('#anytime-looks tbody tr').nth(i).locator('td').nth(3).textContent();
    expect(cell).toBe(`${expected[i][0]} to ${expected[i][1]}`);
  }
  await expect(page.locator('#anytime-lead')).not.toBeEmpty();
  await expect(page.locator('#anytime-plot polygon')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('both intervals are shown at the last look and are proper (lower below upper)', async ({ page }) => {
  await open(page);
  const row = page.locator('#anytime-looks tbody tr').last();
  const parse = t => t.split(' to ').map(Number);
  const any = parse(await row.locator('td').nth(3).textContent()), tsa = parse(await row.locator('td').nth(4).textContent());
  expect(any[0]).toBeLessThan(any[1]); expect(tsa[0]).toBeLessThan(tsa[1]);
});

test('rows given as t, z carry no SE, so the view is hidden rather than guessed', async ({ page }) => {
  await open(page);
  await page.locator('#src').fill('0.25, 1.2\n0.5, 1.9\n1.0, 2.4');
  await page.locator('#btn-run').click();
  await expect(page.locator('#looks tbody tr')).toHaveCount(3);
  await expect(page.locator('#anytime-panel')).toBeHidden();
});

test('a clear effect is called, a null is not, and bad input clears the panel', async ({ page }) => {
  await open(page);
  await page.locator('#f-ris').fill('2000');
  await page.locator('#src').fill('0.40, 0.10, 400\n0.38, 0.07, 800\n0.41, 0.05, 1600');
  await page.locator('#btn-run').click();
  await expect(page.locator('#anytime-lead')).toContainText('excludes 0');
  await page.locator('#src').fill('0.02, 0.10, 400\n-0.03, 0.07, 800\n0.01, 0.05, 1600');
  await page.locator('#btn-run').click();
  await expect(page.locator('#anytime-lead')).toContainText('still includes 0');
  await page.locator('#src').fill('');
  await page.locator('#btn-run').click();
  await expect(page.locator('#anytime-panel')).toBeHidden();
});

test('no sideways scroll on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('the level in the table follows alpha, and the page says the RIS must be fixed in advance', async ({ page }) => {
  await open(page);
  await expect(page.locator('#anytime-level')).toHaveText('Anytime-valid 95% sequence');
  await page.locator('#f-alpha').fill('0.01');
  await expect(page.locator('#anytime-level')).toHaveText('Anytime-valid 99% sequence');
  await expect(page.locator('#anytime-panel')).toContainText('fixed before the first look');
});
