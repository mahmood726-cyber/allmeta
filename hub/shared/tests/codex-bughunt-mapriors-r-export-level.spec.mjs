// mapriors, RBesT-model mode: "Export R Code" must request the quantiles of the confidence level selected on the page.
// On main it always asked qmix(robust_prior, c(0.025, 0.5, 0.975)), i.e. 95%, even with 99% selected.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

for (const [level, lo, hi] of [['0.99', '0.005', '0.995'], ['0.95', '0.025', '0.975'], ['0.90', '0.05', '0.95']]) {
  test(`R export quantiles follow the ${level} level`, async ({ page }) => {
    test.setTimeout(120000);
    await page.goto('/mapriors/index.html');
    await expect(page.locator('#runBtn')).toBeEnabled({ timeout: 60000 });
    await expect(page.locator('#metricsGrid')).toContainText('Robust mixture', { timeout: 90000 });
    await page.selectOption('#confLevel', level);
    await expect(page.locator('#metricsGrid')).toContainText(`mixture rows: ${Math.round(Number(level) * 100)}% intervals`);
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('button[onclick="exportRCode()"]')]);
    const script = readFileSync(await file.path(), 'utf8');
    expect(script).toContain(`qmix(robust_prior, c(${lo}, 0.5, ${hi}))`);
  });
}
