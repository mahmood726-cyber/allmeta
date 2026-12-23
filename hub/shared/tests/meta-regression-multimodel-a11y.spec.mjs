// meta-regression multimodel panel: axe-core WCAG 2.1 AA scan of the panel with results on screen (light and dark scheme).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const scheme of ['light', 'dark']) test(`multimodel panel: no axe violations with results shown (${scheme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto('/meta-regression/index.html');
  await page.selectOption('#mmi-method', 'REML'); await page.locator('#mmi-run').click();
  await expect(page.locator('#alm-mmi table.mmi-models')).toBeVisible();
  await page.locator('#mmi-rbtn').click();
  // hub/app-style.css fades the page in over 300 ms; axe run mid-fade reports false colour-contrast failures
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const results = await new AxeBuilder({ page }).include('#alm-mmi').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
});
