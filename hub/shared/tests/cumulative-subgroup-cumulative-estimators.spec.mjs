import { test, expect } from '@playwright/test';
// The "Cumulative meta-analysis: any tau squared estimator" panel: what a user sees equals the R-validated module
// (unit/b1-cumsub-cumulative-estimators.test.mjs checks it against meta 8.3 metacum and metafor 4.8 cumul), it reads
// the main input and order as the cumulative view does, and it never changes the cumulative view's own cards.
test.beforeEach(async ({ page }) => {
  await page.goto('/cumulative-subgroup/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.click('#btn-example');
});

async function open(page) {
  await page.locator('#cme-panel > summary').click();
  await expect(page.locator('#cme-run')).toBeVisible();
}

test('keyboard user gets REML with Hartung-Knapp by year; R code for meta and metafor; cards unchanged', async ({ page }) => {
  const cards = await page.locator('#stats-wrap').innerHTML();
  await open(page);
  await expect(page.locator('#cme-csv')).toBeDisabled();
  await page.selectOption('#cme-ci', 'HK');
  await page.locator('#cme-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#cme-steps tbody tr')).toHaveCount(9);
  await expect(page.locator('#cme-message')).toContainText('REML, Hartung-Knapp (t), ordered by year');
  const shown = await page.locator('#cme-steps tbody tr:nth-child(9) td').allTextContents();
  const expected = await page.evaluate(() => {
    const st = window.__almReceiptStudies().map((s) => ({ label: s.label, yi: s.est, vi: s.v, year: s.year }));
    const s = AlmCumulativeEstimators.analyze(st, { method: 'REML', ci: 'HK', order: 'year' }).steps[8];
    return [String(s.k), s.est.toFixed(4), s.se.toFixed(4), s.ci_lo.toFixed(4), s.ci_hi.toFixed(4)];
  });
  expect(shown.slice(0, 5)).toEqual(expected);
  // k = 1: tau^2, I^2 and the prediction interval are not estimable.
  const first = await page.locator('#cme-steps tbody tr:nth-child(1) td').allTextContents();
  expect(first[6]).toBe('n/a'); expect(first[11]).toBe('n/a');
  await expect(page.locator('#cme-r')).toContainText('method.random.ci = "HK"');
  await expect(page.locator('#cme-r')).toContainText('metacum(m, sortvar = year)');
  await expect(page.locator('#cme-r')).toContainText('cumul(res, order = year)');
  await expect(page.locator('#cme-csv')).toBeEnabled();
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(cards);
});

test('PM with Wald equals the cumulative view at every step; main-input edits clear stale results', async ({ page }) => {
  await open(page);
  await page.selectOption('#cme-method', 'PM');
  await page.click('#cme-run');
  await expect(page.locator('#cme-steps tbody tr')).toHaveCount(9);
  const diff = await page.evaluate(() => {
    const st = window.__almReceiptStudies().map((s) => ({ label: s.label, yi: s.est, vi: s.v, year: s.year }));
    const mine = AlmCumulativeEstimators.analyze(st, { method: 'PM', ci: 'classic', order: 'year' }).steps;
    const view = window._almLastCumSub().series;
    let d = 0;
    view.forEach((v, i) => { for (const [a, b] of [['mu', 'est'], ['se', 'se'], ['lo', 'ci_lo'], ['hi', 'ci_hi']]) d = Math.max(d, Math.abs(v[a] - mine[i][b])); if (i) d = Math.max(d, Math.abs(v.tau2 - mine[i].tau2)); });
    return d;
  });
  expect(diff).toBeLessThan(1e-12);
  await page.locator('#f-data').press('End');
  await page.locator('#f-data').type('\nTrial J, -0.2, 0.1, 2024, Low-risk');
  await expect(page.locator('#cme-steps tbody tr')).toHaveCount(0);
  await expect(page.locator('#cme-csv')).toBeDisabled();
  await expect(page.locator('#cme-message')).toContainText('Inputs changed');
  await page.click('#cme-run');
  await expect(page.locator('#cme-steps tbody tr')).toHaveCount(10);
  await page.click('#btn-example');
  await expect(page.locator('#cme-steps tbody tr')).toHaveCount(0);
});

test('CSV download carries full precision; EE with Hartung-Knapp and year order without years are refused', async ({ page }) => {
  await open(page);
  await page.selectOption('#cme-method', 'DL');
  await page.click('#cme-run');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#cme-csv')]);
  const text = await (await dl.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split('\r\n');
  expect(lines[0]).toContain('"step","row","label","year","k","est","se"');
  expect(lines).toHaveLength(10);
  expect(lines[9]).toMatch(/"-0\.\d{12,}"/);
  await page.selectOption('#cme-method', 'EE');
  await page.selectOption('#cme-ci', 'HK');
  await page.click('#cme-run');
  await expect(page.locator('#cme-message')).toContainText('refused: Hartung-Knapp needs a random-effects model');
  await expect(page.locator('#cme-csv')).toBeDisabled();
  await page.fill('#f-data', 'A, -0.2, 0.1\nB, -0.3, 0.12\nC, -0.5, 0.2');
  await page.dispatchEvent('#f-data', 'input');
  await page.selectOption('#cme-ci', 'classic');
  await page.selectOption('#cme-order', 'year');
  await page.click('#cme-run');
  await expect(page.locator('#cme-message')).toContainText('needs a year on every row');
  await expect(page.locator('#cme-steps tbody tr')).toHaveCount(0);
  await page.selectOption('#cme-order', 'view');
  await page.click('#cme-run');
  await expect(page.locator('#cme-message')).toContainText('in entered order');
  await expect(page.locator('#cme-steps tbody tr')).toHaveCount(3);
});
