/**
 * prisma-checklist-behavior.spec.mjs: "Load JSON" restores the saved
 * checklist. Before, it merged the file into whatever was on screen, so items
 * the file leaves blank kept the previous checklist's answers.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/prisma-checklist/';

async function loadJson(page, obj) {
  // A user reaches the hidden file input through the Load JSON button, so focus
  // has left any field being edited; blur it the same way here.
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.setInputFiles('#file', {
    name: 'review-b.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(obj)),
  });
}

test.describe('prisma-checklist', () => {
  test('Load JSON replaces the on-screen checklist', async ({ page }) => {
    await page.goto(APP_URL);
    // Review A in progress: items 1 and 2 done, location noted for 1
    await page.selectOption('#status-1', 'yes');
    await page.fill('#loc-1', 'p. 1, title');
    await page.selectOption('#status-2', 'yes');
    await expect(page.locator('#c-done')).toHaveText('2');
    // Load review B's saved file, which only has item 3
    await loadJson(page, { '3': { status: 'no', location: '' } });
    await expect(page.locator('#status-3')).toHaveValue('no');
    await expect(page.locator('#status-1')).toHaveValue('');
    await expect(page.locator('#status-2')).toHaveValue('');
    await expect(page.locator('#loc-1')).toHaveValue('');
    await expect(page.locator('#c-done')).toHaveText('0');
  });

  test('export then load round-trips', async ({ page }) => {
    await page.goto(APP_URL);
    await page.selectOption('#status-5', 'partial');
    await page.fill('#loc-5', 'Methods 2.1');
    await page.selectOption('#status-27', 'na');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-save')]);
    const saved = JSON.parse(readFileSync(await dl.path(), 'utf8'));
    await page.click('#btn-clear');
    await loadJson(page, saved);
    await expect(page.locator('#status-5')).toHaveValue('partial');
    await expect(page.locator('#loc-5')).toHaveValue('Methods 2.1');
    await expect(page.locator('#status-27')).toHaveValue('na');
    await expect(page.locator('#c-partial')).toHaveText('1');
  });
});
