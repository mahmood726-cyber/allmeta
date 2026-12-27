/**
 * The search log on the PRISMA flow page is typed work: it must survive a reload and the JSON round trip, and importing
 * another review's file must not leave the previous review's log or counts behind.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const APP = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '') + '/prisma-flow/';
const LOG = 'MEDLINE, 1245\nEmbase \u2013 é, 1832\nClinicalTrials.gov, 187, register';
const load = (page, o) => page.setInputFiles('#file-import', { name: 'r.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o)) });

test('the search log survives a reload, and a count corrected by hand afterwards is kept', async ({ page }) => {
  await page.goto(APP);
  await page.fill('#f-search-log', LOG);
  await expect(page.locator('#f-db')).toHaveValue('3077');
  await page.fill('#f-db', '3070');
  await page.reload();
  await expect(page.locator('#f-search-log')).toHaveValue(LOG);
  await expect(page.locator('#f-db')).toHaveValue('3070');
  await expect(page.locator('#f-reg')).toHaveValue('187');
});

test('the JSON file carries the search log', async ({ page }) => {
  await page.goto(APP);
  await page.fill('#f-search-log', LOG);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#btn-json')]);
  const saved = JSON.parse(readFileSync(await d.path(), 'utf8'));
  expect(saved.searchLog).toBe(LOG);
  page.on('dialog', (x) => x.accept());
  await page.click('#btn-reset');
  await expect(page.locator('#f-search-log')).toHaveValue('');
  await load(page, saved);
  await expect(page.locator('#f-search-log')).toHaveValue(LOG);
  await expect(page.locator('#f-db')).toHaveValue('3077');
});

test('importing another review replaces the old log, its warnings and the counts the file does not hold', async ({ page }) => {
  await page.goto(APP);
  await page.fill('#f-studies', '99');
  await page.fill('#f-search-log', 'MEDLINE, about 1800');
  await load(page, { db: 10, reg: 2, removed: 1, screened: 11 });
  await expect(page.locator('#svg-host svg')).toBeVisible();
  await expect(page.locator('#f-search-log')).toHaveValue('');
  await expect(page.locator('#f-db')).toHaveValue('10');
  await expect(page.locator('#f-studies')).toHaveValue('0');
});

test('a JSON file that is not a flow file changes nothing and says so', async ({ page }) => {
  await page.goto(APP);
  await page.fill('#f-db', '55');
  const said = page.waitForEvent("dialog", { timeout: 5000 }).then(async (d) => { const m = d.message(); await d.accept(); return m; });
  await load(page, { items: [1, 2] });
  expect(await said).toMatch(/no PRISMA flow counts/);
  await expect(page.locator('#f-db')).toHaveValue('55');
});
