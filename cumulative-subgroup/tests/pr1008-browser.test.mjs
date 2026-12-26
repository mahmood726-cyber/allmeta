import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../hub/shared/tests/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const root = fileURLToPath(new URL('../../', import.meta.url));
let browser;
before(async () => { browser = await chromium.launch({ headless: true, args: ['--disable-logging'] }); });
after(async () => { await browser?.close(); });

async function open(t) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  // Serve this checkout directly through routing: no outbound requests or server dependency.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:8000') return route.abort();
    let name = decodeURIComponent(url.pathname);
    if (name.endsWith('/')) name += 'index.html';
    const file = path.resolve(root, '.' + name);
    if (!file.startsWith(root)) return route.abort();
    try {
      const body = await readFile(file);
      const contentType = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream';
      await route.fulfill({ body, contentType });
    } catch { await route.fulfill({ status: 404, body: 'Not found' }); }
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:8000/cumulative-subgroup/');
  await page.locator('#svg-host svg').waitFor();
  return page;
}

test('browser: whitespace before a decimal-comma separator warns in results', async t => {
  const page = await open(t);
  await page.locator('#f-data').fill('A, -0,22 , 0.14\nB, -0,30 , 0.12\nC, -0,18 , 0.10');
  await page.waitForFunction(() => window._almLastCumSub()?.k === 3);
  assert.match(await page.locator('#warn-banner').innerText(), /Line 1:.*decimal comma/);
  const result = await page.evaluate(() => window._almLastCumSub());
  assert.equal(result.input_warnings.filter(w => /decimal comma/.test(w)).length, 3);
});

test('browser: three ML maxima use truthful panel and R wording', async t => {
  const page = await open(t);
  await page.locator('#f-data').fill('A,0.92,0.085\nB,0.97,0.108\nC,9.48,1.139\nD,3.64,0.858\nE,1.10,0.036');
  await page.locator('#cme-panel > summary').click();
  await page.locator('#cme-method').selectOption('ML');
  await page.locator('#cme-order').selectOption('row');
  await page.locator('#cme-run').click();
  assert.match(await page.locator('#cme-message').innerText(), /likelihood has (?:3|three|multiple) maxima/);
  assert.doesNotMatch(await page.locator('#cme-message').innerText(), /likelihood has two maxima/);
  assert.match(await page.locator('#cme-r').textContent(), /likelihood has (?:3|three|multiple) maxima/);
});

test('browser: non-breaking decimal commas show the warning and export it', async t => {
  const page = await open(t);
  await page.locator('#f-data').fill('A,\u00a0-0,22,\u00a00,14\nB,\u00a0-0,30,\u00a00,12\nC,\u00a0-0,18,\u00a00,10');
  await page.waitForFunction(() => window._almLastCumSub()?.k === 3);
  assert.match(await page.locator('#warn-banner').innerText(), /Line 1:.*decimal comma/);
  const results = await page.evaluate(() => window._almLastCumSub());
  assert.equal(results.input_warnings.filter(w => /decimal comma/.test(w)).length, 3);
});

test('browser: foreign state import preserves subgroup data, view, title and results', async t => {
  const page = await open(t);
  const data = 'A,0.1,0.2,G1\nB,0.3,0.1,G2';
  await page.locator('#f-data').fill(data);
  await page.locator('#f-view').selectOption('subgroup');
  await page.locator('#f-title').fill('Existing');
  const before = await page.locator('#stats-wrap').innerText();
  await page.locator('#file-import').setInputFiles({ name: 'foreign.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ _schema: 'other-app-v1', data: 'C, 4, 0.1\nD, 5, 0.2', view: 'forest', title: 'Foreign' })) });
  // FileReader is asynchronous; wait for either the refusal or the old incorrect mutation.
  await page.waitForFunction(() => document.body.innerText.includes('nothing was imported') || document.getElementById('f-title').value === 'Foreign');
  assert.equal(await page.locator('#f-data').inputValue(), data);
  assert.equal(await page.locator('#f-view').inputValue(), 'subgroup');
  assert.equal(await page.locator('#f-title').inputValue(), 'Existing');
  assert.equal(await page.locator('#stats-wrap').innerText(), before);
  assert.match(await page.locator('body').innerText(), /not a saved state.*nothing was imported/);
});

test('browser: two-study ML panel warns and CSV contains two maxima', async t => {
  const page = await open(t);
  await page.locator('#f-data').fill('A,0,0.1\nB,3,1');
  await page.locator('#cme-panel > summary').click();
  await page.locator('#cme-method').selectOption('ML');
  await page.locator('#cme-run').click();
  assert.match(await page.locator('#cme-message').innerText(), /Step 2: the ML likelihood has two maxima/);
  // Inspect the actual download Blob even where the browser download directory is unavailable.
  await page.evaluate(() => {
    const original = URL.createObjectURL;
    window.__csvBlobs = [];
    URL.createObjectURL = blob => { window.__csvBlobs.push(blob); return original(blob); };
  });
  await page.locator('#cme-csv').click();
  const csv = await page.evaluate(() => window.__csvBlobs.at(-1).text());
  const rows = csv.trim().split('\r\n').map(row => JSON.parse('[' + row + ']'));
  assert.equal(rows[2][rows[0].indexOf('lik_maxima')], '2');
  assert.match(await page.locator('#cme-r').textContent(), /for \(s in list\(c\(2, 1\.623288/);
});

test('browser: stationary ML boundary minimum produces no multiple-maxima warning', async t => {
  const page = await open(t);
  await page.locator('#f-data').fill('A,0,1\nB,6.75,2.8284271247461903');
  await page.locator('#cme-panel > summary').click();
  await page.locator('#cme-method').selectOption('ML');
  await page.locator('#cme-run').click();
  assert.doesNotMatch(await page.locator('#cme-message').innerText(), /two maxima/);
  await page.evaluate(() => {
    const original = URL.createObjectURL;
    window.__csvBlobs = [];
    URL.createObjectURL = blob => { window.__csvBlobs.push(blob); return original(blob); };
  });
  await page.locator('#cme-csv').click();
  const csv = await page.evaluate(() => window.__csvBlobs.at(-1).text());
  const rows = csv.trim().split('\r\n').map(row => JSON.parse('[' + row + ']'));
  assert.equal(rows[2][rows[0].indexOf('lik_maxima')], '1');
  assert.doesNotMatch(await page.locator('#cme-r').textContent(), /likelihood has two maxima|tau2.init/);
});
