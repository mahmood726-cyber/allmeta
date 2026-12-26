/** thematic-synthesis: coded quotes are still there after a reload. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL_ = BASE + '/thematic-synthesis/';

async function add(page, study, quote, code, theme) {
  await page.fill('#q-text', quote);
  await page.fill('#q-study', study);
  await page.fill('#q-code', code);
  await page.fill('#q-theme', theme);
  await page.click('#btn-add');
}
const rows = page => page.$$eval('#tbl tr', trs => trs.map(tr => [...tr.cells].slice(0, 3).map(c => c.textContent)));

test('entries survive a reload, and clearing them does too', async ({ page }) => {
  await page.goto(URL_);
  await add(page, 'Ahmed 2020', 'I was afraid <b>', 'fear', 'Social');
  await add(page, 'Patel 2021', 'Too far', 'distance', 'Access');
  await page.reload();
  expect(await rows(page)).toEqual([['Ahmed 2020', 'fear', 'Social'], ['Patel 2021', 'distance', 'Access']]);
  await expect(page.locator('#tree')).toContainText('Access');
  await page.click('#btn-clear');
  await page.reload();
  expect(await rows(page)).toEqual([]);
});

test('two tabs do not wipe each other', async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await a.goto(URL_); await b.goto(URL_);
  await add(a, 'A 2020', 'qa', 'ca', 'T');
  await expect(b.locator('#tbl tr')).toHaveCount(1);
  await add(b, 'B 2021', 'qb', 'cb', 'T');
  await a.reload();
  expect((await rows(a)).map(r => r[0])).toEqual(['A 2020', 'B 2021']);
});

test('a damaged save does not stop the page, and a failed save says so', async ({ page }) => {
  await page.goto(URL_);
  await page.evaluate(() => localStorage.setItem('thematic-synthesis-v1', '[null, 3, {"quote":"q","code":"c","theme":"t"}]'));
  await page.reload();
  expect(await rows(page)).toEqual([['—', 'c', 't']]);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await add(page, 'A', 'q2', 'c2', 't');
  expect((await rows(page)).length).toBe(2);
  await expect(page.locator('#save-note')).toContainText('Not saved');
});

test('the example does not replace saved entries without asking', async ({ page }) => {
  const asked = [];
  let accept = false;
  page.on('dialog', d => { asked.push(d.message()); return accept ? d.accept() : d.dismiss(); });
  await page.goto(URL_);
  await page.click('#btn-demo');           // nothing to lose: no question
  await page.click('#btn-clear');
  expect(asked).toEqual([]);
  await add(page, 'Mine 2020', 'q', 'c', 't');
  await page.click('#btn-demo');
  expect(asked.length).toBe(1);
  await page.reload();
  expect(await rows(page)).toEqual([['Mine 2020', 'c', 't']]);
  accept = true;
  await page.click('#btn-demo');
  expect((await rows(page)).length).toBeGreaterThan(1);
});
