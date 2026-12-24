/**
 * prisma-flow-thousands.spec.mjs: the flow diagram prints counts with thousands
 * separators, as PRISMA2020 (R, PRISMA_data() uses scales::comma) does.
 * Reference: PRISMA2020 1.1.5 prints "Databases (n = 2,019)", "Records screened (n = 2,002)".
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/prisma-flow/';

test('counts of 1,000 or more carry thousands separators in the drawn diagram', async ({ page }) => {
  await page.goto(APP_URL);
  await page.evaluate(() => localStorage.setItem('prisma-flow-v1', JSON.stringify({
    db: 2019, reg: 0, removed: 17, screened: 2002, excludedScreen: 1619, sought: 383,
    notRetrieved: 0, assessed: 383, excludedEligible: 283, studies: 100, reports: 100, title: '' })));
  await page.reload();
  const texts = await page.evaluate(() => [...document.querySelectorAll('#svg-host svg text')].map(t => t.textContent.replace(/\s+/g, ' ').trim()));
  const all = texts.join(' | ');
  expect(all).toContain('Databases (n = 2,019)');
  expect(all).toContain('Total identified (n = 2,019)');
  expect(all).toContain('(n = 2,002)');
  expect(all).toContain('(n = 1,619)');
  expect(all).toContain('(n = 383)');
  expect(all).toContain('Studies included in review (n = 100)');
});
