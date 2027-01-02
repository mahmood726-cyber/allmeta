// NMA Pro: the reference treatment (fixed zero effect, se 0) must still compete in the MID-adjusted ranking.
import { test, expect } from '@playwright/test';

test('MID ranking does not punish whichever treatment is the reference', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof runAnalysis === 'function' && typeof AppState !== 'undefined');
  await page.locator('#runAnalysisBtn').click();
  await page.waitForFunction(() => AppState.midRankingResult && AppState.results, null, { timeout: 60_000 });
  const first = await page.evaluate(() => ({ ref: AppState.results.reference, rows: AppState.midRankingResult.rankings.map(r => ({ t: r.treatment, mid: r.midPscore, best: r.pMeaningfullyBest })) }));
  const other = 'TNK';
  expect(first.ref).not.toBe(other);
  const before = first.rows.find(r => r.t === other);

  await page.locator('#tab-data').click();
  await page.selectOption('#referenceSelect', other);
  await page.evaluate(() => { AppState.midRankingResult = null; });
  await page.locator('#runAnalysisBtn').click();
  await page.waitForFunction(() => AppState.midRankingResult && AppState.results, null, { timeout: 60_000 });
  const second = await page.evaluate(() => ({ ref: AppState.results.reference, rows: AppState.midRankingResult.rankings.map(r => ({ t: r.treatment, mid: r.midPscore, best: r.pMeaningfullyBest })) }));
  expect(second.ref).toBe(other);
  const after = second.rows.find(r => r.t === other);
  // Same treatment, same data: choosing it as reference must not collapse its MID score (the effects are drawn jointly with their covariances, so only simulation error is left; separate draws moved P(meaningfully best) of TNK from 0.33 to 0.25).
  expect(Math.abs(after.mid - before.mid)).toBeLessThan(0.05);
  expect(Math.abs(after.best - before.best)).toBeLessThan(0.06);
  // The old reference must not be inflated either.
  const oldBefore = first.rows.find(r => r.t === first.ref).mid;
  const oldAfter = second.rows.find(r => r.t === first.ref).mid;
  expect(Math.abs(oldAfter - oldBefore)).toBeLessThan(0.05);
  // every treatment, not only the two that swap places
  for (const r of first.rows) { const s2 = second.rows.find(x => x.t === r.t); expect(Math.abs(s2.mid - r.mid)).toBeLessThan(0.05); expect(Math.abs(s2.best - r.best)).toBeLessThan(0.06); }
});
