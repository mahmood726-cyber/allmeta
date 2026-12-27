// After a refusal the earlier extraction stayed sendable, and a chosen PDF overrode text typed afterwards.
// Run from the repository root: node --test hub/shared/tests/unit/bt-rct-extractor-stale.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css' };
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function open() {
  const context = await browser.newContext();
  await context.route(/^https?:/, route => {
    const u = new URL(route.request().url()), file = ROOT + decodeURIComponent(u.pathname).replace(/^\//, '');
    if (u.hostname !== 'Ahmadmeta.test' || !existsSync(file)) return route.abort();
    return route.fulfill({ contentType: TYPES[file.split('.').pop()] || 'application/octet-stream', body: readFileSync(file) });
  });
  const page = await context.newPage();
  await page.goto('http://allmeta.test/rct-extractor/index.html');
  await page.check('#use-native');
  await page.click('#btn-run');
  await page.waitForFunction(() => window.LAST_EXTRACTIONS.length === 1);
  return page;
}
const held = page => page.evaluate(() => ({ n: window.LAST_EXTRACTIONS.length, send: document.getElementById('send-actions').offsetParent !== null }));

test('an empty box leaves nothing to send', async () => {
  const page = await open();
  await page.fill('#text', '');
  await page.click('#btn-run');
  assert.deepEqual(await held(page), { n: 0, send: false });
  await page.context().close();
});
test('a refused API address leaves nothing to send', async () => {
  const page = await open();
  await page.fill('#api-url', 'http://example.org');
  await page.click('#btn-run');
  assert.deepEqual(await held(page), { n: 0, send: false });
  await page.context().close();
});
test('text typed after choosing a PDF is what gets extracted', async () => {
  const page = await open();
  const printer = await browser.newPage();
  await printer.setContent('<p>Odds ratio 2.00; 95% CI 1.50 to 2.60.</p>');
  const pdf = await printer.pdf();
  await printer.close();
  await page.setInputFiles('#pdf', { name: 'other.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.fill('#text', 'Hazard ratio 0.50; 95% CI 0.40 to 0.62.');
  await page.click('#btn-run');
  await page.waitForFunction(() => !document.getElementById('btn-run').disabled);
  assert.equal(await page.evaluate(() => window.LAST_EXTRACTIONS[0].point_estimate), 0.5);
  assert.match(await page.inputValue('#text'), /^Hazard ratio 0\.50/);
  await page.context().close();
});
test('editing the preview of a long PDF does not reduce the run to the preview', async () => {
  const page = await open();
  const printer = await browser.newPage();
  await printer.setContent('<p>' + 'Background text about the trial. '.repeat(120) + '</p><p>Odds ratio 2.00; 95% CI 1.50 to 2.60.</p>');
  const pdf = await printer.pdf();
  await printer.close();
  await page.fill('#text', '');
  await page.setInputFiles('#pdf', { name: 'long.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.click('#btn-run');
  await page.waitForFunction(() => !document.getElementById('btn-run').disabled && window.LAST_EXTRACTIONS[0]?.point_estimate === 2);
  assert.match(await page.inputValue('#text'), /truncated in preview/);
  await page.locator('#text').press('End');
  await page.locator('#text').press('Space');
  await page.click('#btn-run');
  await page.waitForFunction(() => !document.getElementById('btn-run').disabled);
  assert.equal(await page.evaluate(() => window.LAST_EXTRACTIONS[0]?.point_estimate), 2);
  await page.context().close();
});
