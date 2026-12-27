// Extract must not lose the reviewer's work: typed effects and abstracts survive a reload and an
// export/import round trip, and records that share an id keep their own extraction.
// Run from the repository root: node --test hub/shared/tests/unit/bt-extract-saved-state.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const PAGE = new URL('../../../../extract/index.html', import.meta.url).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function open() {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(PAGE);
  return page;
}
async function typeEffect(page, id, v) {
  await page.click(`tr.row-click[data-id="${id}"] .etitle`);
  for (const [k, x] of Object.entries(v)) await page.fill(`input[data-m="${k}"][data-id="${id}"]`, x);
}
const state = page => page.evaluate(() => {
  const x = window.__almExtract;
  return { bus: x.busStudies(), env: x.envelope().records };
});

test('a typed effect and the abstract survive a reload', async () => {
  const page = await open();
  await page.click('#btn-example');
  await typeEffect(page, 'ex1', { point: '0.71', lo: '0.61', hi: '0.82' });
  const was = await state(page);
  await page.reload();
  const now = await state(page);
  assert.deepEqual(now.bus, was.bus);
  assert.equal(now.env[0].primaryEffect.point, 0.71);
  await page.click('#btn-extract');   // needs the abstract: without it every effect was wiped
  assert.equal((await state(page)).bus.length, 3);
  await page.context().close();
});

test('a save made before edits were stored still keeps the typed effect', async () => {
  const page = await open();
  await page.evaluate(() => localStorage.setItem('sr-extract-v1', JSON.stringify({ _schema: 'sr-extract-v1', records: [
    { id: 'a', title: 'Old save', effects: [{ measure: 'HR', point: 0.8, lo: 0.7, hi: 0.9 }], primaryEffect: { measure: 'HR', point: 0.5, lo: 0.4, hi: 0.6 } }] })));
  await page.reload();
  assert.equal((await state(page)).env[0].primaryEffect.point, 0.5);
  await page.context().close();
});

test('Export JSON then Import restores the extraction and edits', async () => {
  const page = await open();
  await page.click('#btn-example');
  await typeEffect(page, 'ex1', { point: '0.71', lo: '0.61', hi: '0.82' });
  const was = await state(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-json')]);
  const buffer = readFileSync(await download.path());
  page.on('dialog', d => d.accept());
  await page.click('#btn-reset');
  await page.setInputFiles('#file-import', { name: 'extraction.json', mimeType: 'application/json', buffer });
  await page.waitForFunction(() => window.__almExtract.envelope().records.length === 3);
  assert.deepEqual((await state(page)).bus, was.bus);
  await page.context().close();
});

test('records sharing an id keep separate extractions', async () => {
  const page = await open();
  const rec = (title, hr) => ({ id: 'ex1', title, abstract: `Hazard ratio ${hr}; 95% CI 0.40 to 0.99.` });
  const bus = await page.evaluate(([a, b, c]) => {
    const x = window.__almExtract;
    x.setRecords([a, b]); x.appendRecords([c]);
    return x.busStudies().map(s => [s.label, Math.round(Math.exp(s.est) * 100) / 100]);
  }, [rec('First', 0.5), rec('Second', 0.6), rec('Third', 0.7)]);
  assert.deepEqual(bus, [['First', 0.5], ['Second', 0.6], ['Third', 0.7]]);
  await page.context().close();
});

test('typed study characteristics survive a reload', async () => {
  const page = await open();
  await page.click('#btn-example');
  await page.click('tr.row-click[data-id="ex1"] .etitle');
  await page.fill('input[data-dm="country"][data-id="ex1"]', 'Denmark');
  await page.fill('input[data-dm="age"][data-id="ex1"]', '66.3');
  const was = (await state(page)).env[0].demographics;
  await page.reload();
  const now = (await state(page)).env[0].demographics;
  assert.deepEqual(now, was);
  assert.equal(now.country, 'Denmark');
  assert.equal(now.age, 66.3);
  await page.context().close();
});
