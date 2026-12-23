// Page-width check at 390 px for 19 B1-B7 pages: the page itself must not scroll sideways.
// Wide tables and long controls may scroll inside their own panel, but must not widen the document.
import { test, expect } from '@playwright/test';

const PAGES = ['proportion-ma', 'forest-plot', 'meta-regression', 'multiplicative-ma', 'personalised-te',
  'multi-outcome-ma', 'quantile-ma', 'pubbias-tests', 'limit-ma', 'copas', 'pet-peese', 'funnel-plot',
  'nma-inconsistency', 'component-nma', 'bayesian-mcmc', 'bma-tau-priors', 'gsdesign', 'multivariate-ma',
  'mapriors'];

for (const p of PAGES) {
  test(`${p}: no horizontal page scroll at 390 px`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`/${p}/index.html`);
    await page.waitForTimeout(1200);
    // Measure again after loading the example and running, since results can widen the page.
    for (const name of [/^Load example/, /^Analyse|^Run|^Compute|^Fit/]) {
      const b = page.getByRole('button', { name }).first();
      if (await b.count()) { await b.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(1200); }
    }
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(w.sw, `scrollWidth ${w.sw} > innerWidth ${w.iw}`).toBeLessThanOrEqual(w.iw + 1);
  });
}
