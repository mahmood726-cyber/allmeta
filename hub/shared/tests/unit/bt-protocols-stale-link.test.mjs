// "Load demo" replaced the protocol but left the earlier protocol's share link on screen.
// Run from the repository root: node --test hub/shared/tests/unit/bt-protocols-stale-link.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const PAGE = new URL('../../../../protocols/index.html', import.meta.url).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test('a share link is hidden once the demo replaces the protocol', async () => {
  const page = await browser.newPage();
  await page.goto(PAGE);
  await page.fill('#pf-admin-title', 'My protocol');
  await page.waitForTimeout(300);
  await page.click('#btn-share');
  await page.waitForSelector('#share.visible');
  await page.click('#btn-load-demo');
  assert.equal(await page.locator('#share').isVisible(), false);
  await page.close();
});
