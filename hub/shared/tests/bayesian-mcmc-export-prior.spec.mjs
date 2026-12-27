// bayesian-mcmc: the exported report must state the tau prior the run used. On main its Methods text said
// "half-normal(0, 1) unless changed below" and nothing below named another prior, whatever had been chosen.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('report, JSON and CSV carry the chosen prior and the seed', async ({ page }) => {
  await page.goto('/bayesian-mcmc/index.html');
  await page.selectOption('#tau-prior-type', 'uniform');
  await page.fill('#tau-prior', '0.35');
  // The page also runs once on load, and its three rows stay up until the new run ends: wait for the button, not the rows.
  await page.click('#btn-run');
  await expect(page.locator('#btn-run')).toBeEnabled({ timeout: 60_000 });
  await expect(page.locator('#body tr')).toHaveCount(3, { timeout: 60_000 });
  const get = async name => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name, exact: true }).click()]); return readFileSync(await d.path(), 'utf8'); };
  const json = await get('JSON');
  expect(json).toContain('uniform(0, scale)');
  expect(json).toMatch(/"tau_prior_scale":\s*0\.35/);
  expect(json).toMatch(/"seed":\s*\d+/);
  expect(await get('CSV')).toContain('uniform(0, scale)');
  expect(await get('.txt')).toMatch(/tau_prior: uniform\(0, scale\)[\s\S]*tau_prior_scale: 0\.35/);
});
