// registry-pubbias: the example gave invented effects the names of real trials (STEP 3 as -11.5, published -10.3; STEP 4 as
// -13.0, published -14.8) and called NCT06041217 (STEP 12, since published) an unpublished ghost.
import { test, expect } from '@playwright/test';

test('the made-up example names no real trial and is marked as made up', async ({ page }) => {
  await page.goto('/registry-pubbias/index.html');
  await page.click('#btn-example');
  const text = (await page.inputValue('#f-pub')) + (await page.inputValue('#f-ghost'));
  expect(text).not.toMatch(/STEP|NCT\d/);
  expect(text).toContain('Made-up example');
  await expect(page.locator('#result')).toContainText('spurious asymmetry');
  await expect(page.locator('#result')).toContainText('6 / 7');
});
