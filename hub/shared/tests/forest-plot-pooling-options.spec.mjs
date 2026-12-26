import { test, expect } from '@playwright/test';
// The forest plot's "Pooling options" panel: what a user sees equals the R-validated module
// (unit/b1-forest-pooling-options.test.mjs checks it against meta 8.3 print(metagen)), PM + Hartung-Knapp ad hoc se
// reproduces the page's own pooled row, stale results clear, and the page's plot and stats never change.
test.beforeEach(async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.click('#btn-example');
});

async function open(page) {
  await page.locator('#fpo-panel > summary').click();
  await expect(page.locator('#fpo-run')).toBeVisible();
}

test('keyboard user gets REML with Hartung-Knapp; rows, heterogeneity, weights and R call; the page plot is unchanged', async ({ page }) => {
  const svg = await page.locator('#svg-host').innerHTML();
  const cards = await page.locator('#stats-wrap').innerHTML();
  await open(page);
  await expect(page.locator('#fpo-csv')).toBeDisabled();
  await page.selectOption('#fpo-ci', 'HK');
  await page.locator('#fpo-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#fpo-summary tbody tr')).toHaveCount(3);
  const rows = await page.locator('#fpo-summary tbody tr').allTextContents();
  const expected = await page.evaluate(() => {
    const st = window._almLastStudies();
    const r = AlmForestPooling.analyze(st, { method: 'REML', ci: 'HK', pi: 'V' });
    return { re: r.random.est.toFixed(4) + '[' + r.random.lo.toFixed(4) + '; ' + r.random.hi.toFixed(4) + ']',
      pi: '[' + r.predict.lo.toFixed(4) + '; ' + r.predict.hi.toFixed(4) + ']', k: st.length };
  });
  expect(rows[1]).toContain('Random effects model (HK)' + expected.re);
  expect(rows[2]).toContain('Prediction interval' + expected.pi);
  await expect(page.locator('#fpo-het')).toContainText('I^2 = ');
  await expect(page.locator('#fpo-weights tbody tr')).toHaveCount(expected.k);
  await expect(page.locator('#fpo-r')).toContainText('method.tau = "REML"');
  await expect(page.locator('#fpo-r')).toContainText('method.random.ci = "HK"');
  await expect(page.locator('#fpo-csv')).toBeEnabled();
  const download = page.waitForEvent('download');
  await page.click('#fpo-csv');
  expect((await download).suggestedFilename()).toBe('forest-pooling-options.csv');
  expect(await page.locator('#svg-host').innerHTML()).toBe(svg);
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(cards);
});

test("PM + HK ad hoc se equals the page's RE row and PI; the separate plot draws them; edits clear stale results", async ({ page }) => {
  const svg = await page.locator('#svg-host').innerHTML();
  await open(page);
  await page.selectOption('#fpo-method', 'PM');
  await page.selectOption('#fpo-ci', 'HK-se');
  await page.selectOption('#fpo-pi', 'HK-se');
  await page.check('#fpo-draw');
  await page.click('#fpo-run');
  await expect(page.locator('#fpo-summary tbody tr')).toHaveCount(3);
  const d = await page.evaluate(() => {
    const re = window._almLastRE(), r = AlmForestPooling.analyze(window._almLastStudies(), { method: 'PM', ci: 'HK-se', pi: 'HK-se' });
    return Math.max(Math.abs(re.mu - r.random.est), Math.abs(re.lo - r.random.lo), Math.abs(re.hi - r.random.hi),
      Math.abs(re.piLo - r.predict.lo), Math.abs(re.piHi - r.predict.hi), Math.abs(re.tau2 - r.het.tau2));
  });
  expect(d).toBeLessThan(1e-13);
  // The page's stats card and the panel's row show the same numbers.
  const card = await page.locator('#stats-wrap .stat', { hasText: 'RE (HKSJ)' }).locator('.v').textContent();
  const row = await page.locator('#fpo-summary tbody tr:nth-child(2) td').allTextContents();
  const [m, lo, hi] = card.match(/-?\d+\.\d+/g).map(Number);
  const [rlo, rhi] = row[1].match(/-?\d+\.\d+/g).map(Number);
  expect(Number(row[0]).toFixed(2)).toBe(m.toFixed(2));
  expect(rlo.toFixed(2)).toBe(lo.toFixed(2)); expect(rhi.toFixed(2)).toBe(hi.toFixed(2));
  // Separate plot: the page's renderer with the panel's labels; the page's own plot is untouched.
  await expect(page.locator('#fpo-plot svg')).toHaveCount(1);
  await expect(page.locator('#fpo-plot svg')).toContainText('RE (PM, HK-se)');
  await expect(page.locator('#fpo-svg')).toBeEnabled();
  expect(await page.locator('#svg-host').innerHTML()).toBe(svg);
  expect(await page.locator('[id="fpTitle"]').count()).toBe(1);
  // With the plot's default labels the separate plot is the page's plot exactly.
  const same = await page.evaluate(() => {
    const div = document.createElement('div');
    div.innerHTML = window.__almForestPoolingSvg(window._almLastRE());
    return div.innerHTML === document.querySelector('#svg-host').innerHTML;
  });
  expect(same).toBe(true);
  await page.locator('#f-data').press('End');
  await page.locator('#f-data').type('\nTrial G 2024, -0.2, 0.1');
  await expect(page.locator('#fpo-summary tbody tr')).toHaveCount(0);
  await expect(page.locator('#fpo-plot svg')).toHaveCount(0);
  await expect(page.locator('#fpo-csv')).toBeDisabled();
  await expect(page.locator('#fpo-message')).toContainText('Inputs changed');
  await page.click('#fpo-run');
  await expect(page.locator('#fpo-weights tbody tr')).toHaveCount(7);
  await page.selectOption('#fpo-method', 'DL');
  await expect(page.locator('#fpo-summary tbody tr')).toHaveCount(0);
});

test('fewer than 2 valid studies: refused, nothing shown', async ({ page }) => {
  await page.fill('#f-data', 'Only, 0.1, 0.2');
  await open(page);
  await page.click('#fpo-run');
  await expect(page.locator('#fpo-message')).toContainText('Pooling refused');
  await expect(page.locator('#fpo-summary tbody tr')).toHaveCount(0);
  await expect(page.locator('#fpo-csv')).toBeDisabled();
});

test('the pooled rows are tested against the page\'s Null value, and the R call and CSV say so', async ({ page }) => {
  await open(page);
  await page.click('#fpo-run');
  await expect(page.locator('#fpo-null-note')).toContainText('against 0, the page\'s Null value.');
  await expect(page.locator('#fpo-r')).not.toContainText('null.effect');
  const z0 = await page.locator('#fpo-summary tbody tr').nth(1).locator('td').nth(2).textContent();
  await page.fill('#f-null', '0.3');
  await page.locator('#f-null').dispatchEvent('change');
  await expect(page.locator('#fpo-message')).toHaveText('Inputs changed. Pool again to update the results.');
  await expect(page.locator('#fpo-null-note')).toBeHidden();
  await page.click('#fpo-run');
  const expected = await page.evaluate(() => {
    const r = AlmForestPooling.analyze(window._almLastStudies(), { method: 'REML', ci: 'classic', pi: 'V' });
    return { c: ((r.common.est - 0.3) / r.common.se).toFixed(2), r: ((r.random.est - 0.3) / r.random.se).toFixed(2), est: r.random.est.toFixed(4) };
  });
  const rows = page.locator('#fpo-summary tbody tr');
  await expect(rows.nth(0).locator('td').nth(2)).toHaveText(expected.c);
  await expect(rows.nth(1).locator('td').nth(2)).toHaveText(expected.r);
  await expect(rows.nth(1).locator('td').nth(0)).toHaveText(expected.est);
  expect(expected.r).not.toBe(z0);
  await expect(page.locator('#fpo-null-note')).toContainText('against 0.3, the page\'s Null value (null.effect in the R call).');
  await expect(page.locator('#fpo-r')).toContainText('null.effect = 0.3,');
});
