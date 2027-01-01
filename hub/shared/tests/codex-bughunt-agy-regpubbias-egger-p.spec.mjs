// A strong small-study slope gives Egger p = 5e-7, printed as "p=0.000" in the verdict and "0.000 ⚠" on the card.
import { test, expect } from '@playwright/test';

test('registry-pubbias: a vanishing Egger p is floored, never 0.000', async ({ page }) => {
  await page.goto('/registry-pubbias/index.html');
  await page.fill('#f-pub', 'L1,-12.0,0.2\nL2,-12.1,0.22\nL3,-11.9,0.25\nM1,-10.0,0.5\nM2,-9.9,0.52\nS1,-6.0,1.0\nS2,-5.8,1.05\nS3,-6.2,1.1');
  await page.fill('#f-ghost', 'G1,-9.5,0.7');
  await page.click('#btn-run');
  const p = await page.evaluate(() => window.__lastRPB.egger.p);
  expect(p).toBeGreaterThan(0);
  expect(p).toBeLessThan(0.001);
  const verdict = await page.locator('#result .verdict').innerText();
  expect(verdict).toContain('Egger flags funnel asymmetry (p<0.001)');
  expect(verdict).not.toMatch(/p=0\.000/);
  const card = page.locator('#result .stat', { hasText: 'Egger p' });
  await expect(card).toContainText('<0.001');
  expect(await card.innerText()).not.toMatch(/(^|\s)0\.000/);
});

test('registry-pubbias: an ordinary Egger p keeps three decimals', async ({ page }) => {
  await page.goto('/registry-pubbias/index.html');
  await page.fill('#f-pub', 'S1, -0.010, 0.001\nS2, -0.011, 0.0012\nS3, -0.0105, 0.0015\nS4, -0.0102, 0.0011');
  await page.fill('#f-ghost', 'G1, -0.013, 0.0012');
  await page.click('#btn-run');
  await expect(page.locator('#result .verdict')).toContainText('p=0.447');
  await expect(page.locator('#result .stat', { hasText: 'Egger p' })).toContainText('0.447');
});
