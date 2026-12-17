import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';
// Synthetic input from the regression report; no research claims depend on it.
const input = 'A, 3, 500, 8, 500\nB, 1, 200, 5, 200\nC, 2, 100, 3, 100';
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function openContext(t) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  // Serve this checkout from disk and abort every external request.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const path = decodeURIComponent(url.pathname).replace(/^\//, '');
    try {
      const body = await readFile(new URL(path, root));
      const ext = path.split('.').pop();
      const contentType = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' }[ext];
      await route.fulfill({ body, contentType: contentType || 'application/octet-stream' });
    } catch { await route.fulfill({ status: 404, body: '' }); }
  });
  return context;
}

// The confirm dialog runs Clear from its 'close' event, which the browser queues after the click returns, and a
// hash change reaches page.url() (and what reload() reloads) a moment after the script sets it. A person cannot act
// inside either gap, but a test can, so wait for the page to settle before reading or reloading.
async function waitForSrc(page, value) {
  await page.waitForFunction(v => document.getElementById('src').value === v, value);
}
async function waitForUrlChange(page, from) {
  await page.waitForURL(url => url.href !== from);
}

for (const destination of ['reload', 'fresh browser context']) {
  for (const measure of ['OR', 'RR', 'RD']) {
    test(`Undo to empty ${measure} stays empty after ${destination}`, async t => {
      const context = await openContext(t);
      const page = await context.newPage();
      await page.goto(`${origin}/mh-peto/index.html`);
      await page.locator('#measure').selectOption(measure);
      await page.getByRole('button', { name: 'Clear all', exact: true }).click();
      await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
      await waitForSrc(page, '');
      assert.equal(await page.locator('#src').inputValue(), '');

      await page.locator('#src').fill(input);
      await page.locator('#btn-run').click();
      assert.equal(await page.locator('#per-body tr').count(), 3);
      assert.equal(await page.locator('#pooled-body tr').count(), measure === 'OR' ? 2 : 1);
      const populatedUrl = page.url();

      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      assert.equal(await page.locator('#src').inputValue(), '');
      assert.equal(await page.locator('#pooled-body tr').count(), 0);
      await waitForUrlChange(page, populatedUrl);
      const emptyUrl = page.url();

      let reopened = page;
      if (destination === 'reload') {
        await page.reload();
      } else {
        reopened = await (await openContext(t)).newPage();
        await reopened.goto(emptyUrl);
      }
      assert.equal(await reopened.locator('#src').inputValue(), '', 'undone studies must not return');
      assert.equal(await reopened.locator('#measure').inputValue(), measure);
      assert.equal(await reopened.locator('#per-body tr').count(), 0);
      assert.equal(await reopened.locator('#pooled-body tr').count(), 0);
      assert.notEqual(emptyUrl, populatedUrl, 'Undo must replace the populated share state');
    });
  }

  test(`Clear all stays empty after ${destination}`, async t => {
    const context = await openContext(t);
    const page = await context.newPage();
    await page.goto(`${origin}/mh-peto/index.html`);
    await page.locator('#src').fill(input);
    await page.locator('#btn-run').click();
    assert.equal(await page.locator('#per-body tr').count(), 3);
    assert.equal(await page.locator('#pooled-body tr').count(), 2);
    const populatedUrl = page.url();

    await page.getByRole('button', { name: 'Clear all', exact: true }).click();
    await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
    await waitForSrc(page, '');
    assert.equal(await page.locator('#src').inputValue(), '');
    assert.equal(await page.locator('#pooled-body tr').count(), 0);
    await waitForUrlChange(page, populatedUrl);
    const clearedUrl = page.url();

    let reopened = page;
    if (destination === 'reload') {
      await page.reload();
    } else {
      reopened = await (await openContext(t)).newPage();
      await reopened.goto(clearedUrl);
    }
    assert.equal(await reopened.locator('#src').inputValue(), '', 'cleared studies must not return');
    assert.equal(await reopened.locator('#per-body tr').count(), 0);
    assert.equal(await reopened.locator('#pooled-body tr').count(), 0);
    assert.notEqual(clearedUrl, populatedUrl, 'Clear all must replace the populated share state');

    if (destination === 'fresh browser context') {
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      assert.equal(await page.locator('#src').inputValue(), input);
      assert.equal(await page.locator('#pooled-body tr').count(), 2);
      assert.equal(page.url(), populatedUrl, 'Undo restores the original share state');
    }
  });
}
