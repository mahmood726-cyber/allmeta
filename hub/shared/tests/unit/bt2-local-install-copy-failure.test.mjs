// local-install: the Copy buttons showed "Copied!" even when the browser refused the clipboard
// write (the promise was never awaited), so the user pasted something else. A refusal, or a
// browser with no clipboard API, now shows "Copy failed".
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('@playwright/test')); } catch { ({ chromium } = require('playwright')); }
const PAGE = 'file://' + fileURLToPath(new URL('../../../../local-install/index.html', import.meta.url));

async function labelAfterClick(setup) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on('pageerror', () => {});
    await page.goto(PAGE);
    await page.evaluate(setup);
    await page.locator('button.copy').first().click();
    await page.waitForTimeout(250);
    return await page.locator('button.copy').first().textContent();
  } finally { await browser.close(); }
}

test('local-install: a refused clipboard write does not say Copied', async () => {
  const label = await labelAfterClick(`navigator.clipboard.writeText = () => Promise.reject(new DOMException('denied', 'NotAllowedError'))`);
  assert.match(label, /Copy failed/);
});
test('local-install: no clipboard API says Copy failed', async () => {
  const label = await labelAfterClick(`Object.defineProperty(navigator, 'clipboard', { value: undefined })`);
  assert.match(label, /Copy failed/);
});
test('local-install: a successful write says Copied!', async () => {
  const label = await labelAfterClick(`navigator.clipboard.writeText = () => Promise.resolve()`);
  assert.equal(label, 'Copied!');
});
