// agy bug hunt F14: the header "Load" project control was a <label> around a display:none file input, so keyboard users could not reach it.
import { test, expect } from '@playwright/test';
const PAGE = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
test('Load project control is reachable and activatable by keyboard', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  await page.goto(PAGE);
  await page.focus('#saveBtn');
  await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => ({ tag: document.activeElement.tagName, text: document.activeElement.textContent.trim() }));
  expect(focused).toEqual({ tag: 'BUTTON', text: 'Load' });
  // The chooser listener switches file-chooser interception on asynchronously. Pressing Enter in the same tick lost the event
  // about half the time (measured 5 of 12 runs missed it, with the page in the identical state), so the key waits a moment.
  const chooserPromise = page.waitForEvent('filechooser');
  await page.waitForTimeout(250);
  await page.keyboard.press('Enter');
  expect(await chooserPromise).toBeTruthy();
});
