// A phrase the user had quoted came out as ""phrase"", which PubMed does not read as a phrase.
// Run from the repository root: node --test hub/shared/tests/unit/bt-pico-quoted-terms.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const PAGE = new URL('../../../../pico/index.html', import.meta.url).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test('quoted phrases keep one pair of quotes', async () => {
  const page = await browser.newPage();
  await page.goto(PAGE);
  await page.fill('#P', '"heart failure", HFrEF');
  await page.fill('#I', '\u201CSGLT2 inhibitor\u201D or \u201Cdapagliflozin\u201D');
  await page.fill('#C', 'standard care');
  await page.check('#optional-co');
  assert.equal(await page.locator('#bool').innerText(),
    '("heart failure" OR HFrEF)\nAND\n("SGLT2 inhibitor" OR "dapagliflozin")\nAND\n("standard care")');
  await page.close();
});

test('a quoted phrase that holds parentheses keeps one pair of quotes', async () => {
  const page = await browser.newPage();
  await page.goto(PAGE);
  await page.fill('#P', '"non-small cell lung cancer (NSCLC)"');
  await page.fill('#I', 'immune checkpoint inhibitor');
  assert.equal(await page.locator('#bool').innerText(),
    '("non-small cell lung cancer (NSCLC)")\nAND\n("immune checkpoint inhibitor")');
  await page.close();
});
