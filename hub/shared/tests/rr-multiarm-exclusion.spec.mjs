import { test, expect } from '@playwright/test';
import { base, badArms, badName, armCsv, wideCsv } from './fixtures/rr-boundary/second-check.mjs';

test('analyse-my-data displays the excluded RR study and continues with three studies', async ({ page }) => {
  await page.goto('/analyse-my-data/');
  await page.locator('#data').fill(armCsv([...badArms, ...base]));
  await page.locator('#go-plan').click();
  await page.locator('#pl-main-measure').selectOption('RR');
  await page.locator('#pl-main-reference').selectOption('A');
  await page.locator('#pl-main-model').selectOption('random');
  await page.locator('#pl-main-estimator').selectOption('REML');
  await page.locator('#plan-run').click();
  await expect(page.locator('body')).toContainText('3 studies, 3 treatments');
  await expect(page.locator('body')).toContainText(badName);
  await expect(page.locator('body')).toContainText('negative variance');
  await expect(page.locator('body')).toContainText('left out');
  await expect(page.locator('trial')).toHaveCount(0);
});

test('NMA Pro renders the named exclusion and the same pooled RR fit as removing the study', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.locator('#fileInput').setInputFiles({ name: 'rr-check.csv', mimeType: 'text/csv', buffer: Buffer.from(wideCsv([...badArms, ...base])) });
  await page.locator('#effectMeasureSelect').selectOption('RR');
  await page.locator('#referenceSelect').selectOption('A');
  await page.locator('#smallStudyCorrectionSelect').selectOption('none');
  await page.locator('#rankingSimInput').fill('200');
  await page.locator('#runAnalysisBtn').click();
  const notice = page.locator('#droppedRowsNotice');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(badName);
  await expect(notice).toContainText('negative');
  await expect(notice).toContainText('left out');
  await expect(notice.locator('trial')).toHaveCount(0);
  const result = await page.evaluate(() => ({
    names: AppState.results.processed.map(r => r.name),
    estimates: Object.fromEntries(Object.entries(AppState.results.effects.effects).map(([t, x]) => [t, x.estimate])),
    expected: Object.fromEntries(Object.entries(FrequentistNMA.analyze(AppState.studies.filter(r => r.name.startsWith('base')), {
      reference: 'A', effectMeasure: 'RR', estimator: 'REML', smallStudyCorrection: 'none', zeroCellCorrection: 'haldane',
    }).effects.effects).map(([t, x]) => [t, x.estimate])),
  }));
  expect(result.names).toEqual(['base1', 'base2', 'base3']);
  expect(result.estimates).toEqual(result.expected);
});
