// rate-glmm: a visible note when metafor's default quadrature (7 points) and 31 points disagree.
import { test, expect } from '@playwright/test';

const EXTREME = ['study,events,person_time', 'A,0,1000', 'B,0,5000', 'C,1,800', 'D,3,600', 'E,20,900', 'F,90,700', 'G,300,500', 'H,700,400'].join('\n');

async function open(page) {
  await page.goto('/rate-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
}

test('no note on the built-in example', async ({ page }) => {
  await open(page);
  await expect(page.locator('#quad-note')).toHaveCount(0);
});

test('extreme heterogeneity: numbers stay at 7 points and the note gives the 31-point values', async ({ page }) => {
  await open(page);
  await page.locator('#f-kind').selectOption('single');
  await page.locator('#f-data').fill(EXTREME);
  await page.locator('#btn-run').click();
  await expect(page.locator('#tbl-main')).toBeVisible();
  const f = await page.evaluate(() => window.__almRateGlmm.fit);
  expect(f.nAGQ).toBe(7);
  expect(Math.abs(f.estimate - -4.8240)).toBeLessThan(5e-4);
  const note = page.locator('#quad-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('31 points');
  await expect(note).toContainText('metafor');
  expect(f.quadratureCheck.flagged).toBe(true);
  expect(Math.abs(f.quadratureCheck.estimate - -4.8402)).toBeLessThan(5e-4);
  // asking for more points does not remove the comparison, but 25 points agree with 31 here
  await page.locator('#f-nagq').selectOption('25');
  await page.locator('#btn-run').click();
  await expect(page.locator('#tbl-main')).toBeVisible();
  await expect(page.locator('#quad-note')).toHaveCount(0);
});
