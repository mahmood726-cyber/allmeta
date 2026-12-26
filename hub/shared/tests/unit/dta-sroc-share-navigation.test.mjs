import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('@playwright/test');
const root = new URL('../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';

test('DTA share links restore the same-tab display and download without reloading or render loops', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block' });
    // Serve only this checkout from disk; even optional external requests are blocked.
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const file = new URL('.' + url.pathname, root);
      if (!file.href.startsWith(root.href)) return route.abort();
      try { await route.fulfill({ path: fileURLToPath(file) }); }
      catch { await route.fulfill({ status: 404, body: 'Not found' }); }
    });
    const page = await context.newPage();
    await page.goto(origin + '/dta-sroc/index.html');
    const load = async key => {
      await page.locator('#f-example').selectOption(key);
      await page.locator('#btn-example').click();
    };
    const results = async () => {
      const pending = page.waitForEvent('download');
      await page.locator('#alm-export-mount button[data-action=json]').click();
      return JSON.parse(readFileSync(await (await pending).path(), 'utf8'));
    };
    await load('AuditC');
    const link = page.url();
    const input = await page.locator('#f-data').inputValue();
    const cards = await page.locator('#stats-wrap').innerText();
    const audit = await results();
    await load('IAQ');
    const iaq = await results();
    assert.notEqual(audit.k, iaq.k);
    assert.notDeepEqual(audit.bivariate, iaq.bivariate);
    await page.evaluate(() => { window.sameDocumentMarker = true; });

    // Identical path and query: this must fire hashchange, not reload the page.
    await page.goto(link);
    assert.equal(await page.evaluate(() => window.sameDocumentMarker), true);
    const restored = await results();
    assert.deepEqual({ k: restored.k, bivariate: restored.bivariate, rows: restored.rows },
      { k: audit.k, bivariate: audit.bivariate, rows: audit.rows });
    assert.equal(await page.locator('#f-data').inputValue(), input);
    assert.equal(await page.locator('#stats-wrap').innerText(), cards);
    await page.locator('#btn-run').click();
    assert.equal(page.url(), link, 'Run must preserve the incoming analysis');

    // Back/Forward must replay the incoming state, not a queued render-generated hash.
    await page.goBack();
    assert.equal((await results()).k, iaq.k);
    await page.goForward();
    assert.equal((await results()).k, audit.k);
    const historyLength = await page.evaluate(() => history.length);
    await page.locator('#f-title').fill('AuditC navigation check');
    await page.locator('#btn-run').click();
    assert.equal(await page.locator('#f-title').inputValue(), 'AuditC navigation check');
    assert.equal(await page.evaluate(() => history.length), historyLength + 1,
      'render-generated hashchange must not add another history entry');
  } finally {
    await browser.close();
  }
});
