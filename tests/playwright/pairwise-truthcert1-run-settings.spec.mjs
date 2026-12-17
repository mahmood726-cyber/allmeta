import { test, expect } from '@playwright/test';

// Requirement (TruthCert Pairwise Pro, Truthcert1 production; break test of #926, 17 Dec 2026): everything shown for a
// result describes the run that produced it. After a run with REML and the z interval, changing the estimator menu to
// DerSimonian-Laird and ticking HKSJ WITHOUT running again must not change what the page says about that result.
// Defect: the menus were read again when a panel was filled in later, so
//   - the report's Methods said "DerSimonian-Laird estimator ... Hartung-Knapp-Sidik-Jonkman" beside Results that are
//     REML with the z interval;
//   - the leave-one-out, Baujat and trim-and-fill panels (filled in when their tab is first opened) were computed with
//     the menu's estimator, not the run's;
//   - the R script on the Code tab named the menu's estimator.
// Data: seven 2x2 studies (log odds ratios). R 4.5.1 / metafor 4.8-0, leave1out(rma(yi, vi, method = "REML")):
// omitting S1 gives OR 0.8229 (0.4243 to 1.5958), tau2 0.5160, I2 83.59%; the page showed the DL refit, 0.804 (I2 76.5%).
const PATH = '/Truthcert1/TruthCert-PairwisePro-v1.0-production.html';
const STUDIES = [[12, 60, 25, 58], [30, 150, 28, 149], [8, 45, 3, 47], [55, 400, 90, 395], [17, 80, 9, 82], [40, 210, 71, 205], [5, 33, 14, 35]]
  .map(([events_t, n_t, events_c, n_c], i) => ({ name: `S${i + 1}`, events_t, n_t, events_c, n_c }));

async function runThenChangeMenus(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => d.dismiss());
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  await page.goto(PATH, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof loadDemoDataset === 'function' && typeof runAnalysis === 'function');
  await page.evaluate(async studies => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') { if (e.checked !== v) e.click(); } else { e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } };
    DEMO_DATASETS.__T = { name: 't', dataType: 'binary', category: 'binary', measure: 'OR', studies };
    loadDemoDataset('__T'); await w(400);
    set('effectMeasureSelect', 'OR'); set('tau2MethodSelect', 'REML'); set('hksjCheckbox', false);
    const prev = AppState.results; document.getElementById('runAnalysisBtn').click();
    for (let i = 0; i < 300 && (!AppState.results || AppState.results === prev); i++) await w(100);
    await w(500);
    // the menus change; no new run
    set('tau2MethodSelect', 'DL'); set('hksjCheckbox', true);
  }, STUDIES);
  return errors;
}
const openTab = async (page, tab) => {
  await page.evaluate(t => document.querySelector(`[data-tab="${t}"]`).click(), tab);
  await page.waitForTimeout(1500);
  return page.evaluate(t => document.getElementById('panel-' + t).innerText, tab);
};

test('the report Methods name the estimator and interval of the run, not of the menus', async ({ page }) => {
  const errors = await runThenChangeMenus(page);
  const report = await openTab(page, 'report');
  expect(report).toContain('restricted maximum likelihood(REML) estimator');
  expect(report).toContain('Wald-type method');
  expect(report).not.toContain('DerSimonian-Laird estimator');
  expect(report).not.toMatch(/Hartung-Knapp-Sidik-Jonkman\(HKSJ\)adjustment/);
  expect(errors).toEqual([]);
});

test('leave-one-out filled in on a later tab is refitted with the estimator of the run', async ({ page }) => {
  const errors = await runThenChangeMenus(page);
  await openTab(page, 'heterogeneity');   // the leave-one-out refits are made when this tab is first opened
  const bias = await openTab(page, 'bias');   // and their table is on this one
  const s1 = bias.split('\n').find(l => /^S1\t/.test(l));
  expect(s1, 'the leave-one-out row of S1').toBeTruthy();
  // R (REML): 0.8229 (0.4243 to 1.5958), I2 83.6%
  expect(s1).toMatch(/^S1\t0\.823\t0\.424– 1\.596\t83\.6%/);
  const loo = await page.evaluate(() => AppState.results.loo.results[0]);
  expect(Math.abs(Math.exp(loo.theta) - 0.8229)).toBeLessThan(5e-5);
  expect(errors).toEqual([]);
});

test('the R script on the Code tab names the estimator of the run', async ({ page }) => {
  const errors = await runThenChangeMenus(page);
  await openTab(page, 'code');
  const code = await page.evaluate(() => { updateCodePanel(); return document.getElementById('panel-code').innerText; });
  expect(code).toContain('method="REML", test="z"');
  expect(code).not.toContain('method="DL", test=');
  expect(errors).toEqual([]);
});
