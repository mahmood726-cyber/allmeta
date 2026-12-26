/**
 * Project workspace, "Load project": a file is loaded whole or not at all, and data of another review that stays in
 * the browser is named.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const load = (page, entries) => page.setInputFiles('.alm-proj-load input', { name: 'p.json', mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ _schema: 'allmeta-project-v1', entries })) });
const status = (page) => page.locator('.alm-proj-status');
test.beforeEach(({ page }) => page.goto(ALM_BASE_URL + '/project/'));

test('storage full: nothing is half loaded, the earlier data is back, and the page says so', async ({ page }) => {
  const before = await page.evaluate(() => {
    localStorage.setItem('ma-studies-v1', 'mine'); localStorage.setItem('big', 'x'.repeat(4.9e6));
    return Object.keys(localStorage).sort();
  });
  await load(page, { 'ma-studies-v1': 'theirs', 'pico-v1': 'p', 'review-project-v1': 'y'.repeat(4e5), 'rob-assess-v1': 'r' });
  await expect(status(page)).toContainText('not loaded');
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(before);
  expect(await page.evaluate(() => localStorage.getItem('ma-studies-v1'))).toBe('mine');
});

test('storage blocked: reported as not loaded, not as "Loaded 0 items"', async ({ page }) => {
  await page.evaluate(() => { localStorage.setItem('ma-studies-v1', 'mine'); Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await load(page, { 'ma-studies-v1': 'theirs' });
  await expect(status(page)).toContainText('not loaded');
  expect(await page.evaluate(() => localStorage.getItem('ma-studies-v1'))).toBe('mine');
});

test('a damaged file is refused before anything is written', async ({ page }) => {
  for (const entries of [null, ['a', 'b'], { 'pico-v1': 'ok', 'ma-studies-v1': { studies: [] } }]) {
    await load(page, entries);
    await expect(status(page)).toContainText('Error');
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    await page.reload();
  }
});

test('entries of an earlier review that stay are named and can be removed', async ({ page }) => {
  await page.evaluate(() => { localStorage.setItem('rob-assess-v1', 'review A'); localStorage.setItem('ma-studies-v1', 'review A'); localStorage.setItem('truthcert-hmac-key', 'k'); });
  await load(page, { 'ma-studies-v1': 'review B' });
  await expect(page.locator('.alm-proj-kept')).toContainText('1 item that was already in this browser is not in this file and was kept: rob-assess-v1.');
  page.on('dialog', (d) => d.accept());
  await page.click('.alm-proj-drop');
  await expect(page.locator('.alm-proj-kept')).toBeHidden();
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'ma-studies-v1': 'review B', 'truthcert-hmac-key': 'k' });
  await expect(page.locator('#contents-body')).not.toContainText('rob-assess-v1');
});

test('nothing is said when the file covers everything', async ({ page }) => {
  await load(page, { 'ma-studies-v1': 'x' });
  await expect(status(page)).toContainText('Loaded 1 items');
  await expect(page.locator('.alm-proj-kept')).toBeHidden();
});

test('a full replace keeps the signing key and API keys of this browser', async ({ page }) => {
  const left = await page.evaluate(() => {
    localStorage.setItem('truthcert-hmac-key', 'K'); localStorage.setItem('screen-ai-key', 'A'); localStorage.setItem('old', 'x');
    AlmProject.restore({ _schema: 'allmeta-project-v1', entries: { 'pico-v1': 'p' } }, { clear: true });
    return { ...localStorage };
  });
  expect(left).toMatchObject({ 'truthcert-hmac-key': 'K', 'screen-ai-key': 'A', 'pico-v1': 'p' });
  expect(left.old).toBeUndefined();
});
