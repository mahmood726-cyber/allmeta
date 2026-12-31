// Browser Back/Forward must restore the analysis the address bar names, not leave the newer one on screen.
import { test, expect } from '@playwright/test';

const PAGES = ['forest-plot', 'pubbias-tests', 'heterogeneity', 'meta-regression', 'proportion-ma',
  'funnel-plot', 'hsroc', 'mh-peto', 'cumulative-subgroup', 'pet-peese'];

for (const name of PAGES) {
  test(`${name}: Back restores the earlier input`, async ({ page }) => {
    await page.goto(`/${name}/index.html`);
    const ta = page.locator('#f-data, #src').first();
    const run = page.locator('#btn-run');
    const go = async () => { if (await run.count() && await run.first().isVisible()) await run.first().click(); await page.waitForTimeout(500); };
    const a = (await ta.inputValue()).trim();
    await ta.fill(a); await ta.blur(); await go();
    const urlA = page.url();
    expect(urlA).toContain('#');
    const b = a.split('\n').slice(0, -1).join('\n');
    await ta.fill(b); await ta.blur(); await go();
    expect(page.url()).not.toBe(urlA);
    expect((await ta.inputValue()).trim()).toBe(b.trim());
    let steps = 0;
    do { await page.goBack(); await page.waitForTimeout(400); steps++; } while (page.url() !== urlA && steps < 5);
    expect(page.url()).toBe(urlA);
    await page.waitForTimeout(500);
    expect((await ta.inputValue()).trim()).toBe(a);
    // Forward returns to the newer state, and Back/Forward added no history entries of their own
    await page.goForward(); await page.waitForTimeout(500);
    expect((await ta.inputValue()).trim()).toBe(b.trim());
  });
}
