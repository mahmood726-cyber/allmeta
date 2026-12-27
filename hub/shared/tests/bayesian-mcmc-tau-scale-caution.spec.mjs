// bayesian-mcmc: the default tau prior, half-normal(0, 1), is in the unit of the outcome. Three blood-pressure effects
// 20 mmHg apart gave mu -20.4 [-26.4, -14.5] with no caution; with a scale of 20 it is -21.8 [-49.2, 6.1] (R grid agrees).
import { test, expect } from '@playwright/test';

const run = async (page, data, scale) => {
  await page.fill('#src', data);
  await page.fill('#tau-prior', scale);
  await page.click('#btn-run');
  await expect(page.locator('#status')).toContainText('Done.', { timeout: 60_000 });
};

// R grid, same data, half-Cauchy(0, 1): tau 21.3, mu -21.8 [-50.9, 7.1]. Its heavy tail does not hold tau down.
test('no caution for a half-Cauchy prior, which does not hold tau down', async ({ page }) => {
  await page.goto('/bayesian-mcmc/index.html');
  await page.selectOption('#tau-prior-type', 'halfcauchy');
  await run(page, '-2, 3\n-42, 4\n-22, 3', '1');
  await expect(page.locator('#prior-scale-note')).toBeHidden();
  await page.selectOption('#tau-prior-type', 'uniform');
  await run(page, '-2, 3\n-42, 4\n-22, 3', '1');
  await expect(page.locator('#prior-scale-note')).toBeVisible();
});

test('says when the tau prior scale is small against the spread of the studies', async ({ page }) => {
  await page.goto('/bayesian-mcmc/index.html');
  const note = page.locator('#prior-scale-note');
  await run(page, '-2, 3\n-42, 4\n-22, 3', '1');
  await expect(note).toContainText('The τ prior scale (1) is small against the spread of the study effects (SD 20)');
  await run(page, '-2, 3\n-42, 4\n-22, 3', '20');
  await expect(note).toBeHidden();
  await run(page, '0.42, 0.21\n-0.10, 0.33\n0.65, 0.18', '1');
  await expect(note).toBeHidden();
  // A refused run leaves no caution from the run before it.
  await run(page, '-2, 3\n-42, 4\n-22, 3', '1');
  await expect(note).toBeVisible();
  await page.fill('#tau-prior', '0');
  await page.click('#btn-run');
  await expect(page.locator('#status')).toContainText('Refused');
  await expect(note).toBeHidden();
});
