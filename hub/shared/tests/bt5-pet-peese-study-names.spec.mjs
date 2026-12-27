/**
 * pet-peese: the study names given to the page (shared bus, pasted third column, CSV upload) are the names it saves to
 * the shared bus and hands to "Verify in R". They were replaced by "Study 1", "Study 2", ... so every later page
 * (forest plot, paper, review project) lost which study each effect belongs to.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/pet-peese/';
const STUDIES = [
  { label: 'Alpha 2001', est: -0.5, se: 0.2 }, { label: 'Smith, 2010', est: -0.1, se: 0.15 },
  { label: 'Lee "B" 2003', est: 0.2, se: 0.25 }, { label: '2004 Delta', est: -0.3, se: 0.1 },
];
const envelope = { _schema: 'ma-studies-v1', _savedAt: '2026-12-26T00:00:00.000Z', studies: STUDIES };
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1') || '{"studies":[]}')
  .studies.map((s) => ({ label: s.label, est: s.est, se: s.se })));

test('load from the bus, then save: same names, effects and SEs', async ({ page }) => {
  await page.goto(URL);
  await page.evaluate((e) => localStorage.setItem('ma-studies-v1', JSON.stringify(e)), envelope);
  await page.click('#btn-bus-load');
  expect(await page.evaluate(() => window.__almValidatorStudies())).toEqual(STUDIES);
  await page.evaluate(() => localStorage.removeItem('ma-studies-v1'));
  await page.click('#btn-bus-save');
  expect(await saved(page)).toEqual(STUDIES);
});

test('pasted names are kept; a row without a name still gets its number', async ({ page }) => {
  await page.goto(URL);
  await page.fill('#src', '-0.5, 0.2, Alpha 2001\n-0.1; 0.15; "Smith; 2010"\n0.2 0.25\n-0.3\t0.1\tDelta 2004');
  await page.click('#btn-run');
  expect((await page.evaluate(() => window.__almValidatorStudies())).map((s) => s.label))
    .toEqual(['Alpha 2001', 'Smith; 2010', 'Study 3', 'Delta 2004']);
});

test('names from an uploaded CSV are kept', async ({ page }) => {
  await page.goto(URL);
  await page.evaluate((rows) => window.__almLoad(rows), STUDIES.map((s) => ({ study: s.label, yi: s.est, sei: s.se })));
  expect(await page.evaluate(() => window.__almValidatorStudies())).toEqual(STUDIES);
});
