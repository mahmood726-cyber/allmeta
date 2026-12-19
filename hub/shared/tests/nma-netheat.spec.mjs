import { test, expect } from '@playwright/test';
// The nma "Net heat plot and design decomposition" panel (netmeta::netheat, decomp.design). The numbers are checked
// against R in unit/b4-nma-netheat-r.test.mjs; here: what a user sees equals the module, the page results do not
// change, a network without enough designs is refused with the reason, and stale output is cleared.
test.beforeEach(async ({ page }) => {
  await page.goto('/nma/index.html');
  await page.selectOption('#f-example', 'Senn2013');
  await page.click('#btn-example');
  await page.click('#btn-run');
  await expect(page.locator('#league-host table')).toBeVisible();
});

test('keyboard user draws the net heat plot; values equal the module and the page results are unchanged', async ({ page }) => {
  const before = await page.locator('#league-host').innerHTML();
  await expect(page.locator('#nh-out')).toBeHidden();
  await expect(page.locator('#nh-csv')).toBeDisabled();
  await page.locator('#nh-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#nh-out')).toBeVisible();
  const exp = await page.evaluate(() => {
    const base = window.__almNmaCompute(document.getElementById('f-data').value, document.getElementById('f-ref').value, { tau: 'DL', randomCi: 'classic' });
    const trts = [...new Set(base.rows.flatMap((r) => [r.t1, r.t2]))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const h = AlmNetHeat.heat(base.rows, trts, {});
    return { m: h.cells.length, nd: h.nDesigns, between: Number(h.decomp.between.Q).toPrecision(4), df: String(h.decomp.between.df), first: h.labels[0], detach: h.detach.length, dropped: h.dropped.length };
  });
  await expect(page.locator('#nh-status')).toHaveText(`Net heat plot for ${exp.m} design rows (${exp.nd} designs, common effect).`);
  await expect(page.locator('#nh-plot svg .nh-cell')).toHaveCount(exp.m * exp.m);
  await expect(page.locator('#nh-decomp-body tr')).toHaveCount(3);
  await expect(page.locator('#nh-decomp-body tr').nth(2).locator('td').nth(0)).toHaveText(exp.between);
  await expect(page.locator('#nh-decomp-body tr').nth(2).locator('td').nth(1)).toHaveText(exp.df);
  await expect(page.locator('#nh-detach-body tr')).toHaveCount(exp.detach);
  await expect(page.locator('#nh-plot svg text').first()).toHaveText(exp.first);
  expect(exp.dropped).toBeGreaterThan(0);
  await expect(page.locator('#nh-plot-note')).toContainText('cannot be detached without disconnecting the network');
  await expect(page.locator('#nh-detach-body')).toContainText('not estimable');
  await page.locator('#nh-out details summary').click();
  await expect(page.locator('#nh-r')).toContainText('netheat(nm, random = FALSE)');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#nh-csv')]);
  expect(dl.suggestedFilename()).toBe('nma-net-heat.csv');
  expect(await page.locator('#league-host').innerHTML()).toBe(before);
});

test('random effects use the within-design tau and say so; changing the model or the data clears the plot', async ({ page }) => {
  await page.selectOption('#nh-model', 'random');
  await page.click('#nh-run');
  await expect(page.locator('#nh-status')).toContainText('random effects');
  const tau = await page.evaluate(() => Number(AlmNetHeat.last().tau).toPrecision(4));
  await expect(page.locator('#nh-plot-note')).toContainText('τ within designs = ' + tau);
  await expect(page.locator('#nh-plot-note')).toContainText('this is not the τ of the network model above');
  await page.selectOption('#nh-model', 'common');
  await expect(page.locator('#nh-out')).toBeHidden();
  await expect(page.locator('#nh-status')).toHaveText('Inputs changed. Draw the net heat plot again.');
  await expect(page.locator('#nh-csv')).toBeDisabled();
  await page.click('#nh-run');
  await expect(page.locator('#nh-out')).toBeVisible();
  await page.locator('#f-data').press('End'); await page.locator('#f-data').type('\n');
  await expect(page.locator('#nh-out')).toBeHidden();
});

test('a network with two designs gets the decomposition and a plain reason instead of a plot', async ({ page }) => {
  await page.fill('#f-data', 's1, A, B, 0.5, 0.2\ns2, A, B, 0.3, 0.25\ns3, B, C, 0.2, 0.2\ns4, B, C, 0.1, 0.3');
  await page.click('#btn-run');
  await page.click('#nh-run');
  await expect(page.locator('#nh-status')).toHaveText('Design decomposition only (2 designs, common effect).');
  await expect(page.locator('#nh-plot svg')).toHaveCount(0);
  await expect(page.locator('#nh-plot-note')).toHaveText('Net heat plot not available: the network has only 2 designs.');
  await expect(page.locator('#nh-decomp-body tr')).toHaveCount(3);
});
