/**
 * Screen → PRISMA Flow hand-off must work from another tab/window, and PRISMA Flow must say where
 * its counts came from (or that none were found). Paper B9: the screening page "exports the counts
 * for a PRISMA flow diagram".
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const CSV = fileURLToPath(new URL('../../../benchmark/data/nagtegaal_2019.csv', import.meta.url));

async function screenAllOut(page, n) {
  await page.goto(ALM_BASE_URL + '/screen/');
  await page.waitForFunction(() => window.__almScreenpro);
  await page.evaluate(n => {
    const s = window.__almScreenpro.state();
    s.title = 'Handoff test';
    s.records = Array.from({ length: n }, (_, i) => ({ id: 'r' + i, title: 'Trial ' + i, abstract: 'a' + i, r1: { d: 'exclude' } }));
    window.__almScreenpro.setState(s);
  }, n);
}

test('counts pushed in one tab open in a second tab, with the source named', async ({ context }) => {
  const a = await context.newPage();
  await screenAllOut(a, 3);
  await a.click('#btn-prisma');
  await expect(a.locator('#workflow-status')).toContainText('PRISMA counts saved');
  const b = await context.newPage();
  await b.goto(ALM_BASE_URL + '/prisma-flow/');
  await expect(b.locator('#f-db')).toHaveValue('3');
  await expect(b.locator('#handoff-status')).toContainText('came from the Screen page');
  await expect(b.locator('#handoff-status')).toContainText('Handoff test');
});

test('no counts in this browser: PRISMA Flow says so plainly', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/prisma-flow/');
  await expect(page.locator('#handoff-status')).toContainText('No counts from Screen found');
});

test('stale own state is labelled as not from Screen', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/prisma-flow/');
  await page.evaluate(() => localStorage.setItem('prisma-flow-v1', JSON.stringify({ db: 50 })));
  await page.goto(ALM_BASE_URL + '/prisma-flow/');
  await expect(page.locator('#f-db')).toHaveValue('50');
  await expect(page.locator('#handoff-status')).toContainText('not from Screen');
});

test('storage full: counts file is downloaded and imports in a fresh tab', async ({ context }) => {
  const a = await context.newPage();
  await a.goto(ALM_BASE_URL + '/screen/');
  await a.waitForFunction(() => window.__almScreenpro);
  await a.setInputFiles('#file-import', CSV);
  await a.waitForFunction(() => window.__almScreenpro.state().records.length === 2019, null, { timeout: 30_000 });
  await a.evaluate(() => {
    const s = window.__almScreenpro.state();
    s.records.forEach(r => { r.r1 = Object.assign(r.r1 || {}, { d: 'exclude' }); });
    window.__almScreenpro.setState(s);
    let n = 0;
    const put = len => { try { localStorage.setItem('filler' + n, 'x'.repeat(len)); n++; return true; } catch (e) { return false; } };
    while (put(100000)); while (put(1000)); while (put(10)); while (put(1));
  });
  const dl = a.waitForEvent('download', { timeout: 5000 });
  await a.click('#btn-prisma');
  const d = await dl;
  expect(d.suggestedFilename()).toBe('screen-prisma-counts.json');
  const path = await d.path();
  await expect(a.locator('#workflow-status')).toContainText('any tab');
  const b = await context.newPage();           // new tab: sessionStorage is not shared
  await b.goto(ALM_BASE_URL + '/prisma-flow/');
  await expect(b.locator('#handoff-status')).toContainText('No counts from Screen found');
  await b.setInputFiles('#file-import', path);
  await expect(b.locator('#f-db')).toHaveValue('2019');
  await expect(b.locator('#handoff-status')).toContainText('came from the Screen page');
});
