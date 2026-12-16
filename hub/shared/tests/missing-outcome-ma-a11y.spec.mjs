// missing-outcome-ma: axe-core WCAG 2.1 AA scan with results on screen (light and dark scheme).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const scheme of ['light', 'dark']) test(`no axe violations with results shown (${scheme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto('/missing-outcome-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  // Measure the settled page: hub/app-style.css fades main and .panel in over 300 ms, and axe run mid-fade
  // blends the ancestor opacity into every colour (false color-contrast failures; same wait as multilevel-ma-usability).
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)).toEqual([]);
});
