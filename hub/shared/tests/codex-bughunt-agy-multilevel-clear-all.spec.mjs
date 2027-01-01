// Bug hunt (agy round, c3 F2): "Clear all" on multilevel-ma did nothing. The shared Clear calls restore({}) and
// restore only assigned #src when snap.src existed, so the 13 rows, the forest and the share link all stayed.
import { test, expect } from '@playwright/test';
async function clearAll(page) {
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
}
test('multilevel-ma Clear all empties the box, the forest and the address', async ({ page }) => {
  await page.goto(new URL('/multilevel-ma/index.html', test.info().project.use.baseURL).href);
  await expect(page.locator('#summary')).toContainText('pooled estimate');
  const before = await page.locator('#src').inputValue();
  expect(before.trim().split('\n').length).toBeGreaterThanOrEqual(10);
  expect(await page.locator('#forest').evaluate(e => e.children.length)).toBeGreaterThan(0);
  await clearAll(page);
  await expect(page.locator('#src')).toHaveValue('');
  await expect(page.locator('#summary')).not.toContainText('pooled estimate');
  expect(await page.locator('#forest').evaluate(e => e.children.length)).toBe(0);
  expect(await page.evaluate(() => location.hash)).toBe('');
});
test('multilevel-ma Undo after Clear all restores the rows and the result', async ({ page }) => {
  await page.goto(new URL('/multilevel-ma/index.html', test.info().project.use.baseURL).href);
  await expect(page.locator('#summary')).toContainText('pooled estimate');
  const before = await page.locator('#src').inputValue();
  await clearAll(page);
  await expect(page.locator('#src')).toHaveValue('');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#src')).toHaveValue(before);
  await expect(page.locator('#summary')).toContainText('pooled estimate');
});
