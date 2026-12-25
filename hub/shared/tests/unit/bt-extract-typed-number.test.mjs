// A typed effect with a decimal comma was read as 100 times larger ("0,74" -> 74) and sent to the bus;
// a cleared or unreadable field silently sent the automatic value instead.
// Run from the repository root: node --test hub/shared/tests/unit/bt-extract-typed-number.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const PAGE = new URL('../../../../extract/index.html', import.meta.url).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function typed(values) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(PAGE);
  await page.click('#btn-example');
  await page.click('tr.row-click[data-id="ex1"] .etitle');
  for (const [k, v] of Object.entries(values)) await page.fill(`input[data-m="${k}"][data-id="ex1"]`, v);
  const bus = await page.evaluate(() => window.__almExtract.busStudies()
    .filter(s => s.label.startsWith('Dapagliflozin')).map(s => Math.round(Math.exp(s.est) * 1000) / 1000));
  const cell = await page.locator('tr.row-click[data-id="ex1"] td').nth(4).innerText();
  await context.close();
  return { bus, cell };
}

test('decimal commas are not read as 74 (65 to 85)', async () => {
  const r = await typed({ point: '0,74', lo: '0,65', hi: '0,85' });
  assert.deepEqual(r.bus, []);
  assert.match(r.cell, /not sent/);
});
test('a cleared field does not send the automatic value', async () => {
  assert.deepEqual((await typed({ point: '' })).bus, []);
});
test('a typed correction is sent and shown in the table', async () => {
  const r = await typed({ point: '0.7', lo: '0.6', hi: '0.8' });
  assert.deepEqual(r.bus, [0.7]);
  assert.match(r.cell, /HR 0\.7 /);
});
