import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const dir = new URL('./fixtures/rr-boundary/', import.meta.url);
const raw = readFileSync(new URL('armsc.csv',dir),'utf8');
const wide = readFileSync(new URL('widec.csv',dir));
const R = JSON.parse(readFileSync(new URL('reference.json',dir),'utf8'));

test('front-door RR plan keeps the all-event studies and displays the R result', async ({page}) => {
  await page.goto('/analyse-my-data/');
  await page.locator('#data').fill(raw);
  await page.locator('#go-plan').click();
  await page.locator('#pl-main-measure').selectOption('RR');
  await page.locator('#pl-main-reference').selectOption('Incremental');
  await page.locator('#pl-main-model').selectOption('random');
  await page.locator('#pl-main-estimator').selectOption('REML');
  await page.locator('#plan-run').click();
  await expect(page.locator('body')).toContainText('12 studies, 7 treatments');
  await expect(page.locator('body')).toContainText('0.996 (0.983 to 1.01)');
  await expect(page.locator('body')).not.toContainText('left out because everyone had the event');
});

test('NMA Pro uploaded counts give the R Orm RR without the variance-floor substitution', async ({page}) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await expect(page.locator('#rrBoundaryNote')).toBeVisible();
  await expect(page.locator('#rrBoundaryNote')).toContainText('retains its contrast-covariance model');
  await page.locator('#fileInput').setInputFiles({name:'rr-boundary.csv',mimeType:'text/csv',buffer:wide});
  await expect(page.locator('#referenceSelect option[value="Incremental"]')).toHaveCount(1);
  await page.locator('#effectMeasureSelect').selectOption('RR');
  await page.locator('#referenceSelect').selectOption('Incremental');
  await page.locator('#smallStudyCorrectionSelect').selectOption('none');
  await page.locator('#runAnalysisBtn').click();
  await expect.poll(()=>page.evaluate(()=>AppState.results?.reference)).toBe('Incremental');
  const result=await page.evaluate(()=>({orm:Math.exp(AppState.results.effects.effects['Bulk Fill Orm'].estimate), q:AppState.results.heterogeneity.Q}));
  expect(Math.abs(result.orm-R.effects.find(e=>e.treatment==='Bulk Fill Orm').estimate)).toBeLessThanOrEqual(1e-6);
  expect(Math.abs(result.q-R.Q)).toBeLessThanOrEqual(1e-6);
});
