// NMA Pro: covariates in a CSV file reach the meta-regression, and an exported file keeps them.
import { test, expect } from '@playwright/test';

const ROWS = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 11, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
  ['s5', 'A', 10, 90, 'B', 9, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112]];

const HEADER = 'Study,Treatment1,Events1,N1,Treatment2,Events2,N2,Year,ROB,MeanAge,PropMale,Region,Class2,Funding';
const FILE = [HEADER, ...ROWS.map((r, i) => [...r, 2000 + i, 'low', 50 + i, (40 + i) / 100, i % 2 ? 'EU' : 'US', 'k' + r[4], 'x'].join(','))].join('\n');

test('mean age, % male, region and class survive import and export', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.locator('#fileInput').setInputFiles({ name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(FILE) });
  await page.waitForFunction(() => AppState.studies.length === 8);
  const s = await page.evaluate(() => AppState.studies[1]);
  expect([s.meanAge, s.propMale, s.region, s.class2]).toEqual([51, 0.41, 'EU', 'kA']);
  await expect(page.locator('body')).toContainText('Columns not used: Funding');
  const again = await page.evaluate(async () => {
    let csv = null;
    const make = URL.createObjectURL;
    URL.createObjectURL = b => { csv = b.text(); return make.call(URL, b); };
    exportCSV();
    return importCSV(await csv).studies[1];
  });
  expect([again.meanAge, again.propMale, again.region, again.class2]).toEqual([51, 0.41, 'EU', 'kA']);
});

test('a covariate cell that is not a number is named, not dropped without a message', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const file = FILE.replace(',51,0.41,', ',51,41%,').replace(',52,0.42,', ',NA,0.42,');
  await page.locator('#fileInput').setInputFiles({ name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  await page.waitForFunction(() => AppState.studies.length === 8);
  await expect(page.locator('body')).toContainText('Not a number, treated as missing: row 3: PropMale "41%"');
  expect(await page.evaluate(() => [AppState.studies[1].propMale ?? null, AppState.studies[2].meanAge ?? null])).toEqual([null, null]);
  await expect(page.locator('body')).not.toContainText('MeanAge "NA"');
});
