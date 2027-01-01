// Bug hunt (agy round, c3 F4): after "Clear all" on pubbias-tests the address still held the cleared studies, so a
// reload brought them back. The refit of an empty list returns before the address is written.
import { test, expect } from '@playwright/test';
const ROWS = '0.11, 0.09\n0.22, 0.11\n0.33, 0.13\n0.44, 0.15\n0.55, 0.17\n0.66, 0.19';
async function clearAll(page) {
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
}
test('pubbias-tests Clear all removes the cleared studies from the address, so a reload does not bring them back', async ({ page }) => {
  await page.goto(new URL('/pubbias-tests/index.html', test.info().project.use.baseURL).href);
  await page.locator('#src').fill(ROWS);
  await page.locator('#btn-run').click();
  await page.waitForFunction(() => window._almLastPubbias && window._almLastPubbias() && window._almLastPubbias().k === 6);
  expect(await page.evaluate(() => location.hash)).not.toBe('');
  await clearAll(page);
  await expect(page.locator('#src')).toHaveValue('');
  expect(await page.evaluate(() => location.hash)).toBe('');
  await page.reload();
  expect(await page.locator('#src').inputValue()).not.toBe(ROWS);
  const res = await page.evaluate(() => window._almLastPubbias && window._almLastPubbias());
  expect(res && res.k).not.toBe(6);
});
test('pubbias-tests Undo after Clear all restores the studies and the address', async ({ page }) => {
  await page.goto(new URL('/pubbias-tests/index.html', test.info().project.use.baseURL).href);
  await page.locator('#src').fill(ROWS);
  await page.locator('#btn-run').click();
  await page.waitForFunction(() => window._almLastPubbias && window._almLastPubbias() && window._almLastPubbias().k === 6);
  await clearAll(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#src')).toHaveValue(ROWS);
  expect(await page.evaluate(() => location.hash)).not.toBe('');
});
