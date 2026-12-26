/**
 * Every included study has at least one report. 100 included studies with 0 reports was drawn
 * without a warning, because the check was skipped when reports was 0. A blank field is not 0.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const BASE = { db: 2019, removed: 17, screened: 2002, 'excluded-screen': 1619, sought: 383,
  assessed: 383, 'excluded-eligible': 283, studies: 100 };

const banner = async (page) => (await page.textContent('#warn-banner')).trim();
test.beforeEach(async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/prisma-flow/');
  for (const [k, v] of Object.entries(BASE)) await page.fill('#f-' + k, String(v));
});

test('100 studies with 0 reports is warned about', async ({ page }) => {
  await expect(page.locator('#f-reports')).toHaveValue('0');
  expect(await banner(page)).toContain('Studies included (100) cannot exceed reports of included studies (0).');
  await page.fill('#f-reports', '100');
  expect(await banner(page)).toBe('');
});

test('a blank reports field is not read as 0 by the check', async ({ page }) => {
  await page.fill('#f-reports', '');
  expect(await banner(page)).toBe('');
});

test('no studies and no reports is warned about while assessed reports are unaccounted for, and not when all were excluded', async ({ page }) => {
  await page.fill('#f-studies', '0');
  expect(await banner(page)).toContain('Reports of included studies (0) should equal assessed (383) minus excluded with reasons (283) = 100.');
  await page.fill('#f-excluded-eligible', '383');
  expect(await banner(page)).toBe('');
});

test('a blank count stays blank after a reload and in the exported file; 0 stays 0', async ({ page }) => {
  await page.fill('#f-reports', '');
  expect(await banner(page)).toBe('');
  const d = page.waitForEvent('download');
  await page.locator('#btn-json').click();
  const file = await (await d).path();
  await page.reload();
  await expect(page.locator('#f-reports')).toHaveValue('');
  await expect(page.locator('#f-not-retrieved')).toHaveValue('0');
  expect(await banner(page)).toBe('');
  await page.fill('#f-reports', '7');
  await page.locator('#file-import').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: fs.readFileSync(file) });
  await expect(page.locator('#f-reports')).toHaveValue('');
  expect(await banner(page)).toBe('');
});

test('fewer reports than studies still warns, more reports than studies does not', async ({ page }) => {
  await page.fill('#f-reports', '99');
  expect(await banner(page)).toContain('Studies included (100) cannot exceed reports of included studies (99).');
  await page.fill('#f-studies', '90');
  await page.fill('#f-reports', '100');
  expect(await banner(page)).toBe('');
});

test('100 reports with 0 studies is warned about; a blank studies field is not', async ({ page }) => {
  await page.fill('#f-reports', '100');
  await page.fill('#f-studies', '0');
  expect(await banner(page)).toContain('Reports of included studies (100) but studies included is 0; every report belongs to a study.');
  await page.fill('#f-studies', '');
  expect(await banner(page)).toBe('');
});
