/**
 * The flow page against the PRISMA 2020 template / PRISMA2020 1.1.5: removed-before-screening beside
 * identification and split by reason, the optional "other methods" column, and the updated-review label.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/prisma-flow/';
const BASE = { db: 2000, reg: 19, removed: 17, screened: 2002, 'excluded-screen': 1619, sought: 383,
  'not-retrieved': 0, assessed: 383, 'excluded-eligible': 283, studies: 100, reports: 100 };

async function fill(page, o) {
  for (const [k, v] of Object.entries(o)) {
    const el = page.locator('#f-' + k);
    await el.evaluate((e) => { const d = e.closest('details'); if (d) d.open = true; });
    await el.fill(String(v));
  }
}
const texts = (page) => page.$$eval('#svg-host svg text', (t) => t.map((x) => x.textContent));
const boxWith = (page, label) => page.evaluate((l) => {
  const t = [...document.querySelectorAll('#svg-host svg text')].find((x) => x.textContent.startsWith(l));
  const b = t.getBBox();
  return { x: b.x + b.width / 2, y: b.y };
}, label);

test('records removed before screening sit beside identification', async ({ page }) => {
  await page.goto(APP_URL);
  await fill(page, BASE);
  const id = await boxWith(page, 'Records identified from:');
  const removed = await boxWith(page, 'Records removed before');
  expect(removed.x).toBeGreaterThan(600);
  expect(Math.abs(removed.y - id.y)).toBeLessThan(5);
  expect(await texts(page)).toContain('Records screened');
});

test('the removal split is drawn and checked against the total', async ({ page }) => {
  await page.goto(APP_URL);
  await fill(page, { ...BASE, 'removed-dup': 10, 'removed-auto': 4, 'removed-other': 3 });
  const t = (await texts(page)).join(' ');
  expect(t).toContain('Duplicate records (n = 10)');
  expect(t).toMatch(/automation tools \(n = 4\)/);
  expect(t).toMatch(/other reasons \(n = 3\)/);
  expect(t).toContain('Total (n = 17)');
  expect((await page.textContent('#warn-banner')).trim()).toBe('');
  await fill(page, { 'removed-dup': 11 });
  expect(await page.textContent('#warn-banner')).toMatch(/adds to 18 .*total.* 17/);
});

test('other-methods column appears only when used, and joins the included count', async ({ page }) => {
  await page.goto(APP_URL);
  await fill(page, BASE);
  const before = await texts(page);
  expect(before.join(' ')).not.toMatch(/other methods|Websites/i);
  expect(await page.getAttribute('#svg-host svg', 'width')).toBe('840');
  await fill(page, { websites: 5, organisations: 3, citations: 12, 'other-sought': 8, 'other-not-retrieved': 1,
    'other-assessed': 7, 'other-excluded': 4, studies: 103, reports: 103 });
  const t = (await texts(page)).join(' ');
  for (const w of ['Websites (n = 5)', 'Organisations (n = 3)', 'Citation searching (n = 12)', 'other methods']) expect(t).toContain(w);
  expect((await page.textContent('#warn-banner')).trim()).toBe('');
  expect(Number(await page.getAttribute('#svg-host svg', 'width'))).toBeGreaterThan(1200);
  // the databases-and-registers counts are unchanged
  expect(t).toContain('(n = 2,002)');
  expect(t).toContain('(n = 1,619)');
});

test('updated review labels the last box "New studies included in review"', async ({ page }) => {
  await page.goto(APP_URL);
  await fill(page, BASE);
  expect((await texts(page)).join(' ')).toContain('Studies included in review (n = 100)');
  await page.check('#f-updated');
  await page.reload();
  const t = (await texts(page)).join(' ');
  expect(t).toContain('New studies included in review (n = 100)');
  expect(t).toContain('Reports of new included studies (n = 100)');
});

test('importing an older JSON does not keep the other-methods counts on screen', async ({ page }) => {
  await page.goto(APP_URL);
  await fill(page, { ...BASE, websites: 5, 'removed-dup': 17 });
  await page.setInputFiles('#file-import', { name: 'old.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ db: 10, screened: 10 })) });
  await expect(page.locator('#f-websites')).toHaveValue('0');
  await expect(page.locator('#f-removed-dup')).toHaveValue('0');
});
