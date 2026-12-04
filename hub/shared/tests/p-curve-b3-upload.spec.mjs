// [B3] p-curve upload: values that are not p-values were dropped without a word.
// The upload loader kept only 0 < p < .05 and silently discarded everything else, so a row
// shifted by a comma in its label ("Smith, 2001,0.01" under study,p,n gives p = 2001), a decimal
// comma ("0,01" is not a number) or an empty cell vanished and the analysis ran on the rest.
// Requirement: such an upload is refused with the row named and nothing computed; a readable
// upload gives R's numbers (fixture pcurve-r-reference.json: p-curve app 4.x formulas in base R
// and puniform 0.2.8), and p-values of .05 or more are counted as excluded, as for typed input.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const REF = JSON.parse(readFileSync(fileURLToPath(new URL('../../../p-curve/tests/fixtures/pcurve-r-reference.json', import.meta.url)), 'utf-8'));
const E15 = REF.cases.find(c => c.id === 'edge::E15_default_demo::z');
const P = E15.text.split('\n');

async function upload(page, csv) {
  await page.goto(ALM_BASE_URL + '/p-curve/', { waitUntil: 'domcontentloaded' });
  await page.locator('#test').selectOption('z');
  const mount = page.locator('#alm-csv-mount');
  await mount.locator('textarea').fill(csv);
  await mount.locator('[data-action="parse-paste"]').click();
}
const refused = async (page, re) => {
  await expect(page.locator('#input-note')).toContainText(re);
  await expect(page.locator('#tests-body')).not.toContainText('evidential');
  expect(await page.evaluate(() => window._almLastPcurve())).toBeNull();
};

test.describe('[B3] p-curve upload refuses values that are not p-values', () => {
  test('a comma-shifted row that keeps the header width (p = 2001) is refused, not dropped', async ({ page }) => {
    await upload(page, 'study,p,n\nSmith, 2001,0.01\nJones 2002,0.02,40\nLee 2003,0.003,50\nKim 2004,0.04,60');
    await refused(page, /row 1: p = 2001 is not a p-value/);
  });
  test('a decimal comma ("0,01") is refused, not dropped', async ({ page }) => {
    await upload(page, 'study,p\nA,"0,01"\nB,0.02\nC,0.003\nD,0.04');
    await refused(page, /row 1: p is missing or not a number/);
  });
  test('an empty p cell is refused, not dropped', async ({ page }) => {
    await upload(page, 'study,p\nA,\nB,0.02\nC,0.003\nD,0.04');
    await refused(page, /row 1: p is missing or not a number/);
  });
});

test.describe('[B3] p-curve readable upload matches R', () => {
  test('the E15 demo uploaded as CSV (quoted labels with commas) equals R; .05 and above counted as excluded', async ({ page }) => {
    const csv = 'study,p\n' + P.map((p, i) => `"Author ${i + 1}, ${2000 + i}",${p}`).join('\n') + '\n"Late, 2020",0.20\n"Null, 2021",0.05';
    await upload(page, csv);
    await expect(page.locator('#input-note')).toContainText('12 p-values with 0 < p < .05 used; 2 excluded');
    const r = await page.evaluate(() => window._almLastPcurve());
    for (const k of ['k', 'k_half', 'fisher_chisq', 'fisher_p', 'skew_full_z', 'skew_full_p', 'flat_full_z', 'flat_full_p', 'pu_est', 'pu_ci_lb', 'pu_ci_ub', 'pu_L0', 'pu_pval0']) {
      expect(Math.abs(r[k] - E15[k]) / Math.max(1, Math.abs(E15[k])), `${k}: page ${r[k]} R ${E15[k]}`).toBeLessThanOrEqual(1e-9);
    }
  });
});
