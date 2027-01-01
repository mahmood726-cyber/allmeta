/**
 * "Load from bus" must give every page lines that its own parser reads, also when the studies carry an effect measure
 * (Analyse my data and Extract send one). A seventh column with the measure made the GOSH page reject every line.
 */
import { test, expect } from '@playwright/test';

for (const app of ['gosh', 'pet-peese', 'bayesian-mcmc', 'influence', 'copas']) {
  test(`${app}: studies with a measure and a comma in the name load as effect, SE, label`, async ({ page }) => {
    await page.goto(`/${app}/index.html`);
    await page.evaluate(() => window.MaStudies.write(['Smith, 2010', 'B', 'C', 'D', 'E'].map((label, i) => ({ label, est: 0.1 * (i + 1), se: 0.1 + 0.01 * i, measure: 'OR' }))));
    await page.locator('#btn-bus-load').click();
    const lines = (await page.locator('#src').inputValue()).split('\n');
    expect(lines).toHaveLength(5);
    for (const l of lines) expect(l).not.toMatch(/OR|, ,/);
    expect(lines[1]).toBe('0.2, 0.11, B');
    await expect(page.locator('body')).not.toContainText('expected effect, SE[, label] separated by commas');
  });
}
