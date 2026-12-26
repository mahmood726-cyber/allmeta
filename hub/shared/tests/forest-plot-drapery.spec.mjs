import { test, expect } from '@playwright/test';
// The forest plot's "Drapery plot" panel: what a user sees equals the R-validated module
// (unit/b1-forest-drapery-r.test.mjs checks it against meta 8.3 drapery() and metagen()), stale plots clear, and the
// page's own plot and stats never change.
test.beforeEach(async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.click('#btn-example');
});

async function open(page) {
  await page.locator('#fdr-panel > summary').click();
  await expect(page.locator('#fdr-run')).toBeVisible();
}

test('keyboard user draws the default z-value plot: curves, levels, interval table, R call, downloads; the page plot is unchanged', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const svg = await page.locator('#svg-host').innerHTML();
  const cards = await page.locator('#stats-wrap').innerHTML();
  await open(page);
  await expect(page.locator('#fdr-csv')).toBeDisabled();
  await expect(page.locator('#fdr-svg')).toBeDisabled();
  await page.locator('#fdr-run').focus(); await page.keyboard.press('Enter');
  const k = await page.evaluate(() => window._almLastStudies().length);
  await expect(page.locator('#fdr-plot svg path.fdr-study')).toHaveCount(k);
  await expect(page.locator('#fdr-plot svg path.fdr-common')).toHaveCount(1);
  await expect(page.locator('#fdr-plot svg path.fdr-random')).toHaveCount(1);
  await expect(page.locator('#fdr-plot svg path.fdr-predict')).toHaveCount(1);
  await expect(page.locator('#fdr-plot svg')).toContainText('p = 0.001');
  await expect(page.locator('#fdr-plot svg')).toContainText('99.9%-CI');
  await expect(page.locator('#fdr-plot svg')).toContainText('Test statistic');
  await expect(page.locator('#fdr-table thead th')).toHaveCount(7);
  await expect(page.locator('#fdr-table tbody tr')).toHaveCount(3);
  const expected = await page.evaluate(() => {
    const r = AlmForestPooling.analyze(window._almLastStudies(), { method: 'REML', ci: 'classic', pi: 'V' });
    const z = 1.959963984540054;
    return { co: '[' + (r.common.est - z * r.common.se).toFixed(4) + '; ' + (r.common.est + z * r.common.se).toFixed(4) + ']',
      re: '[' + r.random.lo.toFixed(4) + '; ' + r.random.hi.toFixed(4) + ']', pi: '[' + r.predict.lo.toFixed(4) + '; ' + r.predict.hi.toFixed(4) + ']',
      p: r.random.p < 1e-4 ? '< 0.0001' : r.random.p.toFixed(4) };
  });
  const rows = page.locator('#fdr-table tbody tr');
  // columns: curve, estimate, p at null, 90%, 95%, 99%, 99.9%
  await expect(rows.nth(0).locator('td').nth(3)).toHaveText(expected.co);
  await expect(rows.nth(1).locator('td').nth(3)).toHaveText(expected.re);
  await expect(rows.nth(1).locator('td').nth(1)).toHaveText(expected.p);
  await expect(rows.nth(2).locator('td').nth(3)).toHaveText(expected.pi);
  await expect(page.locator('#fdr-key')).toContainText('1 = ');
  await expect(page.locator('#fdr-r')).toContainText('drapery(m, type = "zvalue", labels = "id")');
  await expect(page.locator('#fdr-message')).toContainText('Drawn for ' + k + ' studies');
  let download = page.waitForEvent('download');
  await page.click('#fdr-csv');
  expect((await download).suggestedFilename()).toBe('forest-drapery.csv');
  download = page.waitForEvent('download');
  await page.click('#fdr-svg');
  expect((await download).suggestedFilename()).toBe('forest-drapery.svg');
  expect(await page.locator('#svg-host').innerHTML()).toBe(svg);
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(cards);
  expect(errors).toEqual([]);
});

test('Hartung-Knapp: the t curves give the reported interval at every level, the normal curves (as meta) do not', async ({ page }) => {
  await open(page);
  await page.selectOption('#fdr-type', 'pvalue');
  await page.selectOption('#fdr-ci', 'HK');
  await page.selectOption('#fdr-dist', 'reported');
  await page.click('#fdr-run');
  const expected = await page.evaluate(() => {
    const st = window._almLastStudies(), r = AlmForestPooling.analyze(st, { method: 'REML', ci: 'HK', pi: 'V' });
    const t99 = AlmMaCore._qt(0.995, st.length - 1);
    return { hk95: '[' + r.random.lo.toFixed(4) + '; ' + r.random.hi.toFixed(4) + ']', pi95: '[' + r.predict.lo.toFixed(4) + '; ' + r.predict.hi.toFixed(4) + ']',
      hk99: '[' + (r.random.est - t99 * r.random.se).toFixed(4) + '; ' + (r.random.est + t99 * r.random.se).toFixed(4) + ']', df: st.length - 1 };
  });
  const rows = page.locator('#fdr-table tbody tr');
  // p-value plot: 90%, 95%, 99% (columns 2, 3, 4)
  await expect(page.locator('#fdr-table thead th')).toHaveCount(6);
  await expect(rows.nth(1).locator('th')).toHaveText('Random effects model (t, df = ' + expected.df + ')');
  await expect(rows.nth(1).locator('td').nth(3)).toHaveText(expected.hk95);
  await expect(rows.nth(1).locator('td').nth(4)).toHaveText(expected.hk99);
  await expect(rows.nth(2).locator('td').nth(3)).toHaveText(expected.pi95);
  await expect(page.locator('#fdr-r')).toContainText('from the t distribution');
  await expect(page.locator('#fdr-plot svg')).toContainText('P-value');
  // Changing the option clears the plot; the normal curve is narrower than the reported Hartung-Knapp interval.
  await page.selectOption('#fdr-dist', 'normal');
  await expect(page.locator('#fdr-message')).toHaveText('Inputs changed. Draw again to update the plot.');
  await expect(page.locator('#fdr-plot')).toBeHidden();
  await expect(page.locator('#fdr-csv')).toBeDisabled();
  await page.click('#fdr-run');
  await expect(rows.nth(1).locator('th')).toHaveText('Random effects model');
  await expect(rows.nth(1).locator('td').nth(3)).not.toHaveText(expected.hk95);
  await expect(rows.nth(2).locator('td').nth(3)).toHaveText(expected.pi95);
});

test('surprisal plot without study curves or prediction; editing the data clears the plot; fewer than 2 studies is refused', async ({ page }) => {
  await open(page);
  await page.selectOption('#fdr-type', 'surprisal');
  await page.selectOption('#fdr-pi', 'none');
  await page.uncheck('#fdr-studies');
  await page.click('#fdr-run');
  await expect(page.locator('#fdr-plot svg path.fdr-study')).toHaveCount(0);
  await expect(page.locator('#fdr-plot svg path.fdr-predict')).toHaveCount(0);
  await expect(page.locator('#fdr-table tbody tr')).toHaveCount(2);
  await expect(page.locator('#fdr-key')).toBeHidden();
  await expect(page.locator('#fdr-r')).toContainText('type = "surprisal", study.results = FALSE, prediction = FALSE');
  await expect(page.locator('#fdr-message')).toContainText('no prediction range');
  const data = await page.locator('#f-data').inputValue();
  await page.fill('#f-data', data.split('\n').slice(0, 4).join('\n'));
  await expect(page.locator('#fdr-message')).toHaveText('Inputs changed. Draw again to update the plot.');
  await expect(page.locator('#fdr-plot')).toBeHidden();
  await expect(page.locator('#fdr-table')).toBeHidden();
  await page.fill('#f-data', data.split('\n').slice(0, 1).join('\n'));
  await page.click('#fdr-run');
  await expect(page.locator('#fdr-message')).toContainText('Drapery plot refused');
  await expect(page.locator('#fdr-csv')).toBeDisabled();
});

test('the panel adds nothing until opened and its controls are not autosaved', async ({ page }) => {
  await expect(page.locator('#fdr-run')).toHaveCount(0);
  await open(page);
  await page.selectOption('#fdr-type', 'pvalue');
  await page.click('#fdr-run');
  await expect(page.locator('#fdr-plot svg')).toBeVisible();
  const saved = await page.evaluate(() => Object.keys(localStorage).map((k) => localStorage.getItem(k)).join(' '));
  expect(saved).not.toContain('fdr-');
  await page.reload();
  await expect(page.locator('#fdr-run')).toHaveCount(0);
});
