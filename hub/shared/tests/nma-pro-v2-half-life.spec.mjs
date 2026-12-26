// NMA Pro, Advanced tab: half-life of a declining effect.
import { test, expect } from '@playwright/test';

test('half-life counts from the first trial, not from the year 0; p-value is Student t', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof TreatmentHalfLife !== 'undefined');
  const r = await page.evaluate(() => {
    AppState.effectMeasure = 'MD';
    const e = [1.00, 0.93, 0.78, 0.72, 0.58, 0.51], w = [40, 90, 50, 80, 60, 70];
    const studies = e.map((y, i) => ({ name: 'S' + i, treatment1: 'A', treatment2: 'P', yi: y, vi: 1 / w[i], year: 1990 + i }));
    return TreatmentHalfLife.analyze(studies, { effects: {}, treatments: ['P', 'A'], reference: 'P' }).decayResults[0];
  });
  // R 4.5.1: f <- lm(e ~ year, weights = w); half-life = predict(f, 1990) / 2 / -slope
  expect(r.slope).toBeCloseTo(-0.1029678363, 9);
  expect(r.halfLife).toBeCloseTo(4.9284395854, 7);
  expect(r.pValue).toBeCloseTo(0.0000535218, 9);
});
