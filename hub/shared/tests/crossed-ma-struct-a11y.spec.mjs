// crossed-ma, panel "Covariance structure between levels": axe-core WCAG 2.1 AA scan with the panel's
// results on screen (light and dark scheme).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const scheme of ['light', 'dark']) test(`no axe violations with the structure panel fitted (${scheme})`, async ({ page }) => {
  test.setTimeout(120000);
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto('/crossed-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  await page.locator('#almst-compare').check();
  await page.locator('#almst-example').selectOption('ishak');
  await expect(page.locator('#almst-status')).toHaveText('Fitted for the current input.', { timeout: 60000 });
  await page.locator('#alm-struct details').evaluate((d) => { d.open = true; });
  // hub/app-style.css fades main and .panel in over 300 ms; axe run mid-fade reports false contrast failures
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)).toEqual([]);
});
