// [B4] C15 nma-meta-reg: the page's engine (shared/nma-meta-regression.js) is unit-free. Run in three browsers:
//   npx playwright test -c b4.config.mjs b4-nma-metareg-scale
// Before the fix, with effects and SEs x 1e-6 or x 1e-8 the default REML fit reported convergence with tau2 70% off
// and slope SEs 7% off, and a covariate x 1e-6 or x 1e6 was refused as "not identifiable". Here the page is driven as a
// user would (paste rows, choose method, Fit) and the fit it displays is compared with the R reference
// (tests/fixtures/b4-nma-metareg-scale-reference.R -> .json): tau2, slopes, slope SEs, effects at x-bar, relative 1e-9.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-nma-metareg-scale-reference.json', import.meta.url), 'utf8'));
const D = ref.data;
const BENIGN = /frame-ancestors' is ignored when delivered via/;
test.describe.configure({ timeout: 120_000 });
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.abs(b));
const text = (ce, cx) => D.yi.map((yi, i) => [D.study[i], D.trtA[i], D.trtB[i], yi * ce, D.sei[i] * ce, D.x[i] * cx].join(', ')).join('\n');

test('REML and ML fits at effects x 1, 1e-6, 1e-8 and covariate x 1e-6, 1e6 match R', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/nma-meta-reg/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.AlmNmaMetaReg && typeof window.__almLastNmaMetaReg === 'function', null, { timeout: 15000 });
  for (const c of Object.values(ref.cases)) {
    const label = `${c.method} ${c.name}`;
    await page.locator('#src').fill(text(c.ce, c.cx));
    await page.locator('#f-ref').fill('A');
    await page.locator('#f-method').selectOption(c.method);
    await page.evaluate(() => { window.__almLastNmaMetaReg = () => undefined; });
    await page.locator('#btn-run').click();
    await expect(page.locator('#summary')).not.toContainText('Fit failed');
    const f = await page.evaluate(() => {
      const r = window.__almLastNmaMetaReg();
      return r && { tau2: r.tau2, converged: r.converged, gamma: r.gamma, beta: r.beta_at_mean };
    });
    expect(f, label + ': a fit is displayed').toBeTruthy();
    expect(f.converged, label + ': converged').toBe(true);
    if (c.r.tau2 === 0) expect(f.tau2, label + ': tau2').toBe(0);
    else expect(rel(f.tau2, c.r.tau2), `${label}: tau2 ${f.tau2} vs R ${c.r.tau2}`).toBeLessThanOrEqual(1e-9);
    for (const t of ['B', 'C']) {
      expect(rel(f.gamma[t].estimate, c.r['g' + t]), `${label}: slope ${t}`).toBeLessThanOrEqual(1e-9);
      expect(rel(f.gamma[t].se, c.r['se_g' + t]), `${label}: slope SE ${t}`).toBeLessThanOrEqual(1e-9);
      expect(rel(f.beta[t].estimate, c.r['d' + t]), `${label}: effect ${t} at x-bar`).toBeLessThanOrEqual(1e-9);
    }
  }
  expect(errors).toEqual([]);
});
