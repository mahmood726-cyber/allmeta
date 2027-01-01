// Codex bug hunt: with OR selected, Analysis > Prediction Intervals showed 0.374 - 2.079 while the Verdict
// prediction-interval row showed [-0.984, 0.732], the same interval as unlabelled log-OR limits.
import { test, expect } from '@playwright/test';
const PAGE = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
async function run(page, demo) {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Skip Tutorial' }).click();
  await expect(page.locator('#quickStartModal.active')).toHaveCount(0);
  await page.locator('#loadDemoBtn').click();
  await page.locator('#demoPickerModal button', demo ? { hasText: demo } : undefined).first().click();
  await page.locator('#runAnalysisBtn').click();
  await page.waitForFunction(() => AppState.truthcert && AppState.truthcert.verdict && AppState.truthcert.verdict.severity);
}
const analysisPI = page => page.evaluate(() => {
  const h = [...document.querySelectorAll('#panel-analysis h4')].find(x => /Standard \(HTS\)/.test(x.textContent));
  return h.nextElementSibling.textContent.trim().replace(/\s+/g, ' ');   // "0.374 – 2.079"
});
for (const [label, demo, measure] of [['OR demo', undefined, 'OR'], ['generic demo', /Pre-calculated Effects \(Generic\)/, 'GEN']]) {
  test(`${label}: the Verdict prediction interval is on the same scale as Analysis`, async ({ page }) => {
    await run(page, demo);
    expect(await page.evaluate(() => AppState.results.measure)).toBe(measure);
    const a = await analysisPI(page);
    const [lo, hi] = a.split(/\s+–\s+/);
    await page.locator('[data-tab="verdict"]').first().click();
    await expect(page.locator('body')).toContainText(`[${lo}, ${hi}]`);
  });
}
