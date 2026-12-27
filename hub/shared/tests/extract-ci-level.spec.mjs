/** Extract and rct-extractor: the SE sent for pooling follows the confidence level printed with the interval.
 *  R: (log(1.02) - log(0.85)) / (2 * qnorm(0.95)) = 0.0554218180288; read as 95% it was 0.0465114558819.
 *     (2.0 - (-0.4)) / (2 * qnorm(0.995)) = 0.465869379755 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const REC = [
  { id: 'a', title: 'Non-inferiority trial', abstract: 'The risk ratio was 0.93 (90% CI, 0.85 to 1.02).' },
  { id: 'b', title: 'Usual trial', abstract: 'hazard ratio 0.74; 95% CI, 0.65 to 0.85' },
];

test('extract: a 90% interval gives the 90% SE and is named', async ({ page }) => {
  await page.goto(BASE + '/extract/');
  await page.evaluate((r) => window.__almExtract.setRecords(r), REC);
  const s = await page.evaluate(() => window.__almExtract.busStudies());
  expect(s[0].se).toBeCloseTo(0.0554218180288, 10);
  expect(s[1].se).toBeCloseTo((Math.log(0.85) - Math.log(0.65)) / (2 * 1.959963984540054), 12);
  await expect(page.locator('#etable')).toContainText('90% CI 0.85');
  // the level can be corrected by hand
  await page.locator('tr.row-click').first().click();
  await page.locator('[data-m="level"]').fill('95');
  expect((await page.evaluate(() => window.__almExtract.busStudies()))[0].se).toBeCloseTo(0.0465114558819, 10);
});

test('rct-extractor: 90% and 99% intervals give their own SE', async ({ page }) => {
  await page.goto(BASE + '/rct-extractor/');
  await page.check('#use-native');
  await page.fill('#text', 'RR 0.93 (90% CI 0.85 to 1.02)');
  await page.click('#btn-run');
  await expect(page.locator('#res-body')).toContainText('90% CI');
  const se = await page.evaluate(() => window.__almRctBus(window.LAST_EXTRACTIONS).payload.studies[0].se);
  expect(se).toBeCloseTo(0.0554218180288, 10);
  const md = await page.evaluate(() => window.__almRctBus([{ effect_type: 'MD', point_estimate: 0.8, ci: { lower: -0.4, upper: 2 }, ci_level: 0.99 }]).rows[0].se);
  expect(md).toBeCloseTo(0.465869379755, 9);
});

test('extract: 0.9 typed as the level is 90%, and AI results keep the printed level', async ({ page }) => {
  await page.goto(BASE + '/extract/');
  await page.evaluate((r) => window.__almExtract.setRecords(r), REC);
  const se = () => page.evaluate(() => window.__almExtract.busStudies()[0].se);
  await page.locator('tr.row-click').first().click();
  await page.locator('[data-m="level"]').fill('0.9');
  expect(await se()).toBeCloseTo(0.0554218180288, 10);
  const ai = (level) => page.evaluate((lv) => window.__almExtract.applyAiResults([{ id: 'a', primaryEffect: { measure: 'RR', point: 0.93, lo: 0.85, hi: 1.02, quote: '', ...(lv ? { level: lv } : {}) } }]), level);
  await ai();
  expect(await se()).toBeCloseTo(0.0554218180288, 10); // printed as 90% in the abstract
  await ai(95);
  expect(await se()).toBeCloseTo(0.0465114558819, 10);
});

test('extract: a level that is not one is not sent as 95%; the labels follow the level', async ({ page }) => {
  await page.goto(BASE + '/extract/');
  await page.evaluate((r) => window.__almExtract.setRecords(r), REC);
  await page.locator('tr.row-click').first().click();
  const level = page.locator('[data-m="level"]'), bus = () => page.evaluate(() => window.__almExtract.busStudies().map((s) => s.label));
  const labels = () => page.locator('.lbl[data-side]').allTextContents();
  for (const bad of ['', 'abc', '0', '-90', '0,9', '90,5', '100', '9']) {
    await level.fill(bad);
    expect(await bus(), bad).toEqual(['Usual trial']); expect(await labels(), bad).toEqual(['CI low', 'CI high']);
    await expect(page.locator('tr.row-click').first()).toContainText('not sent');
  }
  await level.fill('99'); expect(await labels()).toEqual(['99% CI low', '99% CI high']); expect((await bus()).length).toBe(2);
  await level.fill('90 %'); expect((await page.evaluate(() => window.__almExtract.busStudies()))[0].se).toBeCloseTo(0.0554218180288, 10);
});
test('extract: an AI result takes the level printed with the same measure only; a bad reported level is not sent', async ({ page }) => {
  await page.goto(BASE + '/extract/');
  await page.evaluate(() => window.__almExtract.setRecords([{ id: 'a', title: 'T', abstract: 'The odds ratio was 0.93 (90% CI, 0.85 to 1.02). The risk ratio was 0.93 (99% CI, 0.85 to 1.02).' }]));
  const se = (measure, extra = {}) => page.evaluate(([m, x]) => { window.__almExtract.applyAiResults([{ id: 'a', primaryEffect: { measure: m, point: 0.93, lo: 0.85, hi: 1.02, quote: '', ...x } }]); const s = window.__almExtract.busStudies(); return s.length ? s[0].se : null; }, [measure, extra]);
  const w = Math.log(1.02 / 0.85) / 2;                               // qnorm(.95), qnorm(.995), qnorm(.975)
  expect(await se('OR')).toBeCloseTo(w / 1.6448536269514722, 10);
  expect(await se('RR')).toBeCloseTo(w / 2.5758293035489004, 10);
  expect(await se('HR')).toBeCloseTo(w / 1.959963984540054, 10);     // not printed for this measure: 95%
  expect(await se('RR', { level: 0.9 })).toBeCloseTo(w / 1.6448536269514722, 10);
  expect(await se('RR', { level: 'abc' })).toBe(null);
});
