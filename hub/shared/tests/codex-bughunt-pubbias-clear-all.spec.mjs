// Codex bug hunt a3: "Clear all" on pubbias-tests left all ten rows and the Egger / trim-and-fill results,
// because the shared Clear calls restore({}) and restore only assigned fields that exist on the snapshot.
import { test, expect } from '@playwright/test';
async function clearAll(page) {
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
}
test('pubbias-tests Clear all empties the input and the results, and Undo restores them', async ({ page }) => {
  await page.goto(new URL('/pubbias-tests/index.html', test.info().project.use.baseURL).href);
  await page.waitForFunction(() => !!window._almLastPubbias && !!window._almLastPubbias());
  const before = await page.locator('#src').inputValue();
  expect(before.trim().split('\n').length).toBeGreaterThanOrEqual(10);
  await clearAll(page);
  await expect(page.locator('#src')).toHaveValue('');
  const res = await page.evaluate(() => window._almLastPubbias());
  expect(res && res.k).toBeFalsy();
  expect(await page.locator('body').innerText()).not.toMatch(/Egger[^\n]*5\.0/);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#src')).toHaveValue(before);
  expect((await page.evaluate(() => window._almLastPubbias())).k).toBe(10);
});
