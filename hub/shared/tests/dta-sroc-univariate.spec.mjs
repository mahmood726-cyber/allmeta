import { test, expect } from '@playwright/test';
// The "Pooled diagnostic odds ratio and likelihood ratios" panel on dta-sroc: what a user sees equals the R-validated
// module (unit/dta-madauni-r.test.mjs checks it against metafor and mada), and the page's own results never change.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/dta-sroc/index.html');
});
const run = (page) => page.locator('#dtauni-run');
const loadExample = async (page, name) => { await page.selectOption('#f-example', name); await page.locator('#btn-example').click(); };

test('DSL pooling of the page example by keyboard: shown values equal the module; bivariate results untouched', async ({ page }) => {
  await expect(page.locator('#dtauni-status')).toHaveText('Not pooled for the current input.');
  await expect(page.locator('#dtauni-csv')).toBeDisabled();
  const before = await page.locator('.preview-wrap').innerHTML();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#dtauni-table tbody tr')).toHaveCount(3);
  const shown = await page.locator('#dtauni-table tbody td:nth-child(2)').allTextContents();
  const expected = await page.evaluate(() => {
    const S = window.__almResults().rows.map((s) => ({ TP: s.TP, FP: s.FP, FN: s.FN, TN: s.TN }));
    return window.AlmDtaUni.poolAll(S, { method: 'DSL' }).map((r) => r.ratio.toFixed(3));
  });
  expect(shown).toEqual(expected);
  await expect(page.locator('#dtauni-table caption')).toContainText('7 studies; no continuity correction applied');
  await expect(page.locator('#dtauni-table thead')).toContainText('τ² (95% CI)');
  expect(await page.locator('.preview-wrap').innerHTML()).toBe(before);
  await expect(page.locator('#dtauni-r')).toContainText('rma(yi, vi, data = escalc("OR", ai = TP, bi = FN, ci = FP, di = TN, data = dc), method = "DL"');
  await expect(page.locator('#dtauni-csv')).toBeEnabled();
});

test('Dementia example (zero cells): correction reported, mada\'s differing output is named', async ({ page }) => {
  await loadExample(page, 'Dementia');
  await run(page).click();
  await expect(page.locator('#dtauni-table caption')).toContainText('33 studies; 0.5 added to every cell of 33 studies');
  // values pinned by R (metafor 4.8-0): DOR 32.096 (23.317 to 44.182), Q 244.28, I2 86.9%
  const dor = page.locator('#dtauni-table tbody tr[data-type="DOR"] td');
  await expect(dor.nth(0)).toHaveText('32.096');
  await expect(dor.nth(1)).toHaveText('23.317 to 44.182');
  await expect(dor.nth(3)).toHaveText('0.6484 (0.4648 to 1.9525)');
  await expect(dor.nth(4)).toContainText('244.28 (32)');
  await expect(dor.nth(5)).toContainText('86.9%');
  await expect(page.locator('#dtauni-qpnote')).toContainText('can lie outside its Q-profile interval');
  await page.locator('#dtauni-mada summary').click();
  await expect(page.locator('#dtauni-mada')).toContainText('it prints Q = 40.02');
  await page.selectOption('#dtauni-control', 'single');
  await expect(page.locator('#dtauni-table')).toHaveCount(0);
  await run(page).click();
  await expect(page.locator('#dtauni-table caption')).toContainText('0.5 added to every cell of');
  await page.selectOption('#dtauni-control', 'none');
  await run(page).click();
  await expect(page.locator('#dtauni-status')).toContainText('Not pooled: Study');
  await expect(page.locator('#dtauni-status')).toHaveClass(/dtauni-refused/);
});

test('Mantel-Haenszel: no tau² column, metafor rma.mh in the script; level changes the interval', async ({ page }) => {
  await page.selectOption('#dtauni-method', 'MH');
  await run(page).click();
  await expect(page.locator('#dtauni-table thead th')).toHaveCount(6);
  await expect(page.locator('#dtauni-r')).toContainText('rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = dc, measure = "OR", correct = FALSE');
  const ci95 = await page.locator('#dtauni-table tbody tr[data-type="posLR"] td').nth(1).textContent();
  await page.fill('#dtauni-level', '0.9');
  await run(page).click();
  await expect(page.locator('#dtauni-table thead')).toContainText('90% CI');
  expect(await page.locator('#dtauni-table tbody tr[data-type="posLR"] td').nth(1).textContent()).not.toBe(ci95);
});

test('the table clears when the data are re-analysed; CSV download; panel fields stay out of autosave', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#dtauni-table')).toHaveCount(1);
  const dl = page.waitForEvent('download');
  await page.locator('#dtauni-csv').click();
  expect((await dl).suggestedFilename()).toBe('dta-univariate-pooling.csv');
  await loadExample(page, 'AuditC');
  await expect(page.locator('#dtauni-table')).toHaveCount(0);
  await expect(page.locator('#dtauni-status')).toHaveText('Not pooled for the current input.');
  await page.fill('#dtauni-corr', '0.25');
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => /dtauni/.test(k) || /dtauni/.test(localStorage.getItem(k) || '')));
  expect(keys).toEqual([]);
});
