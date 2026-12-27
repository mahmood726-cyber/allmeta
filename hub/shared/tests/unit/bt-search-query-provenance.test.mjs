// The export and the Screen hand-off must name the query that found the records, not whatever is in
// the box now; and a source that answers after Clear must not bring the records back.
// Run from the repository root: node --test hub/shared/tests/unit/bt-search-query-provenance.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const PAGE = new URL('../../../../search/index.html', import.meta.url).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function open(delayMs) {
  const context = await browser.newContext({ acceptDownloads: true });
  // Offline: every source is answered here.
  await context.route(/^https?:/, async route => {
    await new Promise(r => setTimeout(r, delayMs));
    const body = route.request().url().includes('europepmc') ? { resultList: { result: [{ title: 'Aspirin trial', doi: '10.1/x' }] } } : {};
    await route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) }).catch(() => {});
  });
  const page = await context.newPage();
  await page.goto(PAGE);
  for (const id of ['s-crossref', 's-openalex', 's-ctgov']) await page.uncheck('#' + id);
  await page.check('#s-epmc');
  await page.fill('#f-query', 'aspirin');
  await page.click('#btn-search');
  return page;
}

test('the export names the query that was searched', async () => {
  const page = await open(0);
  await page.waitForFunction(() => /fetched/.test(document.getElementById('msg').textContent));
  await page.fill('#f-query', 'statins in children');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-json')]);
  const env = JSON.parse(readFileSync(await download.path(), 'utf8'));
  assert.equal(env.records.length, 1);
  assert.equal(env.query, 'aspirin');
  await page.context().close();
});

test('Clear during a search keeps the list empty', async () => {
  const page = await open(400);
  await page.click('#btn-clear');
  await page.waitForTimeout(900);
  assert.equal(await page.locator('#results tbody tr').count(), 0);
  await page.context().close();
});

test('Clear after one source has answered and another has not leaves the list and message cleared', async () => {
  const context = await browser.newContext();
  await context.route(/^https?:/, async route => {
    const slow = !route.request().url().includes('europepmc');
    if (slow) await new Promise(r => setTimeout(r, 1500));
    const body = slow ? {} : { resultList: { result: [{ title: 'Aspirin trial', doi: '10.1/x' }] } };
    await route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) }).catch(() => {});
  });
  const page = await context.newPage();
  await page.goto(PAGE);
  for (const id of ['s-openalex', 's-ctgov']) await page.uncheck('#' + id);
  for (const id of ['s-epmc', 's-crossref']) await page.check('#' + id);
  await page.fill('#f-query', 'aspirin');
  await page.click('#btn-search');
  await page.waitForFunction(() => document.querySelectorAll('#results tbody tr').length === 1);
  await page.click('#btn-clear');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#results tbody tr').count(), 0);
  assert.equal(await page.locator('#msg').innerText(), 'Cleared.');
  await context.close();
});
