import { test, expect } from '@playwright/test';
// The nma page's displays panel (forest against the reference, rank probabilities, contribution matrix,
// comparison-adjusted funnel): what a user sees equals the R-validated module
// (unit/b4-nma-displays-r.test.mjs checks it against netmeta 3.4), stale displays clear, the page's results never change.
test.beforeEach(async ({ page }) => {
  await page.goto('/nma/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.selectOption('#f-example', 'Senn2013');
  await page.click('#btn-example');
  await page.selectOption('#f-model', 'fe');
  await page.click('#btn-run');
  await expect(page.locator('#league-host table')).toBeVisible();
});

test('keyboard user computes the displays: forest, exact rank probabilities, contributions, funnel, R code and CSV; the page results are unchanged', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const before = await page.evaluate(() => ['svg-host', 'het-host', 'ref-host', 'sucra-host', 'league-host'].map((id) => document.getElementById(id).innerHTML));
  await expect(page.locator('#nd-csv')).toBeDisabled();
  await page.locator('#nd-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#nd-status')).toContainText('Computed for 10 treatments and 28 comparisons (common effect model');
  const exp = await page.evaluate(() => {
    const base = window.__almNmaCompute(document.getElementById('f-data').value, document.getElementById('f-ref').value, { tau: 'DL', randomCi: 'classic' });
    const r = AlmNmaDisplays.analyse(base.rows, { ref: base.ref, model: 'common' });
    return { ref: r.ref, forest: r.forest.rows.map((x) => x.est.toFixed(3) + ' (' + x.lo.toFixed(3) + ' to ' + x.hi.toFixed(3) + ')'),
      rank0: r.rank.rows[0].prob.map((p) => p.toFixed(3)), sucra0: r.rank.rows[0].sucra.toFixed(4), first: r.trts[0],
      c00: (100 * r.contribution.w[0][0]).toFixed(1), crow: r.contribution.rows[0], ccols: r.contribution.cols.length, crows: r.contribution.rows.length,
      egger: r.funnel.tests.egger.statistic.toFixed(4), k: r.funnel.k };
  });
  await expect(page.locator('#nd-forest svg .nd-est')).toHaveCount(9);
  for (const text of exp.forest) await expect(page.locator('#nd-forest svg')).toContainText(text);
  await expect(page.locator('#nd-ranktable tbody tr')).toHaveCount(10);
  const r0 = page.locator('#nd-ranktable tbody tr').first();
  await expect(r0.locator('th')).toHaveText(exp.first);
  await expect(r0.locator('td').first()).toHaveText(exp.rank0[0]);
  await expect(r0.locator('td').nth(10)).toHaveText(exp.sucra0);
  await expect(page.locator('#nd-rank-note')).toContainText('Exact probabilities');
  await expect(page.locator('#nd-rankplot svg .nd-rankbar')).toHaveCount(100);
  await expect(page.locator('#nd-contribtable tbody tr')).toHaveCount(exp.crows);
  await expect(page.locator('#nd-contribtable thead th')).toHaveCount(exp.ccols + 1);
  await expect(page.locator('#nd-contribtable tbody tr').first().locator('th')).toHaveText(exp.crow);
  await expect(page.locator('#nd-contribtable tbody tr').first().locator('td').first()).toHaveText(exp.c00);
  await expect(page.locator('#nd-funnel svg .nd-pt')).toHaveCount(exp.k);
  await expect(page.locator('#nd-tests tbody tr').first().locator('td').first()).toHaveText(exp.egger);
  await expect(page.locator('#nd-r')).toContainText('netcontrib(nm, method = "shortestpath")');
  await expect(page.locator('#nd-r')).toContainText('funnel(nm, order = ord, pooled = "common"');
  const download = page.waitForEvent('download');
  await page.click('#nd-csv');
  expect((await download).suggestedFilename()).toBe('nma-displays.csv');
  const after = await page.evaluate(() => ['svg-host', 'het-host', 'ref-host', 'sucra-host', 'league-host'].map((id) => document.getElementById(id).innerHTML));
  expect(after).toEqual(before);
  expect(errors).toEqual([]);
});

test('random effects, random walk, multivariate normal ranks and a typed funnel order; changing an option clears the displays', async ({ page }) => {
  await page.selectOption('#f-model', 're');
  await page.click('#btn-run');
  await page.selectOption('#nd-contrib', 'randomwalk');
  await page.selectOption('#nd-rank', 'mvn');
  await page.selectOption('#nd-sort', 'pscore');
  await page.fill('#nd-order', 'plac\nmetf\nsulf\nacar\nbenf\nmigl\npiog\nrosi\nsita\nvild');
  await page.click('#nd-run');
  await expect(page.locator('#nd-status')).toContainText('random effects model');
  await expect(page.locator('#nd-forest svg .nd-pi')).toHaveCount(9);
  await expect(page.locator('#nd-rank-note')).toContainText('100000 draws, seed');
  await expect(page.locator('#nd-contrib-note')).toContainText('Random walk method');
  await expect(page.locator('#nd-funnel-key')).toContainText('Order used: plac, metf, sulf');
  const exp = await page.evaluate(() => {
    const base = window.__almNmaCompute(document.getElementById('f-data').value, document.getElementById('f-ref').value, { tau: 'DL', randomCi: 'classic' });
    const order = ['plac', 'metf', 'sulf', 'acar', 'benf', 'migl', 'piog', 'rosi', 'sita', 'vild'];
    const r = AlmNmaDisplays.analyse(base.rows, { ref: base.ref, model: 'random', contribution: 'randomwalk', order, forestSort: 'pscore' });
    return { thompson: r.funnel.tests.thompson.statistic.toFixed(4), best: r.forest.rows[0].treatment, c00: (100 * r.contribution.w[0][0]).toFixed(1) };
  });
  await expect(page.locator('#nd-tests tbody tr').nth(2).locator('td').first()).toHaveText(exp.thompson);
  await expect(page.locator('#nd-contribtable tbody tr').first().locator('td').first()).toHaveText(exp.c00);
  await expect(page.locator('#nd-forest svg text').nth(2)).toHaveText(exp.best);
  await expect(page.locator('#nd-r')).toContainText('netcontrib(nm, method = "randomwalk")');
  await page.selectOption('#nd-contrib', 'shortestpath');
  await expect(page.locator('#nd-status')).toHaveText('Inputs changed. Compute the displays again.');
  await expect(page.locator('#nd-out')).toBeHidden();
  await expect(page.locator('#nd-csv')).toBeDisabled();
});

test('edited data, a bad funnel order and a re-run of the page all keep old displays off the screen', async ({ page }) => {
  await page.click('#nd-run');
  await expect(page.locator('#nd-out')).toBeVisible();
  // editing the page's data (the page re-analyses as you type) clears the displays at once
  const data = await page.locator('#f-data').inputValue();
  const lines = data.split('\n');
  const firstData = lines.findIndex((l) => l.trim() && !l.trim().startsWith('#'));
  await page.locator('#f-data').fill(lines.filter((_, i) => i !== firstData).join('\n'));
  await expect(page.locator('#nd-out')).toBeHidden();
  await expect(page.locator('#nd-status')).toHaveText('Inputs changed. Compute the displays again.');
  await page.click('#nd-run');
  await expect(page.locator('#nd-status')).toContainText('and 27 comparisons');
  await page.locator('#f-data').fill(data);
  await page.fill('#nd-order', 'plac, metf');
  await page.click('#nd-run');
  await expect(page.locator('#nd-status')).toContainText('Displays refused: The order must list');
  await expect(page.locator('#nd-out')).toBeHidden();
  await page.fill('#nd-order', '');
  await page.click('#nd-run');
  await expect(page.locator('#nd-out')).toBeVisible();
  await page.click('#btn-run');
  await expect(page.locator('#nd-out')).toBeHidden();
});

test('the 22-treatment network: random walk contributions (R needs hours) finish and every row adds to 100', async ({ page }) => {
  await page.selectOption('#f-example', 'Linde2016');
  await page.click('#btn-example');
  await page.click('#btn-run');
  await page.selectOption('#nd-contrib', 'randomwalk');
  await page.click('#nd-run');
  await expect(page.locator('#nd-status')).toContainText('Computed for 22 treatments', { timeout: 30000 });
  await expect(page.locator('#nd-contribtable tbody tr')).toHaveCount(231);
  const sums = await page.evaluate(() => Array.from(document.querySelectorAll('#nd-contribtable tbody tr')).map((tr) => Array.from(tr.querySelectorAll('td')).reduce((s, td) => s + Number(td.textContent), 0)));
  for (const s of sums) expect(Math.abs(s - 100)).toBeLessThan(1.5);
});
