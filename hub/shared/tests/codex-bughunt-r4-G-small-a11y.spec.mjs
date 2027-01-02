// Round 4 / G: a skip link whose target does not exist, and an unnamed number box.
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('Truthcert1: the "Skip to main content" link points at an element that exists', async ({ page }) => {
  await page.goto(`${BASE}/Truthcert1/index.html`);
  const href = await page.locator('a.skip-link').getAttribute('href');
  expect(href).toMatch(/^#./);
  await expect(page.locator(href)).toHaveCount(1);
});

test('nma-pro-v2: the ranking-seed box has an accessible name', async ({ page }) => {
  await page.goto(`${BASE}/nma-pro-v2/index.html`);
  const seed = page.locator('#rankingSeedInput');
  await expect(seed).toHaveCount(1);
  const name = await seed.evaluate((e) => e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].textContent) || '');
  expect(name.trim().length).toBeGreaterThan(2);
});
