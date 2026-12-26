/**
 * gmsr-pins.spec.mjs: page-level pins against fault classes from the 24 Dec 2026 audit of R gmeta 2.3-1.
 * Row G1: gmeta's Mantel-Haenszel interval is a symmetric Wald interval on the raw odds-ratio scale
 * (0.196, -0.015 to 0.407 on the audit's rare-event data, a negative lower limit for an odds ratio).
 * The mh-peto page builds the interval on the log scale (Robins-Breslow-Greenland) and reports odds ratios
 * for both Mantel-Haenszel and Peto, as metafor does: 0.1956 (0.0665 to 0.5754).
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('G1 mh-peto: Mantel-Haenszel interval is built on the log scale and matches metafor on the audit data', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/mh-peto/');
  await page.waitForFunction(() => typeof window.__almLoad === 'function');
  const r = await page.evaluate(() => {
    const d = [[1, 200, 4, 200], [0, 150, 3, 150], [2, 300, 6, 300], [1, 100, 5, 100], [0, 250, 2, 250]];
    window.__almLoad(d.map((q, i) => ({ study: 'S' + (i + 1), e1: q[0], n1: q[1], e2: q[2], n2: q[3] })));
    return window._almLastMhPeto();
  });
  expect(r.measure).toBe('OR');
  expect(r.mh_est).toBeCloseTo(0.1956, 4); expect(r.mh_lo).toBeCloseTo(0.0665, 4); expect(r.mh_hi).toBeCloseTo(0.5754, 4);
  expect(r.mh_lo).toBeGreaterThan(0);
  // symmetric on the log scale, not on the odds-ratio scale
  expect(Math.log(r.mh_hi) - Math.log(r.mh_est)).toBeCloseTo(Math.log(r.mh_est) - Math.log(r.mh_lo), 10);
  expect(Math.abs((r.mh_hi - r.mh_est) - (r.mh_est - r.mh_lo))).toBeGreaterThan(0.1);
  // Peto is reported on the same scale as Mantel-Haenszel (an odds ratio), with its interval around it
  expect(r.peto_est).toBeGreaterThan(0); expect(r.peto_lo).toBeLessThan(r.peto_est); expect(r.peto_hi).toBeGreaterThan(r.peto_est);
  expect(r.peto_lo).toBeGreaterThan(0);
});
