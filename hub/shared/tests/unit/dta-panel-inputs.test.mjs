import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('@playwright/test');
const root = new URL('../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';
const rows = 'A,20,3,4,70\nB,15,6,5,80\nC,30,2,8,60\nD,12,5,6,90';

async function withPage(fn) {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const file = new URL('.' + url.pathname, root);
      if (!file.href.startsWith(root.href)) return route.abort();
      try { await route.fulfill({ path: fileURLToPath(file) }); }
      catch { await route.fulfill({ status: 404, body: 'Not found' }); }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(120000); // Small boundary fits can require many optimizer restarts.
    await page.goto(origin + '/dta-glmm/index.html');
    await fn(page);
  } finally { await browser.close(); }
}


// The copula fit runs in a worker: click, then wait until the button is enabled again and the progress text is gone.
async function fitCopula(page) {
  await page.locator('#cop-run').click();
  await page.waitForFunction(() => !document.getElementById('cop-run').disabled && !/^Fitting/.test(document.getElementById('cop-result').textContent), null, { timeout: 60000 });
}

test('heterogeneous beta/Gaussian copula input produces a result table', () => withPage(async page => {
  await page.locator('#f-data').fill('study,TP,FN,FP,TN\nA,0,10,1,9\nB,1,9,10,0\nC,9,1,0,10\nD,10,0,9,1');
  await page.locator('#btn-run').click();
  await page.locator('#cop-margin').selectOption('beta');
  await page.locator('#cop-family').selectOption('bvn');
  await fitCopula(page);
  const result = await page.evaluate(() => window.__almDtaCopula);
  assert.ok(result, await page.locator('#cop-result').innerText());
  assert.equal(result.fit.k, 4);
  assert.equal(result.fit.atLimit, false);
  assert.ok(Number.isFinite(result.fit.logLik));
  assert.equal(await page.locator('#cop-table').count(), 1);
  assert.equal(await page.locator('#cop-r').isDisabled(), false);
}));

test('latent named count columns retain their meaning when reordered', () => withPage(async page => {
  await page.locator('#lc-data').fill('label,y00,y01,y10,y11\n' + rows);
  await page.locator('#lc-run').click();
  const fit = await page.evaluate(() => window.__almDtaLatent);
  assert.ok(fit, await page.locator('#lc-result').innerText());
  assert.ok(Math.abs(fit.estimates[0] - 0.791298) < 1e-4, `prevalence ${fit.estimates[0]}`);
  const canonical = rows.split('\n').map(row => { const [label, ...counts] = row.split(','); return [label, ...counts.reverse()].join(','); }).join('\n');
  await page.locator('#lc-data').fill('label,y11,y10,y01,y00\n' + canonical);
  await page.locator('#lc-run').click();
  const ordered = await page.evaluate(() => window.__almDtaLatent);
  assert.deepEqual(fit.estimates, ordered.estimates);
  await page.locator('#lc-data').fill('label,TN,FN,FP,TP\n' + rows);
  await page.locator('#lc-run').click();
  assert.deepEqual(await page.evaluate(() => window.__almDtaLatent.estimates), ordered.estimates);
}));

test('latent duplicate count headers are rejected', () => withPage(async page => {
  await page.locator('#lc-data').fill('label,y11,y11,y01,y00\n' + rows);
  await page.locator('#lc-run').click();
  assert.equal(await page.evaluate(() => window.__almDtaLatent), null);
  assert.match(await page.locator('#lc-result').innerText(), /header|column/i);
}));

test('latent numeric and mixed header aliases give the same four-study fit as named headers', () => withPage(async page => {
  await page.locator('#lc-data').fill('label,y11,y10,y01,y00\n' + rows);
  await page.locator('#lc-run').click();
  const expected = await page.evaluate(() => window.__almDtaLatent);
  assert.equal(expected.k, 4);
  for (const header of ['label,11,10,01,00', 'label,11,y10,01,y00']) {
    await page.locator('#lc-data').fill(header + '\n' + rows);
    await page.locator('#lc-run').click();
    assert.deepEqual(await page.evaluate(() => window.__almDtaLatent), expected);
    assert.match(await page.locator('#lc-table caption').innerText(), /4 studies/);
  }
  const reversed = rows.split('\n').map(row => {
    const [label, ...counts] = row.split(',');
    return [label, ...counts.reverse()].join(',');
  }).join('\n');
  await page.locator('#lc-data').fill('label,00,01,10,11\n' + reversed);
  await page.locator('#lc-run').click();
  assert.deepEqual(await page.evaluate(() => window.__almDtaLatent), expected);
}));

test('latent duplicate numeric header aliases are rejected', () => withPage(async page => {
  await page.locator('#lc-data').fill('label,11,11,01,00\n' + rows);
  await page.locator('#lc-run').click();
  assert.equal(await page.evaluate(() => window.__almDtaLatent), null);
  assert.match(await page.locator('#lc-result').innerText(), /header must name each count column exactly once/);
}));

test('latent headerless numeric data are not mistaken for numeric header aliases', () => withPage(async page => {
  // Observe parser output without making this input-validation test depend on identifiability.
  await page.evaluate(() => {
    window.DtaLatent.fit = data => { window.parsedLatentData = data; throw new Error('Captured input'); };
  });
  await page.locator('#lc-data').fill('A,11,10,01,00\n' + rows);
  await page.locator('#lc-run').click();
  assert.deepEqual(await page.evaluate(() => window.parsedLatentData), {
    y11: [11, 20, 15, 30, 12], y10: [10, 3, 6, 2, 5],
    y01: [1, 4, 5, 8, 6], y00: [0, 70, 80, 60, 90]
  });
}));

test('changing the main example invalidates the copula display and download', () => withPage(async page => {
  await fitCopula(page);
  assert.equal(await page.evaluate(() => window.__almDtaCopula.fit.k), 14);
  await page.locator('#f-example').selectOption('sparse');
  assert.equal(await page.evaluate(() => window.__almDtaGlmm.fit.k), 9);
  assert.equal(await page.locator('#cop-table').count(), 0);
  assert.equal(await page.evaluate(() => window.__almDtaCopula), null);
  assert.equal(await page.locator('#cop-r').isDisabled(), true);
}));

test('default copula fit visibly warns about quadrature and withholds unreliable SEs', () => withPage(async page => {
  await fitCopula(page);
  const fit = await page.evaluate(() => window.__almDtaCopula.fit);
  assert.equal(fit.se, null);
  assert.match(await page.locator('#cop-quadrature').innerText(), /quadrature.*approximate/i);
  assert.match(await page.locator('#cop-table caption').innerText(), /approximate/i);
  assert.deepEqual(await page.locator('#cop-table tbody tr').evaluateAll(rows =>
    rows.slice(0, 5).map(row => row.cells[2].textContent)), Array(5).fill('n/a'));
  assert.doesNotMatch(await page.locator('#cop-fit').innerText(), /compared by AIC/);
  // The compatibility script must carry the same warning, not silently restore unsafe SEs.
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#cop-r').click()]);
  const { readFileSync } = await import('node:fs');
  const script = readFileSync(await download.path(), 'utf8');
  assert.match(script, /quadrature.*approximate/i);
}));

test('copula fits the rows of the analysis just run and refuses after an invalid edit', () => withPage(async page => {
  await page.locator('#f-example').selectOption('sparse');
  await page.locator('#f-data').fill(rows);
  await page.locator('#btn-run').click();
  await fitCopula(page);
  const result = await page.evaluate(() => window.__almDtaCopula);
  assert.equal(result.fit.k, 4);
  assert.deepEqual(result.data, { TP: [20, 15, 30, 12], FN: [3, 6, 2, 5], FP: [4, 5, 8, 6], TN: [70, 80, 60, 90] });
  await page.locator('#f-data').fill(rows + '\nBad,x,1,2,3');
  await fitCopula(page);             // the edit invalidated the copula result; the page asks for a rerun
  assert.equal(await page.evaluate(() => window.__almDtaCopula), null);
  assert.equal(await page.locator('#cop-r').isDisabled(), true);
  await page.locator('#btn-run').click();             // the main analysis names the bad line and the copula stays unfitted
  assert.match(await page.locator('#input-issues').innerText(), /line 5.*not a number/);
  await fitCopula(page);
  assert.equal(await page.evaluate(() => window.__almDtaCopula), null);
}));
