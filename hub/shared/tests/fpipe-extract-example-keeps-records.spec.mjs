/**
 * Review pipeline hand-off (SENTENCES item 4): Extract's "Load example" replaced the records the user had
 * imported from Screen, with no warning, and wrote the example over the saved project.
 * Also: the evidence label sent to the meta-analysis bus was cut mid-word at 80 characters.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL_ = ALM_BASE_URL + '/extract/';

const REAL = [
  { id: 'r1', title: 'A real screened trial', year: '2020', abstract: 'In this randomized trial, 200 patients with asthma received drug (n=100) or placebo (n=100). Hazard ratio 0.70; 95% CI 0.50 to 0.98.' },
  { id: 'r2', title: 'Another screened trial', year: '2021', abstract: 'Randomized trial of 300 adults with asthma. Odds ratio 0.80; 95% CI 0.60 to 1.07.' },
];

test('Load example does not silently replace imported records', async ({ page }) => {
  await page.goto(URL_);
  await page.waitForFunction(() => window.__almExtract);
  await page.evaluate((r) => window.__almExtract.setRecords(r), REAL);
  let asked = '';
  page.on('dialog', async (d) => { asked = d.message(); await d.dismiss(); });
  await page.click('#btn-example');
  expect(asked, 'a confirmation naming the records that would be replaced').toMatch(/replace/i);
  const ids = await page.evaluate(() => window.__almExtract.envelope().records.map((r) => r.id));
  expect(ids).toEqual(['r1', 'r2']);
});

test('Load example still works when accepted, and with no records it needs no prompt', async ({ page }) => {
  await page.goto(URL_);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__almExtract);
  let asked = 0;
  page.on('dialog', async (d) => { asked++; await d.accept(); });
  await page.click('#btn-example');
  expect(asked).toBe(0);
  expect(await page.evaluate(() => window.__almExtract.envelope().records.length)).toBe(3);
  await page.evaluate((r) => window.__almExtract.setRecords(r), REAL);
  await page.click('#btn-example');
  expect(asked).toBe(1);
  expect(await page.evaluate(() => window.__almExtract.envelope().records.length)).toBe(3);
});

test('a long study label sent to the bus is shortened at a word and keeps the trial acronym (#1926)', async ({ page }) => {
  await page.goto(URL_);
  await page.waitForFunction(() => window.__almExtract);
  const title = 'Dapagliflozin in Patients with Heart Failure and Reduced Ejection Fraction: a long registered title of a real trial (DAPA-HF)';
  expect(title.length).toBeGreaterThan(100);
  const label = await page.evaluate((t) => {
    window.__almExtract.setRecords([{ id: 'x1', title: t, year: '2019', abstract: 'Randomized trial of 4744 patients with heart failure. Hazard ratio 0.74; 95% CI 0.65 to 0.85.' }]);
    const s = window.__almExtract.busStudies(); return s.length ? s[0].label : null;
  }, title);
  expect(label.length).toBeLessThanOrEqual(80);
  expect(label).toMatch(/^Dapagliflozin in Patients with Heart Failure .*\u2026 \(DAPA-HF\)$/);
});
