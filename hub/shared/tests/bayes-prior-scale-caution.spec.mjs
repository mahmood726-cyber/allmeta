// bayesian-ma and robma have (default) priors of SD 1. Data in raw units were answered with the prior and no word about it:
// 4200, -100, 6500 gave a posterior mean of 0.001 [-1.96, 1.96] and an averaged effect of 0.15.
import { test, expect } from '@playwright/test';

const MMHG = 'A, -8, 2\nB, -11, 2.5\nC, -9, 3';
const LOGRR = 'A, -0.42, 0.21\nB, 0.10, 0.33\nC, -0.65, 0.18';

test('bayesian-ma says when the prior outweighs or contradicts the studies', async ({ page }) => {
  await page.goto('/bayesian-ma/index.html');
  const stats = page.locator('#stats-wrap');
  await page.fill('#f-data', LOGRR);
  await expect(stats).toContainText('Posterior mean');
  await expect(stats).not.toContainText('prior and studies');
  await page.fill('#f-data', MMHG);
  // Fixed-effect weights 1/4, 1/6.25, 1/9 (PM tau2 = 0): sum 0.52111, so the prior holds 1/1.52111 = 66%; studies alone -9.134.
  await expect(stats).toContainText('carries 66% of the weight');
  await expect(stats).toContainText('the studies alone give -9.134');
  await page.fill('#f-data', 'A, -8, 0.2\nB, -8.1, 0.2\nC, -8, 0.3');
  await expect(stats).toContainText('SD away from the studies');
  await page.fill('#f-tau0', '100');
  await expect(stats).not.toContainText('prior and studies');
});

test('robma says when its fixed priors do not suit the scale', async ({ page }) => {
  await page.goto('/robma/index.html');
  const head = page.locator('#headline');
  await expect(head).toContainText('Model-averaged effect');
  await expect(head).not.toContainText('fixed priors');
  await page.fill('#f-data', LOGRR);
  await expect(head).not.toContainText('fixed priors');
  await page.fill('#f-data', MMHG);
  await expect(head).toContainText('far outside what the fixed priors expect');
  await expect(head).toContainText('The studies alone average -9.1343');
  await page.fill('#f-data', 'A, 1, 4\nB, 2, 5\nC, 0.5, 6');
  await expect(head).toContainText('less precise than the fixed priors');
});

test('robma does not say that the priors decide an averaged effect that equals the studies', async ({ page }) => {
  await page.goto('/robma/index.html');
  const head = page.locator('#headline');
  await page.fill('#f-data', 'A, 5, 0.1\nB, 5.1, 0.1\nC, 4.9, 0.1\nD, 5, 0.1');
  await expect(head).toContainText('Model-averaged effect = 4.93');
  await expect(head).toContainText('The studies alone average 5.0000');
  await expect(head).toContainText('can dominate');
  await expect(head).not.toContainText('largely decide');
});
