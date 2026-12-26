// Typed work must survive a reload even while fewer than 3 studies are entered (the page returned early
// before saving), and an emptied data box must stay empty instead of coming back as the example.
// Run from the repository root: node --test hsroc/tests/save-short-input.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const url = new URL('../index.html', import.meta.url).href;
async function typeThenReload(text) {
  const b = await chromium.launch(); const ctx = await b.newContext(); const pg = await ctx.newPage();
  await pg.goto(url); await pg.waitForTimeout(400);
  await pg.fill('#f-data', text); await pg.dispatchEvent('#f-data', 'input'); await pg.waitForTimeout(300);
  await pg.reload(); await pg.waitForTimeout(400);
  const v = await pg.inputValue('#f-data'); await b.close(); return v;
}
test('two typed studies survive a reload', async () => {
  const v = await typeThenReload('Z1, 10, 5, 5, 10\nZ2, 20, 5, 5, 20');
  assert.ok(v.startsWith('Z1,'), 'got: ' + v.slice(0, 40));
});
test('an emptied data box stays empty after a reload', async () => {
  assert.equal(await typeThenReload(''), '');
});
test('four typed studies still survive (unchanged)', async () => {
  const t = 'Q1, 10, 5, 5, 10\nQ2, 20, 5, 5, 20\nQ3, 15, 4, 6, 25\nQ4, 30, 8, 9, 40';
  assert.equal(await typeThenReload(t), t);
});
