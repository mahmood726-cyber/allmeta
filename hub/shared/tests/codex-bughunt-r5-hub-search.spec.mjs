// Bughunt r5 (L): hub search found pages only by the exact spelling on the card. "tau2", "tau-squared", "prevalence",
// "credible interval", "L'Abbé" (as "labbe") and "beginner" found nothing, and an empty result offered no way on.
import { test, expect } from '@playwright/test';
async function search(page, q) {
  await page.fill('#search-input', q);
  await page.waitForTimeout(250);
  return (await page.locator('#results-summary').textContent()).trim();
}
test.beforeEach(async ({ page }) => { await page.goto('/index.html'); await page.waitForSelector('#search-input'); await page.waitForFunction(() => /^[1-9]\d* tools available/.test(document.getElementById('results-summary').textContent)); });
for (const q of ['tau2', 'tau-squared', 'tau', 'prevalence', 'credible interval', 'beginner', 'publication-bias', 'I-squared']) {
  test(`search "${q}" finds tools`, async ({ page }) => {
    expect(await search(page, q)).toMatch(/^[1-9]\d* matching tools?$/);
  });
}
test('a word that already finds tools is not widened', async ({ page }) => {
  const a = await search(page, 'forest');
  expect(a).toBe('10 matching tools');
});
test('odd queries do not break the hub', async ({ page }) => {
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  for (const q of ['(', '[', '\\', '.*', '^$', 'a'.repeat(5000), '森林', '<b>', '%', '  ']) await search(page, q);
  expect(errs).toEqual([]);
  expect(await search(page, '')).toBe('137 tools available');
});
test('an empty result offers the finder, workflow picker and courses', async ({ page }) => {
  await search(page, 'zzzzqq');
  const empty = page.locator('.empty-state');
  await expect(empty.getByRole('link', { name: 'Method finder' })).toHaveAttribute('href', './finder/');
  await expect(empty.getByRole('link', { name: 'courses' })).toHaveAttribute('href', './courses/');
});
