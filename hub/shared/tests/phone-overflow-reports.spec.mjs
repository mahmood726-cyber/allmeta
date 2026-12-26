/**
 * Static report pages whose wide tables or drawings made the page wider than a 390 px phone.
 * Measured with the default font and with a wide one (a wide font is what CI runners fall back to).
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const PAGES = [
  ['glp1-obesity-mbnma/dashboard.html'],
  ['glp1-obesity-mbnma/continuous_report.html'],
  ['glp1-obesity-mbnma/grade_export.html'],
  ['glp1-obesity-mbnma/nma_league.html'],
  ['glp1-obesity-mbnma/class2_pcsk9/pcsk9_dashboard.html'],
  ['glp1-obesity-mbnma/class3_sglt2/sglt2_dashboard.html'],
  ['triage.html'],
  ['runtime-health.html']
];

for (const [path, load, run] of PAGES) for (const wide of [false, true]) {
  test(`${path} has no sideways scroll at 390px${wide ? ' with a wide font' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(BASE + '/' + path);
    if (wide) await page.addStyleTag({ content: '*{font-family:"DejaVu Sans",Verdana,sans-serif !important}' });
    await page.waitForTimeout(300);
    const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await over()).toBeLessThanOrEqual(1);
    for (const sel of [load, run]) if (sel) { await page.click(sel); await page.waitForTimeout(600); }
    expect(await over()).toBeLessThanOrEqual(1);
  });
}
