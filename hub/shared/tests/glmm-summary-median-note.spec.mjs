// The "summary" rate, proportion, sensitivity and specificity of the GLMM pages are back-transformed
// means of the link scale (exp or inverse logit of the mean), as R prints them. With between-study
// variance above zero that is the median across studies, not the mean. Each page must say so, and the
// numbers must stay as they are.
import { test, expect } from '@playwright/test';

test('rate-glmm says the pooled value is a median when studies differ; the estimate is exp(mean log)', async ({ page }) => {
  await page.goto('/rate-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  await page.locator('#f-example').selectOption('niel');
  await expect(page.locator('#het')).toBeVisible();
  const f = await page.evaluate(() => window.__almRateGlmm.fit);
  expect(f.tau2).toBeGreaterThan(0);
  const note = page.locator('#median-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('median');
  await expect(note).toContainText('as R');
  await expect(page.locator('#tbl-main tbody tr').nth(0)).toContainText(Math.exp(f.estimate).toFixed(4));
});

test('dta-glmm says summary sensitivity and specificity are medians when studies differ', async ({ page }) => {
  await page.goto('/dta-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  const f = await page.evaluate(() => window.__almDtaGlmm.fit);
  expect(Math.abs(f.sens.estimate - 1 / (1 + Math.exp(-f.logitSens.estimate)))).toBeLessThan(1e-12);
  const note = page.locator('#median-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('median');
  await expect(note).toContainText('as R');
});

test('proportion-ma GLMM panel says the pooled proportion is a median when studies differ', async ({ page }) => {
  await page.goto('/proportion-ma/index.html');
  const note = page.locator('#gb-median-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('median');
  await expect(note).toContainText('as R');
});
