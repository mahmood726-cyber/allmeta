// A glossary tooltip opened from a term near the right edge was positioned at the term's left edge
// and ran past a 390 px screen, widening the page sideways (influence: 390 -> 457 px).
import { test, expect } from '@playwright/test';

for (const p of ['influence', 'meta-regression', 'dta-sroc', 'hsroc']) {
  test(`${p}: glossary tooltip stays inside a 390 px screen`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${p}/index.html`);
    await expect(page.locator('abbr[data-gloss]').first()).toBeAttached();
    await page.waitForTimeout(600); // glossary text loads shortly after the page
    const before = await page.evaluate(() => document.documentElement.scrollWidth);
    const idxs = await page.evaluate(() => [...document.querySelectorAll('abbr[data-gloss]')]
      .map((el, i) => ({ i, l: el.getBoundingClientRect().left, v: el.getBoundingClientRect().width > 0 }))
      .filter(x => x.v && x.l >= 0 && x.l < window.innerWidth).sort((a, b) => b.l - a.l).slice(0, 4).map(x => x.i));
    expect(idxs.length).toBeGreaterThan(0);
    for (const i of idxs) {
      await page.evaluate((idx) => {
        const el = document.querySelectorAll('abbr[data-gloss]')[idx];
        el.scrollIntoView({ block: 'center' });
        el.focus();
      }, i);
      await page.waitForTimeout(250); // the tooltip finishes sizing after it is shown
      const m = await page.evaluate(() => {
        const r = document.querySelector('.alm-tooltip.is-visible').getBoundingClientRect();
        return { left: r.left, right: r.right, width: r.width, doc: document.documentElement.scrollWidth, vw: window.innerWidth };
      });
      expect(m.left, 'tooltip left edge').toBeGreaterThanOrEqual(0);
      expect(m.right, 'tooltip right edge').toBeLessThanOrEqual(m.vw);
      expect(m.doc, 'page widened by tooltip').toBeLessThanOrEqual(Math.max(before, m.vw));
    }
  });
}
