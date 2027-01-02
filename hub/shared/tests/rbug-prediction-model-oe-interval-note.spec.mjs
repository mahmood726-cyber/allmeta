// [R-package bug bench, lane mf-escalc] prediction-model-ma: an O:E ratio entered with an interval and no SE is
// weighted as metamisc does it (SE from the ratio-scale width). That default stays; the page shows a note when the
// SE the shown interval implies differs by more than 1%, with the pooled result under those SEs.
import { test, expect } from '@playwright/test';

const WIDE = 'study,oe,oe_lower,oe_upper\nA,1.5,1.0,2.25\nB,1,0.25,4\nC,0.8,0.6,1.0667\nD,2,1.6,2.5\nE,0.5,0.2,1.25';
const TIGHT = 'study,oe,oe_lower,oe_upper\nA,2,1.6,2.5\nB,1.1,1.0,1.21\nC,0.9,0.8,1.0125';

async function run(page, data, scale) {
  await page.goto('/prediction-model-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  await page.locator('#f-measure').selectOption('OE');
  if (scale) await page.locator('#f-scale').selectOption(scale);
  await page.locator('#f-data').fill(data);
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible();
}

test('wide intervals: default pooled value kept (as metamisc), note names the studies and gives the other pooled result', async ({ page }) => {
  await run(page, WIDE);
  await expect(page.locator('#tbl-main tbody tr').nth(0)).toContainText('1.158');
  const note = page.locator('#oe-ci-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('metamisc');
  await expect(note).toContainText('A, B, C, E');
  await expect(note).toContainText('1.133');
  await expect(note).toContainText('0.5779 to 2.221');   // Hartung-Knapp is the page default
  const r = await page.evaluate(() => { const v = window.__almPredictionModel.result; return { est: v.est, note: v.oeIntervalNote.est }; });
  expect(Math.abs(r.est - 1.158)).toBeLessThan(5e-4);
  expect(Math.abs(r.note - 1.133)).toBeLessThan(5e-4);
});

test('the R script download carries the same note', async ({ page }) => {
  await run(page, WIDE);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-r').click()]);
  const text = (await import('node:fs')).readFileSync(await dl.path(), 'utf8');
  expect(text).toMatch(/# Note: .*interval/);
  expect(text).toContain('1.133');
});

test('tight intervals, the untransformed scale: no note', async ({ page }) => {
  await run(page, TIGHT);
  await expect(page.locator('#oe-ci-note')).toHaveCount(0);
  await run(page, WIDE, 'identity');
  await expect(page.locator('#oe-ci-note')).toHaveCount(0);
});
