import { test, expect } from '@playwright/test';

async function loadedAndRun(page) {
  await page.goto('/Pairwiseai/main-screen.html');
  await page.waitForTimeout(1200);
  const skip = page.getByRole('button', { name: 'Skip Tutorial', exact: true });
  if (await skip.isVisible()) await skip.click();
  await page.locator('#loadDemoBtn').click();
  await page.getByRole('button', { name: '5. BCG Vaccine for TB Prevention', exact: true }).click();
  await page.locator('#runAnalysisBtn').click();
  await page.waitForFunction(() => AppState.results && AppState.results.pooled);
}
async function analysisText(page) {
  return page.evaluate(() => document.getElementById('panel-analysis').innerText);
}

for (const [sel, value] of [['#effectMeasureSelect', 'RR'], ['#tau2MethodSelect', 'REML'], ['#hksjCheckbox', false]]) {
  test(`changing ${sel} after a run does not leave stale results on screen`, async ({ page }) => {
    await loadedAndRun(page);
    expect(await analysisText(page)).toContain('OR = 0.392');
    if (typeof value === 'boolean') await page.evaluate(() => document.getElementById('hksjCheckbox').click());
    else await page.locator(sel).selectOption(value);
    const txt = await analysisText(page);
    expect(txt).toMatch(/Settings changed: press Run Analysis to update/);
    expect(await page.locator('#pwStaleBanner').count()).toBe(1);
    // a fresh run still works
    await page.locator('#runAnalysisBtn').click();
    await page.waitForFunction(() => AppState.results && AppState.results.pooled);
    expect(await analysisText(page)).not.toMatch(/Settings changed/);
    expect(await page.locator('#pwStaleBanner').count()).toBe(0);
  });
}

test('changing a setting back to the run value removes the banner', async ({ page }) => {
  await loadedAndRun(page);
  await page.locator('#effectMeasureSelect').selectOption('RR');
  expect(await page.locator('#pwStaleBanner').count()).toBe(1);
  await page.locator('#effectMeasureSelect').selectOption('OR');
  expect(await page.locator('#pwStaleBanner').count()).toBe(0);
});
