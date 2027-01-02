import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Uses the installed Playwright dependency (NODE_PATH can point to an offline install).
const require = createRequire(import.meta.url);
const { chromium, expect } = require('@playwright/test');
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const suite = new URL('../nma-dose-response-app-e2e.spec.mjs', import.meta.url);
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function pageFor(t) {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:8000' });
  t.after(() => context.close());
  // Fulfil local files directly; abort every external request, including on new pages.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:8000') return route.abort();
    let file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(root) || !existsSync(file)) return route.fulfill({ status: 404, body: '' });
    if (statSync(file).isDirectory()) file = path.join(file, 'index.html');
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
    await route.fulfill({ body: readFileSync(file), contentType: types[path.extname(file)] || 'application/octet-stream' });
  });
  await context.addInitScript(() => {
    for (const key of ['nma_wizard_completed', 'nma_tutorial_completed', 'nma-quickstart-dismissed']) localStorage.setItem(key, 'true');
  });
  return context.newPage();
}
async function open(page) {
  await page.goto('/nma-dose-response-app/index.html');
  await expect(page.locator('#status')).toHaveText('Sample loaded.', { timeout: 60_000 });
}
const tab = (page, name) => page.locator(`.main-nav-tab[data-main-tab="${name}"]`).click();

for (const entry of ['index.html', 'index.prod.html', 'nma-studio-standalone.html']) {
  for (const [typed, accepted] of [['100', 35], ['-5', 0], ['10.123', 10.1]]) {
    test(`${entry}: Results labels the accepted dose after entering ${typed}`, async t => {
      const page = await pageFor(t);
      await page.goto(`/nma-dose-response-app/${entry}`);
      await expect(page.locator('#status')).toHaveText('Sample loaded.');
      await tab(page, 'model');
      await page.locator('#modelSelect').selectOption('log_linear');
      await page.locator('#targetDoseNumber').fill(typed);
      await page.locator('#targetDoseNumber').press('Tab');
      await expect(page.locator('#targetDose')).toHaveValue(String(accepted));
      assert.equal(await page.evaluate(() => window._nmaState.targetDose), accepted);
      await page.locator('#resultsToggle').click();
      const best = await page.evaluate(() => window._nmaState.lastStats.reduce((a, b) => b.target > a.target ? b : a));
      const effect = await page.locator('#summaryBody tr').filter({
        has: page.locator('td:first-child', { hasText: new RegExp(`^${best.treatment}$`) })
      }).locator('td').nth(20).textContent();
      await expect(page.locator('#resultBestTreatment')).toHaveText(best.treatment);
      await expect(page.locator('#resultSUCRA')).toContainText(`Highest target effect ${effect.trim()} at dose ${accepted} `);
    });
  }

  test(`${entry}: rejected numeric CSV keeps the warnings and drops the fail-safe-N line of the data before`, async t => {
    const page = await pageFor(t);
    await page.goto(`/nma-dose-response-app/${entry}`);
    await expect(page.locator('#status')).toHaveText('Sample loaded.');
    const sample = await page.locator('#csvInput').inputValue();
    await tab(page, 'bias');
    const hint = await page.locator('#failsafeResult').textContent();
    await page.locator('#runOrwin').click();
    const orwin = await page.locator('#failsafeResult').textContent();
    // #918: Orwin's N pools one effect per study, so the page refuses it for dose-response arms.
    assert.match(orwin, /Not run: this method pools one effect per study/);
    await tab(page, 'data');
    await page.locator('#csvInput').fill(sample.replace('0.28', 'abc'));
    await expect(page.locator('.wf-stale:not([hidden])')).toHaveCount(4);
    await page.locator('#parseCsv').click();
    await expect(page.locator('#summaryBody tr')).toHaveCount(0);
    assert.deepEqual(await page.evaluate(() => window._nmaState.rawData), []);
    await tab(page, 'bias');
    await expect(page.locator('#failsafeResult')).toBeVisible();
    await expect(page.locator('#failsafeResult')).toHaveText(hint);
    await expect(page.locator('.wf-stale:not([hidden])')).toHaveCount(4);
    await expect(page.locator('.charts-content .wf-stale')).toBeVisible();
    // Restoring the analysed data takes the warnings away.
    await tab(page, 'data');
    await page.locator('#csvInput').fill(sample);
    await page.locator('#parseCsv').click();
    await expect(page.locator('#summaryBody tr')).toHaveCount(4);
    await expect(page.locator('.wf-stale:not([hidden])')).toHaveCount(0);
  });
}

test('unfitted reference keeps the Results target explicitly absolute', async t => {
  const page = await pageFor(t);
  await open(page);
  const sample = await page.locator('#csvInput').inputValue();
  await page.locator('#csvInput').fill(sample.replace('S4,DrugC,', 'S4,drugc,').replace('S3,DrugC,', 'S3,drugc,'));
  await page.locator('#parseCsv').click();
  await tab(page, 'model');
  await page.locator('#referenceSelect').selectOption('DrugC');
  await expect(page.locator('#qualityWarnings')).toContainText('Reference DrugC not fitted; showing absolute effects.');
  assert.equal(await page.evaluate(() => window._nmaState.relativeMode), false);
  await page.locator('#resultsToggle').click();
  await expect(page.locator('#resultSUCRA')).toContainText('absolute');
  await expect(page.locator('#resultSUCRA')).not.toContainText('relative to DrugC');
  await page.locator('#resultsPanel .wizard-close').click();
  await page.locator('#referenceSelect').selectOption('DrugA');
  await expect(page.locator('#resultSUCRA')).toContainText('relative to DrugA');
});

test('Results names the fitted tau2 estimator for nonlinear curves (one joint tau2, #918)', async t => {
  const page = await pageFor(t);
  await open(page);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('emax');
  await page.locator('#randomEffectsToggle').check();
  await page.locator('#tau2Method').selectOption('reml');
  assert.deepEqual(await page.evaluate(() => [...new Set(window._nmaState.lastStats.map(s => s.tau2Estimator))]), ['reml']);
  // #918 estimates one tau2 from the joint design for every curve type (Emax and Hill through the curve's Jacobian), with
  // the selected estimator; the earlier method-of-moments / fixed-residual PM stand-ins for nonlinear curves are gone.
  await expect(page.locator('#resultTau2Method')).toHaveText('Method: REML');
  await page.locator('#tau2Method').selectOption('pm');
  await expect(page.locator('#resultTau2Method')).toHaveText('Method: Paule-Mandel');
  await page.locator('#randomEffectsToggle').uncheck();
  await expect(page.locator('#resultTau2Method')).toHaveText('Not estimated (fixed-effect model)');
});

test('best treatment compares unrounded targets in both directions', async t => {
  const page = await pageFor(t);
  await open(page);
  // Synthetic exact log-linear curves: slopes 0.2 and 0.2001 deliberately round to the same target.
  const rows = ['study,treatment,dose,effect,se'];
  for (const [i, dose] of [5, 10, 20].entries()) {
    rows.push(`S${i},P,0,0,.1`, `S${i},A,${dose},${0.2 * Math.log(dose + 2.5)},.1`, `S${i},B,${dose},${0.2001 * Math.log(dose + 2.5)},.1`);
  }
  await page.locator('#csvInput').fill(rows.join('\n'));
  await page.locator('#parseCsv').click();
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  const targets = await page.evaluate(() => window._nmaState.lastStats.map(s => s.target));
  assert.ok(targets[2] > targets[1]);
  assert.equal(targets[1].toFixed(3), targets[2].toFixed(3));
  await expect(page.locator('#resultBestTreatment')).toHaveText('B');
  // Make both treatments negative: lower-is-better must also compare full precision.
  await tab(page, 'data');
  await page.locator('#csvInput').fill(rows.map(r => r.replace(/,(0\.[0-9]+),\.1$/, ',-$1,.1')).join('\n'));
  await page.locator('#parseCsv').click();
  await tab(page, 'model');
  await page.locator('#higherBetterToggle').uncheck();
  await expect(page.locator('#resultBestTreatment')).toHaveText('B');
});

test('stale warnings accompany the persistent chart and Results surfaces and clear after parsing', async t => {
  const page = await pageFor(t);
  await open(page);
  const sample = await page.locator('#csvInput').inputValue();
  await page.locator('#csvInput').fill('study,treatment,dose,effect,se');
  await page.locator('#parseCsv').click();
  await tab(page, 'model');
  await page.locator('#chartTabs [data-tab-button="dose"]').click();
  await expect(page.locator('#doseChart')).toBeVisible();
  await expect(page.locator('.charts-content .wf-stale')).toBeVisible();
  await page.locator('#resultsToggle').click();
  await expect(page.locator('#resultsPanel .wf-stale')).toBeVisible();
  await expect(page.locator('#resultsPanel .wf-stale')).toContainText('previous data');
  await page.locator('#resultsPanel .wizard-close').click();
  await tab(page, 'data');
  await page.locator('#csvInput').fill(sample);
  await page.locator('#parseCsv').click();
  await expect(page.locator('.charts-content .wf-stale')).toBeHidden();
  await expect(page.locator('#resultsPanel .wf-stale')).toBeHidden();
});

test('stale warnings survive an empty fitted summary and a refused input', async t => {
  const page = await pageFor(t);
  await open(page);
  await tab(page, 'model');
  // #918: free baselines are identified through the Placebo reference, so Auto fits the sample with them; Sigmoid Emax
  // (4 parameters per drug, 2 doses each) is the case the doses cannot identify: no dosed curve, only the Placebo reference.
  await page.locator('#baselineToggle').check();
  await page.locator('#modelSelect').selectOption('hill');
  await expect(page.locator('#summaryBody tr')).toHaveCount(1);
  await expect(page.locator('#summaryBody tr td:first-child')).toHaveText(['Placebo']);
  await page.locator('#chartTabs [data-tab-button="network"]').click();
  const network = await page.locator('#networkChart').evaluate(el => el.toDataURL());
  const rows = await page.evaluate(() => window._nmaState.rawData);
  assert.equal(rows.length, 13);
  await tab(page, 'data');
  await page.locator('#csvInput').fill('study,treatment,dose,effect,se');
  await page.locator('#parseCsv').click();
  await expect(page.locator('#status')).toContainText('CSV parse failed');
  // #918: refused input leaves nothing of the earlier data on the page (it used to keep the old network, marked stale);
  // the stale markers on the surfaces that still show results are kept.
  assert.deepEqual(await page.evaluate(() => window._nmaState.rawData), []);
  assert.notEqual(await page.locator('#networkChart').evaluate(el => el.toDataURL()), network);
  await expect(page.locator('.wf-stale')).toHaveCount(4);
  await expect(page.locator('.wf-stale:not([hidden])')).toHaveCount(4);
  await expect(page.locator('#wf-stale-data')).toBeVisible();
});

test('Run Analysis accepts changed data even when no curves fit before selecting Log-linear', async t => {
  const page = await pageFor(t);
  await open(page);
  const sample = await page.locator('#csvInput').inputValue();
  await tab(page, 'model');
  await page.locator('#baselineToggle').check();
  await page.locator('#modelSelect').selectOption('hill');   // no dosed curve is identified (see the test above)
  await expect(page.locator('#summaryBody tr')).toHaveCount(1);
  await tab(page, 'data');
  await page.locator('#csvInput').fill(sample.replaceAll('DrugA', 'NewDrug'));
  await page.locator('#runAnalysis').click();
  assert.ok(await page.evaluate(() => window._nmaState.rawData.some(row => row.treatment === 'NewDrug')));
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  // With the Placebo arms as the reference the free-baseline log-linear curves are identified (#918): the new data
  // are analysed, and still are with the fixed baseline.
  await expect(page.locator('#summaryBody')).toContainText('NewDrug');
  await page.locator('#baselineToggle').uncheck();
  await expect(page.locator('#summaryBody')).toContainText('NewDrug');
  await expect(page.locator('.wf-stale')).toHaveCount(4);
  await expect(page.locator('.wf-stale:not([hidden])')).toHaveCount(0);
  // A later unaccepted edit must still be labelled stale after model changes.
  await tab(page, 'data');
  await page.locator('#csvInput').fill(sample);
  await expect(page.locator('.wf-stale:not([hidden])')).toHaveCount(4);
});

// Execute the actual export E2E assertions, not a second copy of their validation logic.
async function exportCheck(page) {
  let run;
  const register = (name, fn) => { if (name.startsWith('LaTeX, Word,')) run = fn; };
  register.describe = { configure() {} };
  register.fixme = () => {};
  const helper = new URL('../helpers/nma-download-content.mjs', import.meta.url);
  const validators = existsSync(helper) ? await import(helper.href) : {};
  const code = readFileSync(suite, 'utf8').replace(/^import .*;\r?\n/gm, '');
  const execute = new Function('test', 'expect', 'readFileSync', ...Object.keys(validators), code);
  execute(register, expect, readFileSync, ...Object.values(validators));
  assert.equal(typeof run, 'function');
  await run({ page });
}

for (const kind of ['docx', 'png', 'prisma']) {
  test(`export E2E rejects corrupt ${kind} content, despite the correct filename`, async t => {
    const page = await pageFor(t);
    await page.addInitScript(kind => {
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if ((kind === 'docx' && this.download.endsWith('.docx')) ||
            (kind === 'png' && this.download.endsWith('.png')) ||
            (kind === 'prisma' && this.download === 'PRISMA-NMA-checklist.md')) {
          window.corruptedDownloads = (window.corruptedDownloads || 0) + 1;
          this.href = URL.createObjectURL(new Blob([kind === 'docx' ? 'PK' : 'INVALID EXPORT']));
        }
        return click.call(this);
      };
    }, kind);
    await assert.rejects(() => exportCheck(page));
    assert.ok(await page.evaluate(() => window.corruptedDownloads > 0), 'the requested export was corrupted');
  });
}

test('export E2E accepts actual DOCX, PNG and PRISMA downloads', async t => {
  await exportCheck(await pageFor(t));
});
