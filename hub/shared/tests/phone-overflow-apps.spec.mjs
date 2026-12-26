/**
 * Pages that scrolled sideways on a 390 px phone: the one-column grid kept the minimum width of its content,
 * and the shared axis row (6rem inputs in 1fr columns) did the same.
 * Measured with the default font and with a wide one (a wide font is what CI runners fall back to).
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const PAGES = [
  ['hsroc/index.html', '#btn-example', '#btn-run'],
  ['gosh/index.html', '', '#btn-run'],
  ['multilevel-ma/index.html', '', '#btn-run'],
  ['spec-collapse/index.html', '#btn-example', '#btn-run'],
  ['focus-studio/index.html', '', ''],
  ['dosehtml/dose-response-pro.html', 'button[onclick="loadSampleData()"]', ''],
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
