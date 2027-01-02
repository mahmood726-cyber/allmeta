import { test, expect } from '@playwright/test';

// A pool that cannot be computed must replace the old result, not leave it standing.
test('registry-pubbias: unpoolable extreme input clears the earlier result and says so', async ({ page }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('/registry-pubbias/');
  await page.click('#btn-example');
  await expect(page.locator('#result')).toContainText('Published pool');
  await page.fill('#f-pub', 'a,1e200,1\nb,-1e200,1');
  await expect(page.locator('#result')).not.toContainText('Published pool -10');
  await expect(page.locator('#result')).toContainText(/could not|cannot|not be/i);
  expect(errs).toEqual([]);
});

// Narrow-scale effects: the verdict rounds the shift to 2 dp while the table uses more, and can print "-0.00".
test('registry-pubbias: no-bias verdict shows the shift at the same precision as the table', async ({ page }) => {
  await page.goto('/registry-pubbias/');
  await page.fill('#f-pub', 'a,0.001,0.0001\nb,0.002,0.0001\nc,0.0015,0.0001\nd,0.003,0.0002');
  await page.fill('#f-ghost', 'e,0.001,0.0001');
  const txt = await page.locator('#result').innerText();
  expect(txt).toContain('No meaningful reporting bias');
  expect(txt).not.toMatch(/shift -0\.00\)/);
  expect(txt).toMatch(/shift -0\.00017\)/);
});

test('registry-pubbias: a shift that rounds to zero is not signed', async ({ page }) => {
  await page.goto('/registry-pubbias/');
  await page.fill('#f-pub', 'a,1,1\nb,2,1\nc,1.5,1');
  await page.fill('#f-ghost', 'e,1.4999,1');
  const txt = await page.locator('#result').innerText();
  expect(txt).not.toMatch(/-0\.0+\b/);
});
