// At 390 px the shared axis controls (6 fixed columns + 6rem inputs) were wider than their panel:
// dta-sroc and hsroc scrolled sideways by 22 px and the "log" checkbox sat past the screen edge.
import { test, expect } from '@playwright/test';

for (const p of ['dta-sroc', 'hsroc', 'meta-regression', 'forest-plot', 'funnel-plot']) {
  test(`${p}: axis controls fit their panel at 390 px`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${p}/index.html`);
    await expect(page.locator('.alm-axis-row').first()).toBeAttached();
    const m = await page.evaluate(() => {
      const row = document.querySelector('.alm-axis-row');
      const box = row.closest('fieldset') || row.closest('.panel');
      const panel = row.closest('.panel');
      const right = (el) => Math.round(el.getBoundingClientRect().right);
      const kids = [...row.querySelectorAll('input,label,select,button')].map(right);
      return {
        docScrollW: document.documentElement.scrollWidth, vw: window.innerWidth,
        maxChildRight: Math.max(...kids), boxRight: right(box),
        panelScrollW: panel ? panel.scrollWidth : 0, panelClientW: panel ? panel.clientWidth : 0,
      };
    });
    expect(m.docScrollW, 'page scrolls sideways').toBeLessThanOrEqual(m.vw);
    expect(m.maxChildRight, 'axis control past its box').toBeLessThanOrEqual(m.boxRight + 1);
    expect(m.panelScrollW, 'panel scrolls sideways').toBeLessThanOrEqual(m.panelClientW + 1);
  });
}
