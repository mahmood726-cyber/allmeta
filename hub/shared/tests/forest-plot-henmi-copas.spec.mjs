import { test, expect } from '@playwright/test';
// forest-plot Henmi-Copas panel: what a user sees equals the R-validated module (unit/b1-forest-henmi-copas.test.mjs
// checks forest-plot/henmi-copas.js against metafor 4.8-0 hc()), and the page's own results are untouched.
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
// dat.bcg as escalc(measure = "RR"): yi = log relative risk, sei = sqrt(vi), full precision.
const BCG = [['Aronson', 4, 119, 11, 128], ['Ferguson', 6, 300, 29, 274], ['Rosenthal', 3, 228, 11, 209], ['Hart', 62, 13536, 248, 12619],
  ['Frimodt-Moller', 33, 5036, 47, 5761], ['Stein', 180, 1361, 372, 1079], ['Vandiviere', 8, 2537, 10, 619], ['TPT Madras', 505, 87886, 499, 87892],
  ['Coetzee', 29, 7470, 45, 7232], ['Rosenthal 2', 17, 1699, 65, 1600], ['Comstock', 186, 50448, 141, 27197], ['Comstock 2', 5, 2493, 3, 2338],
  ['Comstock 3', 27, 16886, 29, 17825]].map(([l, a, b, c, d]) => l + ', ' + Math.log((a / (a + b)) / (c / (c + d))) + ', ' +
  Math.sqrt(1 / a - 1 / (a + b) + 1 / c - 1 / (c + d))).join('\n');
test.beforeEach(async ({ page }) => { await page.goto(ALM_BASE_URL + '/forest-plot/index.html'); await page.waitForFunction(() => window.AlmHenmiCopas && window.__almForestParse); });

test('keyboard user gets the rma and hc rows and the R call; the page results stay as they were', async ({ page }) => {
  await page.fill('#f-data', BCG);
  const statsBefore = await page.locator('#stats-wrap').innerHTML();
  await expect(page.locator('#hc-table')).toBeHidden();
  await expect(page.locator('#hc-csv')).toBeDisabled();
  await page.locator('#hc-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#hc-body tr')).toHaveCount(2);
  const shown = await page.locator('#hc-body tr:nth-child(2) td').allTextContents();
  const expected = await page.evaluate(() => {
    const rows = window.__almForestParse(document.getElementById('f-data').value).studies.map((s) => ({ te: s.est, se: s.se }));
    const r = AlmHenmiCopas.fit(rows);
    return [r.tau2, r.beta, r.se, r.lower, r.upper].map((v) => v.toFixed(4));
  });
  expect(shown).toEqual(expected);
  expect(shown).toEqual(['0.3088', '-0.4303', '0.2835', '-1.1555', '0.2949']); // metafor 4.8-0 print(hc(rma(..., method = "DL"))) on dat.bcg
  await expect(page.locator('#hc-r')).toContainText('hc(res)');
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(statsBefore);
  await expect(page.locator('#hc-csv')).toBeEnabled();
});

test('changing the studies clears stale results, typed or loaded', async ({ page }) => {
  await page.fill('#f-data', BCG);
  await page.click('#hc-run');
  await expect(page.locator('#hc-body tr')).toHaveCount(2);
  await page.fill('#f-data', BCG.split('\n').slice(0, 5).join('\n'));
  await expect(page.locator('#hc-body tr')).toHaveCount(0);
  await expect(page.locator('#hc-status')).toHaveText('Not calculated for the current studies.');
  await page.click('#hc-run');
  await expect(page.locator('#hc-body tr')).toHaveCount(2);
  await page.click('#btn-example');
  await expect(page.locator('#hc-body tr')).toHaveCount(0);
  await expect(page.locator('#hc-csv')).toBeDisabled();
});

test('CSV download carries both rows with full precision', async ({ page }) => {
  await page.fill('#f-data', BCG);
  await page.click('#hc-run');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#hc-csv').click()]);
  expect(download.suggestedFilename()).toBe('henmi-copas.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('model,tau2,estimate,se,ci.lb,ci.ub');
  expect(lines.slice(1).map((l) => l.split(',')[0])).toEqual(['rma.DL', 'hc']);
});

test('one study or an invalid row is refused with a reason and no numbers', async ({ page }) => {
  await page.fill('#f-data', 'A, 0.1, 0.2');
  await page.click('#hc-run');
  await expect(page.locator('#hc-status')).toContainText('Not calculated:');
  await expect(page.locator('#hc-body tr')).toHaveCount(0);
  await page.fill('#f-data', 'A, 0.1, 0.2\nB, x, 0.3');
  await page.click('#hc-run');
  await expect(page.locator('#hc-status')).toContainText('Not calculated:');
});
