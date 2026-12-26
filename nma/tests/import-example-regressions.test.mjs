import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(new URL('../../hub/shared/tests/package.json', import.meta.url))('playwright');
const root = new URL('../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function open(t) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  // Serve this checkout from disk; no requests (including external ones) reach the network.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = new URL('.' + url.pathname, root);
    if (!file.href.startsWith(root.href)) return route.abort();
    try {
      const body = readFileSync(fileURLToPath(file));
      const ext = url.pathname.split('.').pop();
      const contentType = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' }[ext] || 'application/octet-stream';
      await route.fulfill({ body, contentType });
    } catch { await route.fulfill({ status: 404, body: 'Not found' }); }
  });
  const page = await context.newPage();
  await page.goto(origin + '/nma/index.html');
  await page.locator('#stats-wrap .stat').first().waitFor();
  return page;
}
async function example(page, key) {
  await page.locator('#f-example').selectOption(key);
  await page.locator('#btn-example').click();
}
async function importState(page, state) {
  await page.evaluate(() => {
    window.importFinished = false;
    const read = FileReader.prototype.readAsText;
    FileReader.prototype.readAsText = function (...args) {
      FileReader.prototype.readAsText = read;
      this.addEventListener('loadend', () => { window.importFinished = true; }, { once: true });
      return read.apply(this, args);
    };
  });
  await page.locator('#file-import').setInputFiles({ name: 'state.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(state)) });
  await page.waitForFunction(() => window.importFinished);
}
const snapshot = page => page.evaluate(() => ({
  fields: Object.fromEntries([...document.querySelectorAll('[id^="f-"]:not(#f-example)')].map(el => [el.id, el.value])),
  results: ['stats-wrap', 'het-host', 'ref-host', 'sucra-host', 'league-host', 'svg-host'].map(id => document.getElementById(id).innerHTML),
  saved: localStorage.getItem('nma-v1'),
}));

test('unrelated JSON preserves REML settings, results and saved state', async t => {
  const page = await open(t);
  await example(page, 'smokingcessation');
  await page.locator('#f-tau').selectOption('REML');
  const before = await snapshot(page);
  await importState(page, { unrelated: 123 });
  assert.match(await page.locator('#warn-banner').innerText(), /nothing was changed/);
  assert.deepEqual(await snapshot(page), before);
});

test('invalid imported reference preserves C and names ref in the notice', async t => {
  const page = await open(t);
  await example(page, 'smokingcessation');
  await page.locator('#f-ref').selectOption('C');
  const before = await snapshot(page);
  await importState(page, { ref: 'NOT-A-TREATMENT', tau: 'DL' });
  assert.equal(await page.locator('#f-ref').inputValue(), 'C');
  assert.match(await page.locator('#warn-banner').innerText(), /Imported file.*ref.*not an option/);
  assert.deepEqual(await snapshot(page), before);
});

test('generic example resets benefit direction after smoking cessation', async t => {
  const page = await open(t);
  await example(page, 'smokingcessation');
  assert.equal(await page.locator('#f-dir').inputValue(), 'undesirable');
  await example(page, 'generic');
  assert.equal(await page.locator('#f-dir').inputValue(), 'desirable');
  assert.equal(await page.locator('#sucra-host .sucra-row').nth(1).evaluate(el => el.children[0].textContent.trim()), 'DrugD');
});

test('wide short labels are measured before drawing white text inside nodes', async t => {
  const page = await open(t);
  await page.locator('#f-data').fill('S1, WWWW, MMMM, 0.5, 0.1\nS2, WWWW, MMMM, 0.3, 0.1');
  const labels = await page.locator('#svg-host svg text').evaluateAll(els => els.filter(el => ['WWWW', 'MMMM'].includes(el.textContent)).map(el => ({
    name: el.textContent, width: el.getComputedTextLength(), fill: el.getAttribute('fill'),
  })));
  assert.equal(labels.length, 2);
  assert.ok(labels.every(el => el.width > 56), JSON.stringify(labels));
  assert.ok(labels.every(el => el.fill !== '#fff'), 'labels wider than the nodes must use outside dark text: ' + JSON.stringify(labels));
});

test('reference is validated against imported data, not the previous dropdown', async t => {
  const page = await open(t);
  await example(page, 'smokingcessation');
  await importState(page, { data: 'S1, X, Y, 0.5, 0.1\nS2, X, Y, 0.3, 0.1', ref: 'Y', tau: 'DL' });
  assert.equal(await page.locator('#f-ref').inputValue(), 'Y');
  assert.doesNotMatch(await page.locator('#warn-banner').innerText(), /Imported file/);
  await page.reload();
  assert.equal(await page.locator('#f-ref').inputValue(), 'Y');
});

test('legacy recognised state without tau still restores DL', async t => {
  const page = await open(t);
  await example(page, 'smokingcessation');
  await page.locator('#f-tau').selectOption('REML');
  await importState(page, { data: await page.locator('#f-data').inputValue(), ref: 'C' });
  assert.equal(await page.locator('#f-tau').inputValue(), 'DL');
  assert.equal(await page.locator('#f-ref').inputValue(), 'C');
});
