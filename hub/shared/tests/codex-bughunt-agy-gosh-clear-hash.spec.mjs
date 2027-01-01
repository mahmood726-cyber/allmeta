// Bug hunt (agy round, c3 F5): after "Clear all" on gosh the address still held the cleared studies, so a reload
// brought them back. The refit of an empty list returns before the address is written.
import { test, expect } from '@playwright/test';
const ROWS = '0.12, 0.08, Custom1\n0.24, 0.10, Custom2\n0.36, 0.12, Custom3\n0.48, 0.14, Custom4';
async function clearAll(page) {
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
}
async function enter(page) {
  await page.goto(new URL('/gosh/index.html', test.info().project.use.baseURL).href);
  await page.locator('#src').fill(ROWS);
  await page.locator('#btn-run').click();
  await page.waitForFunction(() => window._almLastGosh && window._almLastGosh() && window._almLastGosh().k === 4);
}
test('gosh Clear all removes the cleared studies from the address, so a reload does not bring them back', async ({ page }) => {
  await enter(page);
  expect(await page.evaluate(() => location.hash)).not.toBe('');
  await clearAll(page);
  await expect(page.locator('#src')).toHaveValue('');
  expect(await page.evaluate(() => location.hash)).toBe('');
  await page.reload();
  expect(await page.locator('#src').inputValue()).not.toBe(ROWS);
  const res = await page.evaluate(() => window._almLastGosh && window._almLastGosh());
  expect(res && res.k).not.toBe(4);
});
test('gosh Undo after Clear all restores the studies and the address', async ({ page }) => {
  await enter(page);
  await clearAll(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#src')).toHaveValue(ROWS);
  expect(await page.evaluate(() => location.hash)).not.toBe('');
});
