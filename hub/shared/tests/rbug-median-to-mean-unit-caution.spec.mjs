// median-to-mean "More methods" panel in the browser: QE keeps the estmeansd numbers, and rows whose value depends on
// the measurement unit carry a visible caution (row note + status line + CSV). Decision of 24 Dec 2026.
// Unit pins: unit/rbug-w2-dose-median-to-mean-unit-caution.test.mjs.
import { test, expect } from '@playwright/test';

const csv = c => 'study,n,min,q1,median,q3,max\n' + [['A', 40, 2, 5, 8, 12, 30], ['D', 200, 1, 4, 6, 9, 14]]
  .map(r => [r[0], r[1], ...r.slice(2).map(v => +(v * c).toPrecision(12))].join(',')).join('\n');
async function run(page, c, method) {
  await page.goto('/median-to-mean/index.html');
  await page.locator('#fm-open').click();
  await page.locator('#fm-input').fill(csv(c));
  await page.locator('#fm-mean').selectOption(method);
  await page.locator('#fm-sd').selectOption(method);
  await page.locator('#fm-test').uncheck();
  await page.locator('#fm-run').click();
  await expect(page.locator('#fm-body tr')).toHaveCount(2);
  return page.evaluate(() => window.__almM2MFivenumBatch());
}

test('QE, units 10,000 times smaller: estmeansd values shown, with a unit caution on the row, in the status line and in the CSV', async ({ page }) => {
  test.setTimeout(120_000);
  const res = await run(page, 1e-4, 'qe');
  expect(res.unitDependent).toBeGreaterThanOrEqual(1);
  expect(res.rows[0].unitCheck.differs).toBe(true);
  expect(Math.abs(res.rows[0].mean / 1e-4 - 9.2748)).toBeLessThan(1e-3);          // estmeansd's value in this unit, unchanged
  expect(Math.abs(res.rows[0].unitCheck.mean / 1e-4 - 9.8316)).toBeLessThan(1e-3); // the unit-free comparison
  await expect(page.locator('#fm-body tr').first()).toContainText('depends on the unit of measurement');
  await expect(page.locator('#fm-status')).toContainText('Unit caution');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#fm-download-csv').click()]);
  const text = (await (await dl.createReadStream()).toArray()).join('');
  expect(text).toMatch(/depends on the unit of measurement/);
});

test('QE, entered unit: shown and unit-free values agree, so there is no caution', async ({ page }) => {
  test.setTimeout(120_000);
  const res = await run(page, 1, 'qe');
  expect(res.unitDependent).toBe(0);
  await expect(page.locator('#fm-body')).not.toContainText('depends on the unit of measurement');
  await expect(page.locator('#fm-status')).not.toContainText('Unit caution');
});

test('closed-form default: no unit check and no caution in any unit', async ({ page }) => {
  test.setTimeout(120_000);
  const res = await run(page, 1e-4, 'default');
  expect(res.unitDependent).toBe(0);
  expect(res.rows.every(r => r.unitCheck === null)).toBe(true);
  await expect(page.locator('#fm-status')).not.toContainText('Unit caution');
});
