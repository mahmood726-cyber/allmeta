/**
 * cross-network-hint.spec.mjs: the bias-prior hint must agree with what the model does when no bias prior is given.
 * With a between-study bias variance above 0 the estimate can leave the RCT anchor; the hint said that it stays on it.
 */
import { test, expect } from '@playwright/test';

async function run(page, rows) {
  await page.goto('/cross-network/index.html');
  await page.locator('#src').fill(rows);
  await page.locator('#btn-run').click();
  return page.evaluate(() => window.__almLastCrossNetwork().contrasts.A_vs_B);
}

test('no bias prior: the estimate moves off the anchor when the bias variance is above 0, and the hint says so', async ({ page }) => {
  const c = await run(page, 'A_vs_B, -0.30, 0.020, rct\nA_vs_B, -0.10, 0.025, rct\nA_vs_B, -0.90, 0.010, obs\nA_vs_B, 0.60, 0.200, obs\nA_vs_B, -0.2, 0.05, obs');
  expect(c.sigma2_obs).toBeGreaterThan(0);
  expect(c.mu_anchor).toBeCloseTo(-0.2111, 4);
  expect(c.mu_synthesis).toBeCloseTo(-0.1787, 4);
  expect(c.se_synthesis).toBeGreaterThan(c.se_anchor);
  const hint = page.locator('#bias-prior p');
  await expect(hint).not.toContainText('so the estimate stays on the RCT anchor and only the uncertainty changes');
  await expect(hint).toContainText('When σ² = 0 the estimate stays on the RCT anchor');
  await expect(hint).toContainText('when σ² > 0 it can move away from the anchor');
});

test('no bias prior: the estimate stays on the anchor when the bias variance is 0', async ({ page }) => {
  const c = await run(page, 'A_vs_B, -0.30, 0.020, rct\nA_vs_B, -0.10, 0.025, rct\nA_vs_B, -0.55, 0.014, obs\nA_vs_B, -0.50, 0.012, obs');
  expect(c.sigma2_obs).toBe(0);
  expect(c.mu_synthesis).toBeCloseTo(c.mu_anchor, 12);
  expect(c.se_synthesis).toBeCloseTo(c.se_anchor, 12);
});
