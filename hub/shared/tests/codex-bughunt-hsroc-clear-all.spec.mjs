// Codex bug hunt a3: "Clear all" on hsroc emptied the screen but left the 7-study analysis in the URL hash and in
// localStorage ("hsroc-v1"), so a reload restored K=7 and the pooled Se 80.6%.
import { test, expect } from '@playwright/test';
async function clearAll(page) {
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
}
test('hsroc Clear all replaces the saved state, so a reload stays empty', async ({ page }) => {
  await page.goto(new URL('/hsroc/index.html', test.info().project.use.baseURL).href);
  await expect(page.locator('#stats-wrap')).toContainText('k studies');
  await clearAll(page);
  await expect(page.locator('#f-data')).toHaveValue('');
  await expect(page.locator('#stats-wrap .stat')).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('hsroc-v1') || '{}'));
  expect(saved.data || '').toBe('');
  const hash = await page.evaluate(() => location.hash);
  if (hash.length > 1) {
    const state = await page.evaluate(() => JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(1))))));
    expect(state.data || '').toBe('');
  }
  await page.reload();
  await expect(page.locator('#f-data')).toHaveValue('');
  await expect(page.locator('#stats-wrap .stat')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('80.6');
});
