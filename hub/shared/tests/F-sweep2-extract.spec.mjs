/**
 * F-sweep2-extract.spec.mjs — extract: study labels sent to the meta-analysis bus keep the trial acronym.
 * A plain 80-character cut gave "...Ejection Fraction (DAPA" and "...Ejection Fraction (EMPEROR-Prese".
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('extract example: bus labels are at most 80 characters and end in the trial acronym', async ({ page }) => {
  await page.goto(BASE + '/extract/index.html');
  await page.click('#btn-example');
  await page.waitForTimeout(800);
  await page.click('#btn-to-ma');
  await page.waitForTimeout(400);
  const studies = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')).studies);
  expect(studies.length).toBe(3);
  for (const s of studies) expect(s.label.length).toBeLessThanOrEqual(80);
  const labels = studies.map(s => s.label);
  expect(labels[0]).toMatch(/\(DAPA-HF\)$/);
  expect(labels[1]).toMatch(/\(EMPEROR-Preserved\)$/);
  expect(labels[2]).toMatch(/\(CANVAS\)$/);
  // the numbers do not move
  expect(studies[0].est).toBeCloseTo(-0.3011050927839216, 12);
  expect(studies[1].se).toBeCloseTo(0.06778266535223057, 12);
});

test('a title that ends with a full stop (PubMed) keeps its acronym too', async ({ page }) => {
  await page.goto(BASE + '/extract/index.html');
  await page.waitForFunction(() => window.__almExtract);
  const label = await page.evaluate(() => {
    window.__almExtract.setRecords([{ id: 'x1', title: 'Dapagliflozin in Patients with Heart Failure and Reduced Ejection Fraction and Other Conditions (DAPA-HF).', year: '2019', abstract: 'Hazard ratio 0.74; 95% CI 0.65 to 0.85.' }]);
    return window.__almExtract.busStudies()[0].label;
  });
  expect(label.length).toBeLessThanOrEqual(80);
  expect(label).toMatch(/\(DAPA-HF\)$/);
});
