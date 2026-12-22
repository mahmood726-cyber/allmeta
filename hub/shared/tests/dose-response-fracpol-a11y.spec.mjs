// dose-response-ma fractional polynomial panel: axe-core WCAG 2.1 AA scan with results on screen (light and dark scheme).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const scheme of ['light', 'dark']) test(`fractional polynomial panel: no axe violations with results shown (${scheme})`, async ({ page }) => {
  test.setTimeout(120000);
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto('/dose-response-ma/index.html');
  await page.click('#fp-run');
  await expect(page.locator('#fp-out')).toBeVisible({ timeout: 60000 });
  await page.click('#fp-rshow');
  // Measure the settled page, not one in the middle of a fade-in.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const results = await new AxeBuilder({ page }).include('#alm-fracpol').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
});
