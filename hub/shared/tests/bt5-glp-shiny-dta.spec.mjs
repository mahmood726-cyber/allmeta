// r-shiny/dta-diagnostic, run for real (Shiny in the vendored webR).
//  1. An "id" column was taken as the test, and with a 0/1 test before a 0/1 reference the two
//     were swapped. The user could not change either column.
//  2. The results of the previous file stayed on screen after a new file was uploaded.
//  3. "data.CSV" was refused as an unsupported file type.
import { test, expect } from '@playwright/test';
import { shinyReady } from './_shiny_ready.mjs';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
// 2x2 for binary.csv: TP 3, FN 1, FP 1, TN 5. marker.CSV: one inverted pair of 12, AUC 11/12.
const BINARY = 'test,disease\n1,1\n1,1\n1,1\n0,1\n1,0\n0,0\n0,0\n0,0\n0,0\n0,0\n';
const MARKER = 'id,marker,status\n1,2.1,0\n2,3.4,0\n3,4.0,0\n4,5.5,0\n5,5.1,1\n6,6.3,1\n7,8.8,1\n';
const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

test('dta-diagnostic: test and reference columns, new file, upper-case extension', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(BASE + '/r-shiny/dta-diagnostic/', { waitUntil: 'domcontentloaded' });
  const app = page.frameLocator('iframe');
  await expect(app.locator('#analyze_btn')).toBeVisible({ timeout: 150_000 });
  await shinyReady(app);
  const tab = t => app.locator(`[data-value="${t}"]`).first().click();
  const row = (name, value) => expect(app.locator('#summary_table tr', { hasText: name }).first()).toHaveText(new RegExp(`${name}\\s*${value}\\s*$`), { timeout: 20_000 });

  await app.locator('#file_dta').setInputFiles(file('binary.csv', BINARY));
  await expect(app.locator('#threshold')).toBeAttached({ timeout: 30_000 });
  await app.locator('#analyze_btn').click();
  await tab('std_metrics');
  await row('Reference Column', 'disease');
  await row('Sensitivity', '0.75');
  await row('Specificity', '0.833');

  await tab('data_thresh');
  await app.locator('#file_dta').setInputFiles(file('marker.CSV', MARKER));
  await tab('std_metrics');
  await expect(app.locator('#summary_table table')).toHaveCount(0, { timeout: 20_000 });
  await tab('data_thresh');
  await expect(app.locator('#test_col')).toHaveValue('marker', { timeout: 20_000 });
  await app.locator('#analyze_btn').click();
  await tab('std_metrics');
  await row('Test Column', 'marker');
  await row('AUC', '0.917');
});

// Reference coded 9 = unknown in one row. The other seven: TP 2, FN 1, FP 1, TN 3 at threshold 1.95; AUC 10.5/12 = 0.875.
const UNKNOWN = 'marker,gold\n1.2,0\n2.9,1\n0.8,0\n3.3,1\n2.0,0\n1.9,1\n2.2,9\n1.9,0\n';
const TEXT = 'name,result,disease\na,pos,1\nb,neg,0\nc,pos,1\nd,neg,1\ne,neg,0\n';
test('dta-diagnostic: an unknown reference code does not blank the AUC; a text test gives no numbers', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(BASE + '/r-shiny/dta-diagnostic/', { waitUntil: 'domcontentloaded' });
  const app = page.frameLocator('iframe');
  await expect(app.locator('#analyze_btn')).toBeVisible({ timeout: 150_000 });
  await shinyReady(app);
  const tab = t => app.locator(`[data-value="${t}"]`).first().click();
  const row = (name, value) => expect(app.locator('#summary_table tr', { hasText: name }).first()).toHaveText(new RegExp(`${name}\\s*${value}\\s*$`), { timeout: 20_000 });
  const thr = () => app.locator('#threshold').evaluate(e => Number(e.value)).catch(() => NaN);
  await app.locator('#file_dta').setInputFiles(file('unknown.csv', UNKNOWN));
  await expect(app.locator('#ref_col')).toBeAttached({ timeout: 30_000 });
  await app.locator('#ref_col').evaluate(s => s.selectize.setValue('gold'));
  await app.locator('#test_col').evaluate(s => s.selectize.setValue('marker'));
  await expect.poll(thr, { timeout: 20_000 }).toBeCloseTo(1.95, 1);
  await app.locator('#analyze_btn').click();
  await expect(app.locator('.shiny-notification').filter({ hasText: '1 of 8 rows' })).toBeVisible({ timeout: 20_000 });
  await tab('std_metrics');
  await row('Reference Column', 'gold');
  await row('Specificity', '0.75');
  await row('AUC', '0.875');

  await tab('data_thresh');
  await app.locator('#file_dta').setInputFiles(file('text.csv', TEXT));
  await expect(app.locator('#test_col')).toHaveValue('result', { timeout: 20_000 });
  await app.locator('#analyze_btn').click();
  await expect(app.locator('.shiny-notification').filter({ hasText: 'result holds text' })).toBeVisible({ timeout: 20_000 });
  await tab('std_metrics');
  await expect(app.locator('#summary_table table')).toHaveCount(0);
});
