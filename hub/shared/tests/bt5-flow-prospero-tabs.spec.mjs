/** prospero-templater: the form open in two tabs loses nothing, and a failed autosave is reported. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL_ = BASE + '/prospero-templater/';

// The form sits in <details> groups that may be closed.
const type = (page, id, text) => page.evaluate(([i, t]) => {
  const el = document.getElementById(i); el.value = t; el.dispatchEvent(new Event('input', { bubbles: true }));
}, [id, text]);

test('typing in a second tab does not wipe what the first tab saved', async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await a.goto(URL_); await b.goto(URL_);
  await type(a, 'f1', 'Exercise for back pain');
  await b.waitForTimeout(300);
  await type(b, 'f36', 'exercise; pain');
  await a.reload();
  const s = await a.evaluate(() => window.__almProspero().state);
  expect([s.f1, s.f36]).toEqual(['Exercise for back pain', 'exercise; pain']);
});

test('text that could not be saved is not replaced by what another tab saves', async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await a.goto(URL_); await b.goto(URL_);
  await a.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await type(a, 'f1', 'Only copy');
  await type(b, 'f36', 'pain');
  await a.waitForTimeout(300);
  expect(await a.evaluate(() => window.__almProspero().state.f1)).toBe('Only copy');
  await expect(a.locator('#save-note')).toContainText('Not saved');
});

test('clearing the form in one tab clears it in the other', async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await a.goto(URL_); await type(a, 'f1', 'Old');
  await b.goto(URL_);
  a.on('dialog', d => d.accept());
  await a.click('#btn-clear');
  await expect.poll(() => b.evaluate(() => window.__almProspero().state.f1)).toBe('');
});

test('a failed autosave is reported', async ({ page }) => {
  await page.goto(URL_);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await type(page, 'f1', 'Exercise');
  await expect(page.locator('#save-note')).toContainText('Not saved');
});
