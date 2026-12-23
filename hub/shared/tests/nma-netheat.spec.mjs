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

test('a drawn plot is cleared when the data are replaced without typing: Load example, Reset, Import JSON', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  const mine = 's1, A, B, 0.5, 0.2\ns2, B, C, 0.2, 0.2\ns3, A, C, 0.9, 0.25\ns4, A, B, 0.1, 0.3';
  const draw = async () => {
    await page.fill('#f-data', mine);
    await page.click('#btn-run');
    await page.click('#nh-run');
    await expect(page.locator('#nh-status')).toHaveText('Net heat plot for 3 design rows (3 designs, common effect).');
    await expect(page.locator('#nh-csv')).toBeEnabled();
  };
  const cleared = async () => {
    await expect(page.locator('#nh-out')).toBeHidden();
    await expect(page.locator('#nh-plot svg')).toHaveCount(0);
    await expect(page.locator('#nh-csv')).toBeDisabled();
    await expect(page.locator('#nh-status')).toHaveText('Inputs changed. Draw the net heat plot again.');
  };
  // state file of the Senn2013 analysis the page starts with in this spec
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-json')]);
  const state = await dl.path();
  await draw();
  await page.click('#btn-example');   // the example picker still says Senn2013: no select event, only the button
  await expect(page.locator('#f-data')).toHaveValue(/Senn2013/);
  await cleared();
  await draw();
  await page.click('#btn-reset');
  await expect(page.locator('#f-data')).toHaveValue('');
  await cleared();
  await draw();
  await page.setInputFiles('#file-import', state);
  await expect(page.locator('#f-data')).toHaveValue(/Senn2013/);
  await cleared();
});

test('no closed loop: the page says there is nothing between designs to test and shows no rounding noise as Q', async ({ page }) => {
  // star network (every study against P). netmeta 3.4-0 decomp.design(): Total 2.41 (4 df, p 0.6615), within designs
  // the same, between designs Q "-0.00", df 0, no p-value; netheat() warns that the network has no loop.
  await page.fill('#f-data', ['S1, P, A, 0.1644, 0.19717456368256844', 'S2, P, A, -0.2966, 0.33503930584753144', 'S3, P, B, -0.6984, 0.3115613203124418', 'S4, P, B, -0.6993, 0.41537986839107166',
    'S5, P, B, -0.8498, 0.3245121458511687', 'S6, P, C, -0.085, 0.4017838551940936', 'S7, P, C, 0.3765, 0.29186468964128714'].join('\n'));
  await page.click('#btn-run');
  await page.click('#nh-run');
  await expect(page.locator('#nh-status')).toHaveText('Design decomposition only (3 designs, common effect).');
  await expect(page.locator('#nh-plot-note')).toHaveText('Net heat plot not available: the network has no loop.');
  const row = (i) => page.locator('#nh-decomp-body tr').nth(i).locator('td');
  await expect(row(0)).toHaveText(['2.406', '4', '0.6615']);
  await expect(row(1)).toHaveText(['2.406', '4', '0.6615']);
  await expect(row(2)).toHaveText(['not applicable', '0', 'not applicable']);
  await expect(page.locator('#nh-decomp-note')).toContainText('Between designs: 0 degrees of freedom. The network has no closed loop of designs, so there is no inconsistency between designs to measure or test');
  // one closed loop of single studies: nothing within designs, and nothing is left between designs once a design is detached
  await page.fill('#f-data', 's1, A, B, 0.5, 0.2\ns2, B, C, 0.2, 0.2\ns3, A, C, 0.9, 0.25');
  await page.click('#btn-run');
  await page.click('#nh-run');
  await expect(row(1)).toHaveText(['not applicable', '0', 'not applicable']);
  await expect(row(2).nth(1)).toHaveText('1');
  await expect(page.locator('#nh-decomp-note')).toContainText('Within designs: 0 degrees of freedom. Every design has a single study');
  for (let i = 0; i < 3; i++) await expect(page.locator('#nh-detach-body tr').nth(i).locator('td')).toHaveText(['not applicable', '0', 'not applicable']);
  await expect(page.locator('#nh-decomp-note')).toContainText('no closed loop is left');
  await expect(page.locator('#nh-out')).not.toContainText(/e-\d\d/);
});

test('table cells are padded, so Q and its degrees of freedom do not read as one number', async ({ page }) => {
  await page.click('#nh-run');
  await expect(page.locator('#nh-out')).toBeVisible();
  for (const sel of ['#nh-decomp-body td', '#nh-detach-body td', '#nh-decomp thead th']) {
    const pad = await page.locator(sel).first().evaluate((e) => { const s = getComputedStyle(e); return [parseFloat(s.paddingLeft), parseFloat(s.paddingRight)]; });
    expect(Math.min(...pad), sel).toBeGreaterThanOrEqual(5);
  }
});
