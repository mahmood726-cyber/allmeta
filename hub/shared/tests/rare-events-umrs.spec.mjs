import { test, expect } from '@playwright/test';
// rare-events-glmm "UM.RS: random study effects, fitted in the browser" panel: what a user sees equals the module
// checked against metafor 4.8-0 / lme4 2.0-1 in unit/b1-rare-events-umrs.test.mjs, and the main fit is untouched.
// Chromium: "... delivered via a <meta> element"; WebKit: "... delivered via an HTML meta element" (as app-smoke.spec.mjs).
const BENIGN = /Content Security Policy directive 'frame-ancestors' is ignored when delivered via (a <meta>|an HTML meta) element/;

test('keyboard user fits UM.RS on the page data; values match the module; edits clear the result', async ({ page }) => {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  await page.goto('/rare-events-glmm/index.html');
  const mainBefore = await page.locator('#summary').innerHTML();
  await page.locator('#umrs-panel summary').click();
  await expect(page.locator('#umrs-src')).toHaveValue(await page.locator('#src').inputValue());
  await page.locator('#umrs-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#umrs-out table')).toBeVisible();
  const shown = await page.locator('#umrs-out table td').first().textContent();
  const expected = await page.evaluate(() => AlmRareUMRS.fit(AlmRareUMRS.parseStudies(document.getElementById('src').value)).beta.toFixed(4));
  expect(shown).toBe(expected);
  expect(shown).toBe('-1.2364');            // metafor 4.8-0 rma.glmm(model = "UM.RS") on the page's default rows: -1.2363775
  await expect(page.locator('#umrs-rcode')).toContainText('model = "UM.RS"');
  expect(await page.locator('#summary').innerHTML()).toBe(mainBefore);
  await page.locator('#umrs-src').fill('A, 1, 50, 3, 50\nB, 2, 60, 5, 61');
  await expect(page.locator('#umrs-out table')).toHaveCount(0);
  expect(await page.evaluate(() => window.__almLastRareUMRS())).toBeNull();
  expect(errors).toEqual([]);
});
