// Typed work must survive a reload when the box holds a row with a warning, or is emptied
// (the page saved only after a clean analysis).
// Run from the repository root: node --test nma/tests/save-before-warning.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const url = new URL('../index.html', import.meta.url).href;
async function typeThenReload(text) {
  const b = await chromium.launch(); const ctx = await b.newContext(); const pg = await ctx.newPage();
  await pg.goto(url); await pg.waitForTimeout(400);
  await pg.fill('#f-data', text); await pg.waitForTimeout(300);
  await pg.reload(); await pg.waitForTimeout(400);
  const v = await pg.inputValue('#f-data'); await b.close(); return v;
}
test('data with an unreadable row survives a reload', async () => {
  const t = 'T1, A, B, -0.2, 0.1\nT2, A, B, bad, 0.1';
  assert.equal(await typeThenReload(t), t);
});
test('an emptied box stays empty after a reload', async () => {
  assert.equal(await typeThenReload(''), '');
});
test('clean data still survives (unchanged)', async () => {
  const t = 'T1, A, B, -0.2, 0.1\nT2, A, C, -0.1, 0.1\nT3, B, C, 0.1, 0.1';
  assert.equal(await typeThenReload(t), t);
});
