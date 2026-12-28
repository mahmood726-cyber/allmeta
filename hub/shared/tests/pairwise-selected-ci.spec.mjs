import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('fixtures/pairwise-selected-ci.json', import.meta.url), 'utf8'));
const floorText = 'HKSJ with floor max(1, Q/(k-1)); q = 1';
async function download(page, action) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.evaluate(action)]);
  return readFileSync(await d.path(), 'utf8');
}
async function choose(page, hksj, method = 'REML') {
  await page.evaluate(({hksj, method}) => {
    const box = document.getElementById('hksjCheckbox');
    if (box.checked !== hksj) box.click();
    const menu = document.getElementById('tau2MethodSelect');
    menu.value = method; menu.dispatchEvent(new Event('change', {bubbles:true}));
  }, {hksj, method});
}
async function run(page, hksj) {
  await choose(page, hksj);
  await page.evaluate(() => { window.__previousResult = AppState.results; });
  await page.locator('#runAnalysisBtn').click();
  await page.waitForFunction(() => AppState.results?.pooled && AppState.results !== window.__previousResult);
}

for (const hksj of [true, false]) {
  test(`completed ${hksj ? 'floored HKSJ' : 'Wald'} run controls headline, forest and exports`, async ({ page }) => {
    test.setTimeout(90_000);
    page.on('dialog', d => d.dismiss());
    await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
    await page.goto('/Pairwiseai/main-screen.html');
    await page.locator('#loadDemoBtn').click();
    await page.locator('#demoPickerModal button').first().click();
    await page.locator('#tau2MethodSelect').selectOption('REML');
    // A Wald run provides an unchanged-data/diagnostics control for the HKSJ run.
    await run(page, false);
    const control = await page.evaluate(() => AppState.results);
    const csv = await download(page, () => exportCSV());
    await run(page, hksj);
    const result = await page.evaluate(() => AppState.results);
    const expected = ref.fits[hksj ? 'adhoc' : 'z'];
    expect(result.studies.map(({name, events_t,n_t,events_c,n_c}) => ({name,events_t,n_t,events_c,n_c}))).toEqual(ref.studies);
    for (const key of ['pooled', 'fixed', 'het', 'tau2Result', 'yi', 'vi', 'pi', 'tau2_all', 'pairwiseConsensus'])
      expect(result[key], key).toEqual(control[key]);
    const nntPoints = r => r.nnt_range.map(({baseline_risk, treatment_risk, ARR, NNT, type}) => ({baseline_risk, treatment_risk, ARR, NNT, type}));
    expect(nntPoints(result)).toEqual(nntPoints(control));
    for (const [i, yi] of result.yi.entries()) expect(yi).toBeCloseTo(ref.yi[i], 12);
    if (hksj) {
      for (const key of ['ci_lower', 'ci_upper', 'p_value']) expect(result.hksj[key]).toBeCloseTo(expected[key], 6);
      expect(result.hksj.q_hksj).toBe(1);
      expect(result.hksj.q_raw).toBeCloseTo(expected.q_raw, 12);
    }
    const lo = Math.exp(expected.ci_lower).toFixed(3), hi = Math.exp(expected.ci_upper).toFixed(3);
    const primary = page.locator('#panel-analysis .stat-card').nth(1);
    await expect.soft(primary).toContainText(`${lo} – ${hi}`);
    await expect.soft(primary).toContainText(hksj ? 'HKSJ' : 'Wald');
    if (hksj) await expect.soft(primary).toContainText(floorText);
    const forest = await page.evaluate(() => document.getElementById('forestPlot').data);
    const diamond = forest.find(t => /pooled/i.test(t.name || ''));
    expect(diamond).toBeTruthy();
    expect.soft(diamond.x[0] - diamond.error_x.arrayminus[0]).toBeCloseTo(Math.exp(expected.ci_lower), 6);
    expect.soft(diamond.x[0] + diamond.error_x.array[0]).toBeCloseTo(Math.exp(expected.ci_upper), 6);

    if (hksj) {
      const row = page.locator('#pairwisePoolingSummaryCard tr').filter({hasText:'Random-effects (HKSJ CI)'});
      await expect.soft(row).toContainText(expected.p_value.toFixed(4));
    }
    await page.evaluate(() => renderClinicalPanel(AppState.results));
    expect.soft(await page.locator('#panel-clinical').textContent()).toContain(`${lo} \u2013 ${hi}`);

    // Edit controls, but do not run. All output must still describe the completed run.
    await choose(page, !hksj, 'DL');
    const json = JSON.parse(await download(page, () => exportAnalysisJSON()));
    expect.soft(json.settings.hksj).toBe(hksj);
    expect.soft(json.settings.tau2Method).toBe('REML');
    for (const key of ['theta', 'se', 'ci_lower', 'ci_upper', 'p_value'])
      expect.soft(json.results.pooled[key], key).toBeCloseTo(expected[key], 6);
    expect.soft(json.results.pooled.ci_method).toBe(hksj ? 'HKSJ' : 'Wald');
    if (hksj) {
      expect.soft(json.results.pooled.t).toBeCloseTo(expected.statistic, 6);
      expect.soft(json.results.pooled.df).toBe(1);
      expect.soft(json.results.pooled.z).toBeNull();
      expect.soft(JSON.stringify(json)).toContain(floorText);
    }
    expect(await download(page, () => exportCSV())).toBe(csv); // CSV contains input studies, no pooled CI.
    await page.evaluate(() => { renderCodePanel(AppState.results); renderReportPanel(AppState.results); generateFullReport(); });
    const code = await page.evaluate(() => document.getElementById('rCode').textContent);
    const mainFit = code.match(/res <- rma\([\s\S]*?slab = study\)/)?.[0];
    expect.soft(mainFit).toContain(`test = "${hksj ? 'adhoc' : 'z'}"`);
    expect.soft(mainFit).toContain('method = "REML"');
    const methods = await download(page, () => downloadReportSection('methodsContent', 'methods'));
    expect.soft(methods).toContain('restricted maximum likelihood (REML)');
    expect.soft(methods).toContain(hksj ? floorText : 'Wald-type');
    const report = await download(page, () => downloadReportSection('resultsContent', 'results'));
    expect.soft(report).toContain(Math.exp(expected.ci_lower).toFixed(2));
    expect.soft(report).toContain(Math.exp(expected.ci_upper).toFixed(2));
    const writeback = await page.evaluate(() => buildTruthCertMethodsResultsWriteback());
    expect.soft(writeback.payload.summary.tauMethod).toBe('REML');
    expect.soft(writeback.payload.summary.hksj).toBe(hksj);
    expect.soft(writeback.payload.methodsMarkdown).toContain(hksj ? floorText : 'Wald');
    const brief = await page.evaluate(() => generateMethodsSection(AppState.results, {length:'brief'}));
    expect.soft(brief).toContain(hksj ? floorText : 'Wald');
    // Re-run applies the edited choices, and can switch back without changing raw estimators.
    await run(page, !hksj);
    const switched = JSON.parse(await download(page, () => exportAnalysisJSON()));
    expect(switched.settings.hksj).toBe(!hksj);
    expect(switched.results.pooled.ci_lower).toBeCloseTo(ref.fits[hksj ? 'z' : 'adhoc'].ci_lower, 6);
  });
}
