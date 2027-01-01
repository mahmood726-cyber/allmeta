// Codex bug hunt a3: "Clear all" on limit-ma left the ten rows and the FE/RE/limit estimates: the shared Clear
// calls restore({}), and restore skipped the input because snap.src was undefined.
import { test, expect } from '@playwright/test';
async function clearAll(page) {
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
}
test('limit-ma Clear all empties the input and the results, and Undo restores them', async ({ page }) => {
  await page.goto(new URL('/limit-ma/index.html', test.info().project.use.baseURL).href);
  await page.waitForFunction(() => !!window._almLastLimit && !!window._almLastLimit());
  const before = await page.locator('#src').inputValue();
  expect(before.trim().split('\n').length).toBeGreaterThanOrEqual(10);
  await clearAll(page);
  await expect(page.locator('#src')).toHaveValue('');
  expect(await page.evaluate(() => window._almLastLimit())).toBeFalsy();
  expect(await page.locator('body').innerText()).not.toMatch(/0\.412/);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#src')).toHaveValue(before);
  expect(await page.evaluate(() => window._almLastLimit())).toBeTruthy();
});
