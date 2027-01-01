// NMA Pro: the P-score column tooltip must not describe it as the probability of being best.
import { test, expect } from '@playwright/test';

test('P-score heading tooltip is not "probability of being best"', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  const th = page.locator('#rankingTable th', { hasText: 'P-score' }).first();
  const tip = await th.getAttribute('title');
  expect(tip).toBeTruthy();
  expect(tip).not.toMatch(/^Probability of being best/i);
  expect(tip).not.toMatch(/90% chance this is the best/i);
  expect(tip).toMatch(/pairwise/i);
  expect(tip).toMatch(/not the probability of being best/i);
});
