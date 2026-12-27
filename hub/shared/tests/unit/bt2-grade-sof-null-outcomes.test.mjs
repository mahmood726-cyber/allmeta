// grade-sof: a saved or imported file whose outcomes list holds null, a string or a number
// (or an outcome with no "grade" object) drew a row with no inputs: the page showed no
// "Outcome name" field, so the real outcomes beside it could not be edited. Bad entries are
// now left out and missing fields are filled from an empty outcome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('@playwright/test')); } catch { ({ chromium } = require('playwright')); }
const PAGE = fileURLToPath(new URL('../../../../grade-sof/index.html', import.meta.url));

async function outcomeFields(outcomes, how) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    if (how === 'import') {
      await page.goto('file://' + PAGE);
      await page.locator('#file-import').setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ outcomes })) });
    } else {
      await page.addInitScript(o => localStorage.setItem('grade-sof-v1', JSON.stringify({ title: 'T', outcomes: o })), outcomes);
      await page.goto('file://' + PAGE);
    }
    await page.waitForTimeout(300);
    return await page.locator('[data-field="outcome"]').evaluateAll(els => els.map(e => e.value));
  } finally { await browser.close(); }
}

for (const how of ['import', 'saved']) {
  test(`grade-sof (${how}): [null] gives one editable empty outcome`, async () => {
    assert.deepEqual(await outcomeFields([null], how), ['']);
  });
  test(`grade-sof (${how}): junk entries are dropped, the real outcome stays editable`, async () => {
    assert.deepEqual(await outcomeFields([null, 'x', 1, { outcome: 'Stroke', effect: '0.9' }], how), ['Stroke']);
  });
  test(`grade-sof (${how}): an outcome with grade null keeps its row`, async () => {
    assert.deepEqual(await outcomeFields([{ outcome: 'Stroke', grade: null }], how), ['Stroke']);
  });
}
