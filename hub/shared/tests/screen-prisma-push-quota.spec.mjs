/**
 * Screen → PRISMA Flow push when browser storage is full.
 *
 * A 2,019-record import (benchmark/data/nagtegaal_2019.csv, title + abstract) makes the Screen
 * project (`screen-v1`) take ~4.8 M of the 5,242,880-character localStorage quota, so the small
 * counts-only `prisma-flow-v1` write fails with a quota error. The push must still pass the
 * counts (to this tab's sessionStorage, which PRISMA Flow reads) and say plainly what happened.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const CSV = fileURLToPath(new URL('../../../benchmark/data/nagtegaal_2019.csv', import.meta.url));

test('push still passes the counts, with a clear message, when localStorage is full (2,019 records)', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/screen/');
  await page.waitForFunction(() => window.__almScreenpro);
  await page.setInputFiles('#file-import', CSV);
  await page.waitForFunction(() => window.__almScreenpro.state().records.length === 2019, null, { timeout: 30_000 });
  // Screen every record out at title/abstract so the flow is complete (no pending work).
  await page.evaluate(() => {
    const s = window.__almScreenpro.state();
    s.records.forEach(r => { r.r1 = Object.assign(r.r1 || {}, { d: 'exclude' }); });
    window.__almScreenpro.setState(s);
  });
  // Use up whatever quota the saved project left, as a real session does once decisions are added.
  await page.evaluate(() => {
    let n = 0;
    const put = len => { try { localStorage.setItem('filler' + n, 'x'.repeat(len)); n++; return true; } catch (e) { return false; } };
    while (put(100000)); while (put(1000)); while (put(10)); while (put(1));
  });
  // The last filler ('filler' + a number + 1 character) can leave a few characters free, so the probe is longer than that;
  // the counts themselves take hundreds.
  expect(await page.evaluate(() => { try { localStorage.setItem('probe', 'x'.repeat(20)); return 'fits'; } catch (e) { return 'full'; } })).toBe('full');

  await page.click('#btn-prisma');
  const msg = await page.locator('#workflow-status').textContent();
  expect(msg).not.toMatch(/Failed to execute|exceeded the quota/);   // a raw DOMException text is not a message
  expect(msg).toMatch(/storage is full/i);
  expect(msg).toMatch(/this tab/i);
  const flow = await page.evaluate(() => window.__almScreenpro.flow());
  const handed = await page.evaluate(() => JSON.parse(sessionStorage.getItem('prisma-flow-v1')));
  expect(handed).toMatchObject({ db: flow.identified, removed: flow.duplicates, screened: flow.screened, excludedScreen: flow.excludedScreen });
  expect(handed.records).toBeUndefined();                           // counts only, never the records
  expect(JSON.stringify(handed).length).toBeLessThan(2000);

  // PRISMA Flow, opened in the same tab, picks the counts up.
  await page.goto(ALM_BASE_URL + '/prisma-flow/');
  await expect(page.locator('#f-db')).toHaveValue('2019');
  await expect(page.locator('#f-removed')).toHaveValue(String(flow.duplicates));
  await expect(page.locator('#f-screened')).toHaveValue(String(flow.screened));
});

test('push without quota pressure still writes prisma-flow-v1 to localStorage (counts only)', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/screen/');
  await page.waitForFunction(() => window.__almScreenpro);
  await page.evaluate(() => {
    const s = window.__almScreenpro.state();
    s.records = [1, 2, 3].map(i => ({ id: 'r' + i, title: 'Trial ' + i, abstract: 'a' + i, r1: { d: 'exclude' } }));
    window.__almScreenpro.setState(s);
  });
  await page.click('#btn-prisma');
  await expect(page.locator('#workflow-status')).toContainText('PRISMA counts saved');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('prisma-flow-v1')));
  expect(saved.db).toBe(3);
  expect(saved.records).toBeUndefined();
  expect(await page.evaluate(() => sessionStorage.getItem('prisma-flow-v1'))).toBeNull();
});
