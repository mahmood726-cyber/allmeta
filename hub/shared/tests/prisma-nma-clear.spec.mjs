/**
 * prisma-nma-clear.spec.mjs — "Clear all" must stay cleared after the v1 -> v2 renumbering.
 *
 * The page migrates answers saved under the old layout (allmeta:prisma-nma:v1) into
 * allmeta:prisma-nma:v2 when v2 is absent. If Clear all removed only v2, the next load
 * found v2 missing, migrated v1 again and brought the cleared answers back.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/prisma-nma/';

test('Clear all after a v1 migration survives a reload', async ({ page }) => {
  await page.goto(APP_URL);
  await page.evaluate(() => {
    localStorage.removeItem('allmeta:prisma-nma:v2');
    localStorage.setItem('allmeta:prisma-nma:v1', JSON.stringify({ '1': 'old title answer', '20': 'old chars' }));
  });
  await page.reload();
  await expect(page.locator('textarea[data-num="1"]')).toHaveValue('old title answer');
  await expect(page.locator('textarea[data-num="18"]')).toHaveValue('old chars');

  page.once('dialog', d => d.accept());
  await page.click('#clearAll');
  await expect(page.locator('textarea[data-num="1"]')).toHaveValue('');
  await page.reload();
  await expect(page.locator('textarea[data-num="1"]')).toHaveValue('');
  await expect(page.locator('textarea[data-num="18"]')).toHaveValue('');
  await expect(page.locator('#migrateNote')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('allmeta:prisma-nma:v1'))).toBeNull();
});
