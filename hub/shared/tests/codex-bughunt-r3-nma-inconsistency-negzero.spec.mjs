// B3 round 3: nma-inconsistency wrote a difference that rounds to zero as "-0.000" / "-0.00" (a perfectly consistent triangle).
import { test, expect } from '@playwright/test';
test('a consistent triangle shows no negative zero in the node-split table', async ({ page }) => {
  await page.goto(new URL('/nma-inconsistency/', test.info().project.use.baseURL).href);
  await page.locator('#src').fill('A,B,0.1,0.1\nB,C,0.2,0.1\nA,C,0.3,0.1');
  await page.locator('#btn-run').click();
  await expect(page.locator('main')).toContainText('consistent');
  const cells = await page.locator('main table').first().innerText();
  expect(cells).toContain('A vs C');
  expect(cells).not.toMatch(/-0\.0+(?![0-9])/);
});
