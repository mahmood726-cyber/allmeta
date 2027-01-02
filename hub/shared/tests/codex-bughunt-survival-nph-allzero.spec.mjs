/**
 * codex-bughunt-survival-nph-allzero.spec.mjs: an interval with no events in any arm carries no information on the
 * hazard ratio; the continuity correction alone made it look informative (HR 1.000, or HR 1e6 by changing exposure).
 */
import { test, expect } from '@playwright/test';

async function fit(page, data) {
  await page.goto('/nma-survival-nph/index.html');
  await page.locator('#data').fill(data);
  await page.locator('#run').click();
}

test('all-zero interval: refused, no HR table, no fitted result exported', async ({ page }) => {
  for (const ptA of ['100', '100000000']) {
    await fit(page, 'S1, A, 1, 0, ' + ptA + '\nS1, B, 1, 0, 100');
    await expect(page.locator('#out')).not.toContainText('HR (95% CI)');
    await expect(page.locator('#out')).not.toContainText('1000000');
    await expect(page.locator('#note')).toContainText('no events');
    const res = await page.evaluate(() => window.__almNphLast.res);
    expect(Object.keys(res.pooled)).toHaveLength(0);
    expect(Object.keys(res.intervals)).toHaveLength(0);
  }
});

test('an informative interval is unaffected when another interval is all-zero', async ({ page }) => {
  await fit(page, 'S1, A, 1, 10, 100\nS1, B, 1, 20, 100\nS1, A, 2, 0, 100\nS1, B, 2, 0, 100');
  const res = await page.evaluate(() => window.__almNphLast.res);
  expect(Object.keys(res.intervals)).toEqual(['1']);
  expect(res.intervals['1'].effects.B.logHR).toBeCloseTo(Math.log(2), 10);
  expect(res.pooled.B.logHR).toBeCloseTo(Math.log(2), 10);
  await expect(page.locator('#note')).toContainText('interval 2');
});
