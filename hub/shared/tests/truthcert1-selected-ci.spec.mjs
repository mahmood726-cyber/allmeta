import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { readFileSync } from 'node:fs';

// Like the existing run-settings spec, pending controls do not rerun a completed analysis.
// All result exports must identify that completed run. HKSJ keeps max(1, Q/(k-1)).
const PAGE = '/Truthcert1/TruthCert-PairwisePro-v1.0-production.html';
const FLOOR = 'HKSJ with floor max(1, Q/(k-1)); q = ';

async function open(page) {
  page.on('dialog', d => d.type() === 'prompt' ? d.accept('1') : d.dismiss());
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  await page.goto(PAGE);
  await page.waitForFunction(() => typeof loadDemoDataset === 'function');
  await page.locator('#loadDemoBtn').click(); // Demo 1, existing input rows
  await expect(page.locator('#studyTableBody tr')).toHaveCount(2);
}
async function run(page, hk) {
  await page.locator('[data-tab="data"]').click();
  await page.locator('#hksjCheckbox').setChecked(hk);
  await page.evaluate(() => { window.__previousResult = AppState.results; });
  await page.locator('#runAnalysisBtn').click();
  await page.waitForFunction(() => AppState.results?.pooled && AppState.results !== window.__previousResult);
  await page.waitForFunction(() => document.getElementById('forestPlot')?.data?.some(t => t.name === 'Pooled'));
  return page.evaluate(() => JSON.parse(JSON.stringify(AppState.results)));
}
async function download(page, action) {
  const pending = page.waitForEvent('download');
  await page.evaluate(action);
  const stream = await (await pending).createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}
const json = page => download(page, () => exportAnalysisJSON()).then(JSON.parse);
const csv = page => download(page, () => exportCSV()); // input rows, no pooled interval
async function views(page) {
  await page.evaluate(() => { updateCodePanel(); renderReportPanel(AppState.results); });
  await page.waitForFunction(() => document.getElementById('methodsContent')?.textContent);
  return page.evaluate(() => ({
    headline: document.getElementById('panel-analysis').textContent,
    forest: document.getElementById('forestPlot').data,
    methods: document.getElementById('methodsContent').textContent,
    results: document.getElementById('resultsContent').textContent,
    code: document.querySelector('#panel-code pre code').textContent,
    table: document.getElementById('studyTableBody').textContent,
  }));
}

for (const hk of [false, true]) {
  test(`pending HKSJ=${!hk} exports the completed HKSJ=${hk} run`, async ({ page }) => {
    await open(page);
    const result = await run(page, hk);
    const before = await json(page), shown = await views(page), rows = await csv(page);
    await page.locator('[data-tab="data"]').click();
    await page.locator('#hksjCheckbox').setChecked(!hk);
    await page.locator('#tau2MethodSelect').selectOption('DL');
    const after = await json(page);
    expect(after.settings.hksj).toBe(hk);
    expect(after.settings.tau2Method).toBe('REML');
    expect(after.settings).toEqual(before.settings);
    expect(after.results).toEqual(before.results);
    expect(after.studies).toEqual(before.studies);
    expect(await csv(page)).toBe(rows);
    expect(await views(page)).toEqual(shown);
    expect(shown.code).toContain(`test="${hk ? 'adhoc' : 'z'}"`);
    const selected = result.hksj || result.pooled;
    expect(after.results.pooled.ci_lower).toBe(selected.ci_lower);
    expect(after.results.pooled.ci_upper).toBe(selected.ci_upper);
    const pooled = shown.forest.find(t => t.name === 'Pooled');
    expect(pooled.x[0] - pooled.error_x.arrayminus[0]).toBeCloseTo(Math.exp(selected.ci_lower), 12);
    expect(pooled.x[0] + pooled.error_x.array[0]).toBeCloseTo(Math.exp(selected.ci_upper), 12);
    for (const v of [selected.ci_lower, selected.ci_upper]) {
      expect(shown.headline).toContain(Math.exp(v).toFixed(3));
      expect(shown.results).toContain(Math.exp(v).toFixed(2));
    }
    const report = await download(page, () => downloadFullReport('txt'));
    expect(report).toContain(shown.methods);
    if (hk) {
      expect(shown.headline).toContain(FLOOR);
      expect(report).toContain(FLOOR);
      expect(after.results.hartung_knapp.description).toContain(FLOOR);
    } else expect(shown.methods).toContain('Wald-type method');
    // Pending nested options and edited input rows must not relabel the completed result either.
    await page.evaluate(() => {
      AppState.settings.bayesianPriors.theta_mean = 99;
      document.querySelector('#studyTableBody input').value = 'Pending edit';
    });
    expect((await json(page)).settings).toEqual(before.settings);
    expect((await json(page)).studies).toEqual(before.studies);
  });
}

test('fresh HKSJ preserves the floor and matches local metafor adhoc, including exported R', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  const wald = await run(page, false), hk = await run(page, true);
  for (const key of ['pooled', 'studies', 'yi', 'vi', 'tau2', 'tau2_all', 'het', 'pi'])
    expect(hk[key], `${key} is independent of the selected CI`).toEqual(wald[key]);
  const shown = await views(page);
  // Execute the exported main fit; its optional Egger example needs more than Demo 1's two rows.
  const script = `
library(metafor)
stopifnot(as.character(packageVersion('metafor')) == '5.2.1')
yi <- c(${hk.yi.join(',')})
vi <- c(${hk.vi.join(',')})
a <- rma(yi, vi, method='REML', test='adhoc')
w <- 1/(vi + a$tau2)
q <- sum(w * (yi - as.numeric(a$b))^2)/(length(yi)-1)
se <- sqrt(max(1,q)/sum(w))
stopifnot(q < 1, abs(a$se-se) < 1e-12)
stopifnot(max(abs(c(a$ci.lb,a$ci.ub) - (as.numeric(a$b)+c(-1,1)*qt(.975,a$k-1)*se))) < 1e-12)
cat('ORACLE', jsonlite::toJSON(list(version=as.character(packageVersion('metafor')), q=q,
 theta=as.numeric(a$b), se=a$se, lower=a$ci.lb, upper=a$ci.ub, p=a$pval), digits=I(17), auto_unbox=TRUE), '\\n')
${shown.code.split('# Forest plot')[0]}
cat('EXPORTED', jsonlite::toJSON(list(lower=res$ci.lb,upper=res$ci.ub,test=res$test), digits=I(17),auto_unbox=TRUE), '\\n')
`;
  const out = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', '-'], {
    input: script, encoding: 'utf8', timeout: 90000, cwd: tmpdir(),
  });
  expect(out.status, out.stderr).toBe(0);
  const ref = JSON.parse(out.stdout.match(/^ORACLE (.+)$/m)[1]);
  const exported = JSON.parse(out.stdout.match(/^EXPORTED (.+)$/m)[1]);
  console.log('FLOORED_HKSJ_R', JSON.stringify({ ref, exported, page: hk.hksj }));
  for (const [key, value] of [['se_hksj', ref.se], ['ci_lower', ref.lower], ['ci_upper', ref.upper], ['p_value', ref.p]])
    expect(hk.hksj[key]).toBeCloseTo(value, 6);
  expect(hk.hksj.q_hksj).toBe(1);
  expect(hk.hksj.q_bounded).toBe(true);
  expect(exported.test).toBe('adhoc');
  expect(exported.lower).toBeCloseTo(ref.lower, 6);
  expect(exported.upper).toBeCloseTo(ref.upper, 6);
  expect(shown.headline).toContain('0.374 – 2.079');
  expect(shown.headline).toContain(FLOOR + '1');
  expect(shown.methods).toContain(FLOOR + '1');
  const saved = await json(page);
  expect(saved.results.hartung_knapp.q_hksj).toBe(1);
  expect(saved.results.hartung_knapp.q_raw).toBeCloseTo(ref.q, 12);
  expect(saved.results.hartung_knapp.description).toContain('floor applied');
  expect(shown.code).toContain(FLOOR);
  for (const length of ['brief', 'standard', 'detailed']) {
    expect(await page.evaluate(length => generateMethodsSection(AppState.results, { length }), length)).toContain(FLOOR);
  }
  console.log('DEMO_1_UNCHANGED', JSON.stringify({
    pooled: hk.pooled, evalue: hk.evalue, waldEvalue: wald.evalue, het: hk.het, pi: hk.pi,
  }));
  const restored = await run(page, false);
  for (const key of ['pooled', 'studies', 'yi', 'vi', 'tau2', 'tau2_all', 'het', 'pi', 'evalue'])
    expect(restored[key]).toEqual(wald[key]);
  expect((await json(page)).settings.hksj).toBe(false);
  expect((await json(page)).results.pooled.ci_method).toBe('Wald');
});

test('q above one is disclosed without changing it; older saved results never borrow pending settings', async ({ page }) => {
  await open(page);
  const bcg = JSON.parse(readFileSync(new URL('unit/truthcert1-r-validation.json', import.meta.url), 'utf8'))
    .cases.find(c => c.name === 'BCG');
  // Full source-backed BCG rows from the existing R archive (the menu's demo is a subset).
  await page.evaluate(bcg => {
    DEMO_DATASETS.__selectedCI = { dataType: 'binary', measure: 'OR', studies: bcg.a.map((a, i) => ({
      name: `BCG row ${i + 1}`, events_t: a, n_t: bcg.n1[i], events_c: bcg.c[i], n_c: bcg.n2[i],
    })) };
    loadDemoDataset('__selectedCI');
  }, bcg);
  const r = await run(page, true);
  expect(r.hksj.q_raw).toBeGreaterThan(1);
  expect(r.hksj.q_hksj).toBe(r.hksj.q_raw);
  const shown = await views(page);
  expect(shown.headline).toContain('floor not applied');
  expect(shown.methods).toContain('floor not applied');
  expect(shown.code).toContain('test="adhoc"');
  const completeCode = await page.evaluate(() => generateRCode(AppState.results, {
    method: pwRunMethod(AppState.results), hksj: !!AppState.results.hksj,
  }));
  expect(completeCode).toContain('test="adhoc"');
  expect(completeCode).toContain(FLOOR);
  const before = await json(page);
  // Emulate a project created before snapshots existed. Only saved facts may be recovered.
  await page.evaluate(() => {
    delete AppState.results.analysisSettings;
    delete AppState.results.inputStudies;
    AppState.settings.hksj = false;
    AppState.settings.tau2Method = 'DL';
    AppState.settings.effectMeasure = 'RR';
  });
  const legacy = await json(page);
  expect(legacy.settings).toMatchObject({ hksj: true, tau2Method: 'REML', effectMeasure: 'OR' });
  expect(legacy.results).toEqual(before.results);
  expect(legacy.studies).toEqual(r.studies);
});
