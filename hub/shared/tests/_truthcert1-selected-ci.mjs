import { expect } from '@playwright/test';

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

export { FLOOR, open, run, download, json, csv, views };
