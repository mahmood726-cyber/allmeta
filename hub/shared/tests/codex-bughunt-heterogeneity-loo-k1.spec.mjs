// A leave-one-out subset of one study has no heterogeneity to estimate: I2 and tau2 must read "not estimable"
// (null in the JSON), not 0.0% / 0.0000, which would claim a measured absence of heterogeneity.
import { test, expect } from '@playwright/test';

async function open(page, data) {
  await page.goto('/heterogeneity/index.html');
  await page.locator('#src, textarea').first().fill(data);
  await page.locator('#btn-run').click();
  await expect(page.locator('#loo-table table')).toBeVisible();
}

test('two studies: both leave-one-out rows (k=1) say not estimable for I2 and tau2; pooled values stay', async ({ page }) => {
  await open(page, 'S1, 0.2, 0.1\nS2, 0.3, 0.2');
  const rows = page.locator('#loo-table tbody tr, #loo-table tr').filter({ hasText: /^S[12]/ });
  await expect(rows).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    const cells = await rows.nth(i).locator('td').allTextContents();
    expect(cells[1]).toBe('1');
    expect(cells[2]).toMatch(/^-?\d/);        // mu still shown
    expect(cells[3]).toMatch(/^\[-?\d/);      // CI still shown
    expect(cells[4]).toMatch(/not estimable/i);
    expect(cells[5]).toMatch(/not estimable/i);
  }
  await expect(page.locator('#loo-table')).not.toContainText('0.0%');
  const res = await page.evaluate(() => window.__almResults());
  expect(res.loo).toHaveLength(2);
  for (const r of res.loo) { expect(r.k).toBe(1); expect(r.I2).toBeNull(); expect(r.tau2).toBeNull(); expect(Number.isFinite(r.mu)).toBe(true); expect(Number.isFinite(r.ciLo)).toBe(true); }
});

test('three studies: leave-one-out subsets of two still give numbers', async ({ page }) => {
  await open(page, 'S1, 0.2, 0.1\nS2, 0.5, 0.2\nS3, -0.1, 0.15');
  const res = await page.evaluate(() => window.__almResults());
  for (const r of res.loo) { expect(r.k).toBe(2); expect(Number.isFinite(r.I2)).toBe(true); expect(Number.isFinite(r.tau2)).toBe(true); }
  await expect(page.locator('#loo-table')).not.toContainText('not estimable');
});
