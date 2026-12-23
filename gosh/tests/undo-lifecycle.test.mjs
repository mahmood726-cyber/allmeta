// Real-page regressions with disk-backed requests; no server or external network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../hub/shared/tests/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const root = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const origin = 'http://127.0.0.1:8000';
const FIVE = '0.22,0.08,S01\n0.30,0.14,S02\n0.27,0.09,S03\n0.15,0.07,S04\n0.45,0.18,S05';
// Synthetic software fixture, not clinical evidence.
const K16 = Array.from({ length: 16 }, (_, i) => `${(i - 7) / 10},0.2,S${i + 1}`).join('\n');
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function open(t) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    let filename = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!filename.startsWith(root + path.sep)) return route.abort();
    if (url.pathname.endsWith('/')) filename = path.join(filename, 'index.html');
    if (process.env.GOSH_PAGE && url.pathname === '/gosh/') filename = path.resolve(process.env.GOSH_PAGE);
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
    try {
      await route.fulfill({ body: await readFile(filename), contentType: types[path.extname(filename)] || 'application/octet-stream' });
    } catch { await route.fulfill({ status: 404, body: 'Not found' }); }
  });
  const page = await context.newPage();
  await page.goto(origin + '/gosh/');
  await page.waitForFunction(() => window._almLastGosh()?.k === 9);
  return page;
}

async function state(page) {
  return page.evaluate(() => ({
    src: document.getElementById('src').value,
    model: document.getElementById('model').value,
    draws: document.getElementById('n-sample').value,
    mode: document.getElementById('enum-mode').value,
    result: window._almLastGosh(),
    cards: ['m-n', 'm-est', 'm-i2'].map(id => document.getElementById(id).textContent),
    plot: document.getElementById('plot').innerHTML,
  }));
}

const undo = page => page.locator('#alm-undo-mount [data-action="undo"]').click();
const run = page => page.locator('#btn-run').click();

test('Undo after CSV import restores the unrun textarea draft', async t => {
  const page = await open(t);
  await page.locator('#src').fill(FIVE);
  await page.locator('#alm-csv-mount input[type=file]').setInputFiles({
    name: 'three.csv', mimeType: 'text/csv',
    buffer: Buffer.from('study,yi,sei\nA,0.1,0.2\nB,0.2,0.3\nC,0.3,0.4\n'),
  });
  await page.waitForFunction(() => window._almLastGosh()?.k === 3);
  await undo(page);
  const restored = await state(page);
  assert.equal(restored.src, FIVE);
  assert.equal(restored.result.k, 5);
  assert.equal(restored.result.n_subsets, 2 ** 5 - 1);
});

test('Undo restores manually requested exact results with sampling selected', async t => {
  const page = await open(t);
  await page.locator('#src').fill(K16);
  await page.locator('#model').selectOption('FE');
  await run(page);
  await page.locator('#enum-mode').selectOption('sample');
  await page.locator('#n-sample').fill('200');
  await run(page);
  assert.equal((await state(page)).result.n_subsets, 200);
  await page.locator('#exact-run').click();
  await page.waitForFunction(() => window._almLastGosh()?.enumeration === 'exact-streamed');
  const previous = await state(page);
  assert.equal(previous.result.n_subsets, 2 ** 16 - 1);
  assert.equal(previous.mode, 'sample');
  await page.locator('#src').fill(FIVE);
  await run(page);
  await undo(page);
  // Allow asynchronous recomputation, but fail immediately if no exact run was requested.
  await page.waitForFunction(() => window._almLastGosh()?.enumeration === 'exact-streamed' ||
    document.getElementById('exact-progress').hidden);
  const restored = await state(page);
  assert.equal(restored.result.n_subsets, previous.result.n_subsets);
  // Worker timings describe this computation, not the saved analysis.
  delete previous.result.exact.timing;
  if (restored.result.exact) delete restored.result.exact.timing;
  assert.deepEqual(restored, previous);
});

test('published corpus replay preserves the analysis saved for Undo', { timeout: 180000 }, async t => {
  const page = await open(t);
  const original = await state(page);
  await page.locator('#alm-validate').getByRole('button', { name: /Replay published corpus/ }).click();
  await page.waitForFunction(() => document.querySelector('#alm-validate [role="status"]').textContent.includes('failed checks'), null, { timeout: 150000 });
  const status = await page.locator('#alm-validate [role="status"]').textContent();
  assert.match(status, /; 0 failed checks\./);
  assert.doesNotMatch(status, /FAIL:/);
  assert.deepEqual(await state(page), original);
  await page.locator('#src').fill(FIVE);
  await run(page);
  await undo(page);
  assert.deepEqual(await state(page), original);
});

test('summary capture of edited inputs leaves the previous analysis undoable', async t => {
  const page = await open(t);
  const original = await state(page);
  await page.locator('#src').fill(FIVE);
  await page.locator('#sum-refresh').click();
  await run(page);
  assert.equal(await page.locator('#alm-undo-mount [data-action="undo"]').isEnabled(), true);
  await undo(page);
  assert.deepEqual(await state(page), original);
});

test('Undo restores the previous draw count, dataset and sampled results', async t => {
  const page = await open(t);
  await page.locator('#src').fill(K16);
  await run(page);
  await page.locator('#enum-mode').selectOption('sample');
  await page.locator('#n-sample').fill('200');
  await run(page);
  const previous = await state(page);
  assert.equal(previous.result.n_subsets, 200);
  await page.locator('#n-sample').fill('300');
  await run(page);
  assert.equal((await state(page)).result.n_subsets, 300);
  await undo(page);
  assert.deepEqual(await state(page), previous);
});

test('Undo records enumeration-mode changes with otherwise identical inputs', async t => {
  const page = await open(t);
  await page.locator('#src').fill(K16);
  await run(page);
  await page.locator('#enum-mode').selectOption('sample');
  await page.locator('#n-sample').fill('200');
  await run(page);
  const previous = await state(page);
  await page.locator('#enum-mode').selectOption('exact');
  await run(page);
  await page.waitForFunction(() => window._almLastGosh()?.enumeration === 'exact-streamed');
  await undo(page);
  assert.deepEqual(await state(page), previous);
});

test('Clear all invalidates optional sampling results and allows recovery', async t => {
  const page = await open(t);
  const original = await state(page);
  await page.locator('#alm-parity-p30 summary').click();
  await page.locator('#p30-run').click();
  const optional = await page.locator('#p30-status').textContent();
  assert.match(optional, /511 fits.*\nMean estimate:.*\nMean I2:/);
  await page.locator('#alm-undo-mount [data-action="clear"]').click();
  await page.locator('#alm-undo-mount button[value="confirm"]').click();
  await page.waitForFunction(() => document.getElementById('src').value === '');
  assert.equal((await state(page)).result, null);
  assert.equal(await page.locator('#plot circle').count(), 0);
  const cleared = await page.locator('#p30-status').textContent();
  assert.doesNotMatch(cleared, /\d|Mean estimate|Mean I2/);
  assert.match(cleared, /changed|clear|not run/i);
  await undo(page);
  assert.deepEqual(await state(page), original);
  await page.locator('#p30-run').click();
  assert.equal(await page.locator('#p30-status').textContent(), optional);
});
