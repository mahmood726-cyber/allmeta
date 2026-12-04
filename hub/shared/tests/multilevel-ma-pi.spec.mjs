/**
 * multilevel-ma 3-level prediction interval (Phase 4). PI for a new study's effect:
 * μ ± t_{J-1}·√(τ²_study + τ²_within + seHK²) via ma-core (the PI math is R-verified in
 * ma-core-parity). Structural guard: present, brackets μ, wider than the HKSJ CI (since it
 * adds the total between-study heterogeneity). Descriptive when J<10 (footer caveat).
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const BENIGN = /frame-ancestors|ERR_CONNECTION/;

test('multilevel-ma PI present, brackets μ, wider than HKSJ CI', async ({ page }) => {
  const errs = [];
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errs.push(m.text()); });
  await page.goto(ALM_BASE_URL + '/multilevel-ma/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window._almLastMlma === 'function' && window._almLastMlma(), { timeout: 10000 });
  const o = await page.evaluate(() => window._almLastMlma());
  // B2/A2: the MoM interval and PI are exported with a mom_ prefix (the headline is REML).
  expect(o.mom_pi_lb, 'PI present').not.toBeNull();
  expect(o.mom_pi_lb).toBeLessThan(o.mom_mu);
  expect(o.mom_pi_ub).toBeGreaterThan(o.mom_mu);
  expect(o.mom_pi_lb).toBeLessThanOrEqual(o.mom_ci_lb_hk + 1e-9);
  expect(o.mom_pi_ub).toBeGreaterThanOrEqual(o.mom_ci_ub_hk - 1e-9);
  expect(o.pi_lb, 'no unprefixed MoM PI').toBeUndefined();
  expect(errs, 'no console errors').toEqual([]);
});
