/** review-project: the live pooled result uses the studies' own measure, not that of an older pooled result. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const L = Math.log;
const OR = [['A', L(0.6), 0.1], ['B', L(0.7), 0.12], ['C', L(0.8), 0.09]];
const MD = [['D', -2, 0.4], ['E', -1.5, 0.5], ['F', -3, 0.6]];
const POOLED_MD = { pointEstimate: -2, ciLo: -3, ciHi: -1, scale: 'linear', measure: 'MD', k: 3 };
const POOLED_OR = { pointEstimate: 0.7, ciLo: 0.6, ciHi: 0.8, scale: 'ratio', measure: 'OR', k: 3 };

async function open(page, groups, pooled) {
  await page.goto(BASE + '/review-project/');
  await page.evaluate(([gs, p]) => {
    MaStudies.write(gs.flatMap(([m, rows]) => rows.map(([label, est, se]) => ({ label, est, se, measure: m }))));
    if (p) MaPooled.write(p);
  }, [groups, pooled]);
  await page.reload();
  await page.click('#tab-btn-synthesis');
  return page.locator('#panel-synthesis');
}

// R: metafor 4.8-0, rma(yi, sei=, method="REML"); predict(., transf=exp) for OR.
test('odds ratios after an older mean-difference result', async ({ page }) => {
  const p = await open(page, [['OR', OR]], POOLED_MD);
  await expect(p.locator('.result-card')).toContainText('0.69895% CI 0.586 to 0.831OR');
  await expect(p.locator('.synth-xref')).toContainText('not the same measure as these studies (OR)');
});

test('mean differences after an older odds-ratio result', async ({ page }) => {
  const p = await open(page, [['MD', MD]], POOLED_OR);
  await expect(p.locator('.result-card')).toContainText('-2.1095% CI -2.85 to -1.35MD');
});

test('odds ratios with no pooled result yet', async ({ page }) => {
  const p = await open(page, [['OR', OR]], null);
  await expect(p.locator('.result-card')).toContainText('0.69895% CI 0.586 to 0.831OR');
});

test('odds ratios and mean differences together are not pooled', async ({ page }) => {
  const p = await open(page, [['OR', OR], ['MD', MD]], null);
  await expect(p.locator('.result-card')).toHaveCount(0);
  await expect(p).toContainText('different effect measures (MD, OR)');
});

test('a matching pooled result gets no remark', async ({ page }) => {
  const p = await open(page, [['OR', OR]], POOLED_OR);
  await expect(p.locator('.result-card')).toContainText('0.698');
  await expect(p.locator('.synth-xref')).not.toContainText('not the same');
});

test('the evidence map uses the scale of the studies too', async ({ page }) => {
  await open(page, [['MD', MD]], POOLED_OR);
  await expect(page.locator('#evmap')).toContainText('linear scale, null = 0');
  await page.evaluate(() => { localStorage.clear(); });
  await open(page, [['OR', OR]], POOLED_MD);
  await expect(page.locator('#evmap')).toContainText('ratio scale, null = 1');
});
