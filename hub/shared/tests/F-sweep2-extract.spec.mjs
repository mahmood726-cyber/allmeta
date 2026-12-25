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
