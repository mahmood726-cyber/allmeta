// The data check said "No row problems found" for more cases than people.
// Run from the repository root: node --test hub/shared/tests/unit/bt-dosehtml-impossible-counts.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const PAGE = new URL('../../../../dosehtml/dose-response-pro.html', import.meta.url).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function summary(rows) {
  const page = await browser.newPage();
  await page.goto(PAGE);
  await page.fill('#dataInput', 'id,type,dose,cases,n,logRR,se\n' + rows.join('\n'));
  await page.waitForTimeout(400);
  const text = await page.locator('#dataInputSummary').innerText();
  await page.close();
  return text;
}

test('more cases than n, negative cases and n = 0 are named', async () => {
  const text = await summary(['1,cc,0,50,10,0,NA', '1,cc,5,-3,100,0.2,0.1', '2,ci,0,0,0,0,NA', '2,ci,5,10,100,0.2,0.1']);
  assert.match(text, /3 row\(s\) have impossible counts/);
});
test('person-time rows and ordinary counts are not named', async () => {
  const text = await summary(['1,ir,0,30,12.5,0,NA', '1,ir,5,40,20,0.2,0.1', '2,cc,0,10,100,0,NA', '2,cc,5,20,100,0.3,0.2']);
  assert.doesNotMatch(text, /impossible/);
});
