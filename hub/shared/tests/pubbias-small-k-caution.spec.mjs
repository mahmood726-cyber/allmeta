/**
 * [B3/C1] pubbias-tests: with fewer than 10 studies every verdict carries a small-sample caution.
 *
 * Defect: with 5 to 9 studies a test with p < 0.05 was labelled plainly "evidence of bias". Funnel-asymmetry
 * tests have low power and distorted type I error at small k; Sterne et al. (BMJ 2011;343:d4002) recommend
 * them only with at least 10 studies. Required: for k < 10 every verdict chip names k and the caution and no
 * chip reads as a plain "evidence of bias"; k >= 10 is unchanged; below k = 5 the page still refuses.
 * Labels only: the statistics must not move, so they are checked against R.
 *
 * R reference: pubbias-tests/validate/b3-small-k.R -> b3-small-k.json (R 4.6.0, metafor 5.2.1):
 * Egger regtest(rma(yi, vi, method='REML'), model='lm', predictor='sei'); Begg ranktest(yi, vi=vi).
 * Displayed values must equal R to the displayed 3 decimals; exported values within 1e-9 absolute.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';

const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const PAGE = ALM_BASE_URL + '/pubbias-tests/index.html';
const __dirname = fileURLToPath(new URL('.', import.meta.url));
const R = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'pubbias-tests', 'validate', 'b3-small-k.json'), 'utf-8'));
const TOL = 1e-9;
// The page loads ~30 scripts; allow for a loaded machine.
test.setTimeout(180_000);

const asText = d => d.yi.map((y, i) => y + ', ' + d.sei[i]).join('\n');

async function runTESE(page, text) {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 150_000 });
  await page.waitForFunction(() => !!window.__almPubBiasEngine && typeof window._almLastPubbias === 'function', null, { timeout: 60_000 });
  await page.selectOption('#format', 'te-se');
  await page.fill('#src', text);
  await page.click('#btn-run');
}

// Row of the results table whose first cell names the test.
const row = (page, name) => page.locator('#body tr', { has: page.locator('td:first-child code', { hasText: name }) });

// The page prints a p-value below 0.001 as "< 0.001".
const shownP = p => p < 0.001 ? '< 0.001' : p.toFixed(3);
async function expectStatsMatchR(page, d) {
  const egger = row(page, 'Egger (generic)').locator('td');
  await expect(egger.nth(1)).toHaveText(d.egger.t.toFixed(3));
  await expect(egger.nth(2)).toHaveText(shownP(d.egger.p));
  const begg = row(page, 'Begg-Mazumdar').locator('td');
  await expect(begg.nth(1)).toHaveText(d.begg.tau.toFixed(3));
  await expect(begg.nth(2)).toHaveText(shownP(d.begg.p));
  const res = await page.evaluate(() => window._almLastPubbias());
  expect(res, 'analysis ran').not.toBeNull();
  expect(res.k).toBe(d.k);
  for (const [label, app, ref] of [['Egger t', res.egger_t, d.egger.t], ['Egger p', res.egger_p, d.egger.p],
                                    ['Begg tau', res.begg_tau, d.begg.tau], ['Begg p', res.begg_p, d.begg.p]]) {
    expect(Number.isFinite(app), label + ' app value ' + app).toBe(true);
    expect(Math.abs(app - ref), label + ': page ' + app + ' vs R ' + ref).toBeLessThanOrEqual(TOL);
  }
  return res;
}

test('C1 k = 7 (Egger p < 0.05): every verdict carries the small-sample caution, none reads as plain "evidence of bias"', async ({ page }) => {
  const d = R.datasets.k7_asymmetric;
  expect(d.egger.p).toBeLessThan(0.05);   // fixture precondition: the defect's trigger
  expect(d.begg.p).toBeGreaterThan(0.05); // and the non-significant branch
  await runTESE(page, asText(d));
  const res = await expectStatsMatchR(page, d);

  const eggerChip = row(page, 'Egger (generic)').locator('.chip');
  await expect(eggerChip).toContainText('p < 0.05');
  await expect(eggerChip).toContainText('only k = 7 studies');
  await expect(eggerChip).toContainText('unreliable with fewer than 10 studies (Sterne 2011)');
  await expect(eggerChip).not.toContainText('evidence of bias');
  await expect(row(page, 'Begg-Mazumdar').locator('.chip')).toContainText('only k = 7 studies');

  // Every verdict chip on the page (tests, trim-and-fill, selection model) carries it; no bare verdict anywhere.
  const chips = await page.locator('#body .chip').allTextContents();
  expect(chips.length, 'verdict chips rendered').toBeGreaterThanOrEqual(4);
  for (const c of chips) {
    expect(c, 'chip "' + c + '"').toContain('only k = 7 studies');
    expect(c, 'chip "' + c + '"').toContain('fewer than 10 studies');
  }
  await expect(page.locator('#body')).not.toContainText('evidence of bias');
  await expect(page.locator('#body')).not.toContainText('evidence of selection');

  // Export carries the caution.
  expect(res.small_k_caution).toBe(true);
});

test('C1 k = 10 control: labels unchanged, no caution', async ({ page }) => {
  const d = R.datasets.k10_asymmetric;
  expect(d.egger.p).toBeLessThan(0.05);
  expect(d.begg.p).toBeLessThan(0.05);
  await runTESE(page, asText(d));
  const res = await expectStatsMatchR(page, d);
  await expect(row(page, 'Egger (generic)').locator('.chip')).toHaveText('evidence of small-study effects');
  await expect(row(page, 'Begg-Mazumdar').locator('.chip')).toHaveText('evidence of small-study effects');
  await expect(page.locator('#body')).not.toContainText('Sterne');
  await expect(page.locator('#body')).not.toContainText('fewer than 10 studies');
  expect(res.small_k_caution).toBe(false);
});

test('C1 k = 4: the page still refuses below five studies', async ({ page }) => {
  const d = R.datasets.k7_asymmetric;
  await runTESE(page, d.yi.slice(0, 4).map((y, i) => y + ', ' + d.sei[i]).join('\n'));
  await expect(page.locator('#body')).toContainText('Current k = 4');
  await expect(page.locator('#body .chip')).toHaveCount(0);
  expect(await page.evaluate(() => window._almLastPubbias())).toBeNull();
});
