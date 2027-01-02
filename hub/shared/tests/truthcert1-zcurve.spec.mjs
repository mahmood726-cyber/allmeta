// Truthcert1, Advanced tab, z-curve: no replication or false discovery rate without the z-curve model.
import { test, expect } from '@playwright/test';

test('z-curve panel describes the z-values and claims no replication rate', async ({ page }) => {
  await page.goto('/Truthcert1/TruthCert-PairwisePro-v1.0-production.html');
  await page.waitForFunction(() => typeof zCurveAnalysis === 'function' && typeof AppState !== 'undefined');
  const got = await page.evaluate(() => {
    const studies = [2, 2.2, 2.5, 3, 7, 0.5, 1, -2.1].map((z, i) => ({ name: 'S' + i, yi: z, sei: 1, vi: 1 }));
    AppState.results = { ...(AppState.results || {}), studies, k: studies.length };
    runZCurveAnalysis();
    const r = zCurveAnalysis(studies);
    return { r, text: document.getElementById('zCurveResults').textContent };
  });
  // R: z <- c(2, 2.2, 2.5, 3, 7, 2.1); mean(pnorm(z - qnorm(.975)) + pnorm(-qnorm(.975) - z)) = 0.7038059
  expect(got.r.meanObservedPower).toBeCloseTo(0.7038059, 6);
  expect(got.r.observedDiscoveryRate).toBe(6 / 8);
  expect(got.r.bins.at(-1).count).toBe(1);
  expect(got.text).toContain('false discovery rate: not available');
  expect(got.text).not.toMatch(/Replication Rate:\s*\d/i);
});
