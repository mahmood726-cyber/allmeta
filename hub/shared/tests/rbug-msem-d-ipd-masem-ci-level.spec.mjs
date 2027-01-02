// Bug-bench against the metaSEM 2.0 register, lane D, class M8 (rows 33, 34: an interval labelled 95% that is a 90%
// interval). IPD-Meta-Pro > Analysis > MASEM Mediation prints the interval of the indirect effect under a fixed
// "95% CI" heading, but computes it with the confidence level of the last main analysis (getConfZ()).
// After Run Analysis at 90% the column headed "95% CI" held estimate -+ 1.6449 SE.
//
// Reference: limits = estimate -+ z SE with z = 1.959964 (95%), 1.644854 (90%), 2.575829 (99%), from the estimate and
// SE the dialog prints to 4 decimals (so limits are checked to 6e-4).
import { test, expect } from '@playwright/test';

async function mediation(page) {
  await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((m) => m.remove()); showMediationAnalysis(); });
  await page.selectOption('#semExposure', 'treatment'); await page.selectOption('#semMediator', 'hamd_baseline');
  await page.selectOption('#semOutcome', 'hamd_endpoint'); await page.selectOption('#semStudy', 'study_id');
  await page.click('button[onclick="runMASEMAnalysis()"]');
  await page.waitForFunction(() => document.querySelectorAll('#masemResults th').length > 0);   // the overlay is new each time; a fixed 250 ms was too short in Firefox on GitHub
  return page.evaluate(() => {
    const host = document.getElementById('masemResults');
    const heads = [...host.querySelectorAll('th')].map((t) => t.innerText.trim());
    const row = [...host.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td')].map((c) => c.innerText.trim())).find((c) => c[0] && c[0].startsWith('Indirect'));
    const e = MetaAnalyticSEM.runMediationAnalysis(APP.data, { exposure: 'treatment', mediator: 'hamd_baseline', outcome: 'hamd_endpoint', studyVar: 'study_id' }).effects.indirect;
    return { heads, row, est: e.estimate, se: e.se };
  });
}

test('the interval of the indirect effect is headed with the level it was computed at', async ({ page }) => {
  await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  await page.waitForFunction(() => typeof showMediationAnalysis === 'function' && typeof loadExampleData === 'function');
  await page.evaluate(() => loadExampleData('continuous'));
  await page.waitForFunction(() => APP.data && APP.data.length === 380);
  for (const [value, pct, z] of [['0.95', '95', 1.959963984540054], ['0.90', '90', 1.6448536269514722], ['0.99', '99', 2.5758293035489004]]) {
    await page.selectOption('#confLevel', value, { force: true });   // Analysis settings panel; it may not be the open tab
    await page.evaluate(() => runAnalysis());                         // the main analysis stores the chosen level
    await page.waitForFunction((v) => APP.config.confLevel === Number(v) && APP.results, value);
    const m = await mediation(page);
    const ci = m.heads.find((h) => /CI$/.test(h));
    expect(ci, 'heading at level ' + value).toBe(pct + '% CI');
    const [lo, hi] = m.row[2].replace(/[\[\]]/g, '').split(',').map(Number);
    expect(Math.abs(lo - (m.est - z * m.se)), `lower limit at ${pct}%`).toBeLessThan(6e-4);
    expect(Math.abs(hi - (m.est + z * m.se)), `upper limit at ${pct}%`).toBeLessThan(6e-4);
  }
});
