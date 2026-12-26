/**
 * forest-plot "Shared" button: rows that name no measure must not keep the example's "OR", also when the example
 * was restored from the last visit (then "-> GRADE" exponentiated a linear effect and called it an OR).
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const rows = (m) => [['A', 5, 1], ['B', 7, 1.2], ['C', 6, 0.9]].map(([label, est, se]) => (m ? { label, est, se, measure: m } : { label, est, se }));
const load = async (page, m) => { await page.evaluate((r) => window.MaStudies.write(r), rows(m)); await page.click('#btn-bus-load'); };

for (const returning of [false, true]) {
  test(`${returning ? 'returning' : 'first'} visit: bus rows replace the example's measure`, async ({ page }) => {
    await page.goto(BASE + '/forest-plot/index.html');
    await expect(page.locator('#f-measure')).toHaveValue('OR');
    if (returning) { await page.reload(); await expect(page.locator('#f-measure')).toHaveValue('OR'); }
    await load(page);
    await expect(page.locator('#f-measure')).toHaveValue('');
    await expect(page.locator('#f-title')).toHaveValue('Studies from the shared bus') /* not the example's title (wording of #1911) */;
    await load(page, 'MD');
    await expect(page.locator('#f-measure')).toHaveValue('MD');
    await load(page);
    await expect(page.locator('#f-measure')).toHaveValue('');
  });
}
