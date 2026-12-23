// prediction-interval-ma: axe-core WCAG 2.1 AA scan with results on screen (light and dark scheme).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const scheme of ['light', 'dark']) test(`no axe violations with results shown (${scheme})`, async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto('/prediction-interval-ma/index.html');
  await expect(page.locator('#tbl-methods')).toBeVisible({ timeout: 60_000 });
  // hub/app-style.css fades main and .panel in over 300 ms; axe run mid-fade reports false contrast failures.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)).toEqual([]);
});
