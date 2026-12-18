// nma-inconsistency netimpact / netpairwise panel: axe scan of the panel with results shown.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
test('axe: no violations in the impact and pairwise panel', async ({ page }) => {
  await page.goto('/nma-inconsistency/index.html');
  await page.click('#ni-run');
  await expect(page.locator('#ni-out')).toBeVisible();
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  const r = await new AxeBuilder({ page }).include('#alm-netimpact').analyze();
  expect(r.violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target).join(' | '))).toEqual([]);
});
