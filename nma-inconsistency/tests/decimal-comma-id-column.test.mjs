// A decimal comma in the effect alone ("A, B, -0,30, 0.10") leaves five cells, read as effect -0,
// SE 30 and study "0.10". The page must name the row, as it already does for the six- and seven-cell forms.
// Run from the repository root: node --test nma-inconsistency/tests/decimal-comma-id-column.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const url = new URL('../index.html', import.meta.url).href;
const REST = 'A, C, -0.2, 0.1\nB, C, 0.1, 0.1\nA, B, -0.3, 0.1\nA, B, -0.35, 0.12';
async function message(rows) {
  const b = await chromium.launch(); const pg = await b.newPage();
  await pg.goto(url); await pg.fill('#src', rows); await pg.click('#btn-run'); await pg.waitForTimeout(800);
  const t = await pg.evaluate(() => document.getElementById('inco-input-msg').innerText); await b.close(); return t;
}
test('five-cell decimal comma in the effect is named', async () => {
  const t = await message('A, B, -0,30, 0.10\n' + REST);
  assert.match(t, /Possible decimal commas on line 1/);
});
test('point decimals with a numeric study ID are not flagged', async () => {
  const t = await message('A, B, -0.30, 0.10, 0.5\n' + REST);
  assert.doesNotMatch(t, /decimal comma/);
});
