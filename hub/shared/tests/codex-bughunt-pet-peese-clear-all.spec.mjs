// Codex bug hunt a3: "Clear all" on pet-peese emptied the inputs but left the previous funnel plot, and the URL
// hash kept the ten cleared rows, so a reload brought them back.
import { test, expect } from '@playwright/test';
async function clearAll(page) {
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
}
test('pet-peese Clear all empties the funnel and the address, so a reload stays empty', async ({ page }) => {
  await page.goto(new URL('/pet-peese/index.html', test.info().project.use.baseURL).href);
  await page.waitForFunction(() => !!window._almLastPET && !!window._almLastPET());
  await page.evaluate(() => { localStorage.clear(); });
  expect(await page.locator('#funnel').evaluate(e => e.children.length)).toBeGreaterThan(0);
  await clearAll(page);
  await expect(page.locator('#src')).toHaveValue('');
  await expect(page.locator('#res-body')).toContainText('Need at least 3 studies');
  expect(await page.locator('#funnel').evaluate(e => e.children.length)).toBe(0);
  const hash = await page.evaluate(() => location.hash);
  if (hash.length > 1) {
    const state = await page.evaluate(() => JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(1))))));
    expect(state.data || '').toBe('');
  }
  await page.reload();
  await expect(page.locator('#src')).toHaveValue('');
  expect(await page.locator('#funnel').evaluate(e => e.children.length)).toBe(0);
});
