import { test, expect } from '@playwright/test';
import { armCsv, pairRows, wideCsv } from './fixtures/rr-boundary/second-check.mjs';
import { orderCases, sixOrders } from './fixtures/rr-boundary/arm-orders.mjs';

// Keep this regression offline, including page assets and browser-side validation.
test.beforeEach(async ({ context, baseURL }) => {
  const allowed = new Set(['127.0.0.1', 'localhost', new URL(baseURL || 'http://127.0.0.1').hostname]);
  await context.route('**/*', route => allowed.has(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
});

for (const c of orderCases) for (const arms of sixOrders(c.arms)) {
  const label = `${c.name} ${arms.map(a => a.treatment).join(',')}`;
  test(`analyse-my-data visibly excludes ${label}`, async ({ page }) => {
    await page.goto('/analyse-my-data/');
    await page.locator('#data').fill(armCsv([...arms, ...c.base]));
    await page.locator('#go-plan').click();
    await page.locator('#pl-main-measure').selectOption('RR');
    await page.locator('#pl-main-reference').selectOption('A');
    await page.locator('#pl-main-model').selectOption('random');
    await page.locator('#pl-main-estimator').selectOption('REML');
    await page.locator('#plan-run').click();
    await expect(page.locator('body')).toContainText('3 studies, 3 treatments');
    await expect(page.locator('body')).toContainText(c.name);
    await expect(page.locator('body')).toContainText(c.reason);
    await expect(page.locator('body')).toContainText('left out');
    await expect(page.locator('trial')).toHaveCount(0);
  });
  test(`NMA Pro visibly excludes and exports ${label}`, async ({ page }) => {
    await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
    await page.locator('#fileInput').setInputFiles({ name: 'rr-orders.csv', mimeType: 'text/csv', buffer: Buffer.from(wideCsv([...arms, ...c.base])) });
    await page.locator('#effectMeasureSelect').selectOption('RR');
    await page.locator('#referenceSelect').selectOption('A');
    await page.locator('#smallStudyCorrectionSelect').selectOption('none');
    await page.locator('#rankingSimInput').fill('200');
    await page.locator('#runAnalysisBtn').click();
    await expect.poll(() => page.evaluate(() => AppState.results?.processed.length)).toBe(3);
    await expect(page.getByRole('tab', { name: 'Results', exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 15000 });
    const notice = page.locator('#droppedRowsNotice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(c.name);
    await expect(notice).toContainText(c.reason);
    await expect(notice).toContainText('left out');
    await expect(notice.locator('trial')).toHaveCount(0);
    const result = await page.evaluate(base => {
      const control = FrequentistNMA.analyze(base, { reference: 'A', effectMeasure: 'RR', estimator: 'REML', smallStudyCorrection: 'none', zeroCellCorrection: 'haldane' });
      const select = fit => ({ effects: fit.effects, Q: fit.heterogeneity.Q, tau2: fit.tau2 });
      const download = ExternalBenchmark.download;
      let script;
      try { ExternalBenchmark.download = (_name, text) => { script = text; }; exportGoldenParityScript(); }
      finally { ExternalBenchmark.download = download; }
      return { actual: select(AppState.results), expected: select(control), script,
        controlScript: ExternalBenchmark.makeRScript(base, { reference: 'A', effectMeasure: 'RR', estimator: 'REML', direction: AppState.direction }) };
    }, pairRows(c.base));
    expect(result.actual).toEqual(result.expected);
    expect(result.script).toContain(`Study ${c.name} left out:`);
    expect(result.script.slice(result.script.indexOf('library(netmeta)'))).toEqual(result.controlScript.slice(result.controlScript.indexOf('library(netmeta)')));
  });
}
