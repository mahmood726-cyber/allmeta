import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { chromium, expect } = createRequire(import.meta.url)('@playwright/test');
const root = new URL('../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';

async function newContext(browser) {
  const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block' });
  // Offline: fulfill local assets from this checkout, abort every external request.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = new URL('.' + url.pathname, root);
    if (!file.href.startsWith(root.href)) return route.abort();
    try { await route.fulfill({ path: fileURLToPath(file) }); }
    catch { await route.fulfill({ status: 404, body: 'Not found' }); }
  });
  return context;
}

async function results(page) {
  const pending = page.waitForEvent('download');
  await page.locator('#alm-export-mount button[data-action=json]').click();
  return JSON.parse(readFileSync(await (await pending).path(), 'utf8'));
}

test('oversized input survives Back/Forward with identical data, options, display and export', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await newContext(browser);
    const page = await context.newPage();
    // Spare time for a busy shared runner; no assertion depends on it.
    page.setDefaultTimeout(120000);
    await page.goto(origin + '/dta-sroc/index.html');
    await page.locator('#f-example').selectOption('AuditC');
    await page.locator('#btn-example').click();
    const audit = await page.locator('#f-data').inputValue();
    // Synthetic UI fixture from dta-sroc-e2e.spec.mjs, not clinical evidence.
    const oversized = Array.from({ length: 150 }, (_, i) =>
      `Study ${i + 1}, ${60 + i % 30}, ${10 + i % 7}, ${15 + i % 11}, ${140 + i % 50}`).join('\n');
    // One input event, as a paste gives. fill() types line by line: 299 events and 299 full analyses here.
    await page.locator('#f-data').evaluate((el, text) => {
      el.value = text; el.dispatchEvent(new Event('input', { bubbles: true }));
    }, oversized);
    await page.locator('#f-title').fill('Oversized history fixture');
    await page.locator('#f-method').selectOption('ml');
    await expect(page.locator('#link-status')).toContainText('too long for a share link');
    assert.equal(new URL(page.url()).hash, '');
    const before = await results(page);
    assert.equal(before.k, 150);
    const cards = await page.locator('#stats-wrap').innerText();
    const historyLength = await page.evaluate(() => history.length);
    for (let i = 0; i < 2; i++) {
      await page.goBack();
      await expect(page.locator('#f-data')).toHaveValue(audit);
      assert.equal((await results(page)).k, 14);
      await page.goForward();
      await expect(page.locator('#f-data')).toHaveValue(oversized);
      await expect(page.locator('#f-title')).toHaveValue('Oversized history fixture');
      await expect(page.locator('#f-method')).toHaveValue('ml');
      assert.equal(new URL(page.url()).hash, '');
      const after = await results(page);
      assert.deepEqual({ k: after.k, rows: after.rows, bivariate: after.bivariate },
        { k: before.k, rows: before.rows, bivariate: before.bivariate });
      assert.equal(await page.locator('#stats-wrap').innerText(), cards);
      assert.equal(await page.evaluate(() => history.length), historyLength);
    }
    await page.reload();
    await expect(page.locator('#f-data')).toHaveValue(oversized);
    assert.equal((await results(page)).k, 150);
  } finally { await browser.close(); }
});

test('a share link restores on the first page load in a clean browser context', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const source = await newContext(browser);
    const page = await source.newPage();
    await page.goto(origin + '/dta-sroc/index.html');
    await page.locator('#f-example').selectOption('IAQ');
    await page.locator('#btn-example').click();
    await page.locator('#f-method').selectOption('ml');
    await page.locator('#f-title').fill('IAQ — clean profile');
    const input = await page.locator('#f-data').inputValue();
    const before = await results(page);
    const fresh = await newContext(browser);
    await fresh.addInitScript(() => { window.initialSavedInput = localStorage.getItem('dta-sroc-v1'); });
    const other = await fresh.newPage();
    await other.goto(page.url());
    assert.equal(await other.evaluate(() => window.initialSavedInput), null);
    await expect(other.locator('#f-data')).toHaveValue(input);
    await expect(other.locator('#f-title')).toHaveValue('IAQ — clean profile');
    await expect(other.locator('#f-method')).toHaveValue('ml');
    const after = await results(other);
    assert.deepEqual({ k: after.k, rows: after.rows, bivariate: after.bivariate },
      { k: before.k, rows: before.rows, bivariate: before.bivariate });
  } finally { await browser.close(); }
});
