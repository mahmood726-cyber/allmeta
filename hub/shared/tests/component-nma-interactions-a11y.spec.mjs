// component-nma interaction panel: axe scan of the panel with results shown.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
test('axe: no violations in the interaction panel', async ({ page }) => {
  await page.goto('/component-nma/index.html');
  await page.click('#cia-run');
  await expect(page.locator('#cia-out')).toBeVisible();
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  const r = await new AxeBuilder({ page }).include('#cia-panel').analyze();
  expect(r.violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target).join(' | '))).toEqual([]);
});
