import { test, expect } from '@playwright/test';
// The nma "Rare events" panel (netmeta::netmetabin, Mantel-Haenszel and non-central hypergeometric). The numbers are
// checked against R in unit/b4-nma-netmetabin-r.test.mjs; here: what a user sees equals the module, the panel does
// not touch the page's own analysis, bad input is refused line by line, and stale output is cleared.
test.beforeEach(async ({ page }) => {
  await page.goto('/nma/index.html');
  await page.selectOption('#f-example', 'Senn2013');
  await page.click('#btn-example');
  await page.click('#btn-run');
  await expect(page.locator('#league-host table')).toBeVisible();
});

test('keyboard user loads the example and runs Mantel-Haenszel; the table equals the module; CSV and R code; page results unchanged', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  const before = await page.evaluate(() => ['league-host', 'het-host', 'sucra-host'].map((id) => document.getElementById(id).innerHTML));
  await expect(page.locator('#nb-out')).toBeHidden();
  await expect(page.locator('#nb-csv')).toBeDisabled();
  await page.locator('#nb-load').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#nb-status')).toContainText('Example loaded: Dong 2013');
  await page.locator('#nb-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#nb-out')).toBeVisible();
  const exp = await page.evaluate(() => {
    const r = AlmNetBin.fit(AlmNetBin.parse(document.getElementById('nb-data').value).arms, { method: 'MH' });
    const f = (x) => Number(x).toPrecision(4);
    return { trts: r.trts, k: r.k, d: r.nDesigns, or1: f(Math.exp(r.TE[1][0])), lo1: f(Math.exp(r.lower[1][0])), Q: f(r.Q), df: r.df, comps: r.comparisons.length, noEv: r.excluded.studiesNoEvents.length };
  });
  await expect(page.locator('#nb-status')).toHaveText(`Mantel-Haenszel network meta-analysis: ${exp.trts.length} treatments, ${exp.k} studies, ${exp.d} designs.`);
  await expect(page.locator('#nb-ref-cap')).toHaveText(`Odds ratios against ${exp.trts[0]} (Mantel-Haenszel, common effect)`);
  await expect(page.locator('#nb-ref-body tr')).toHaveCount(exp.trts.length - 1);
  const first = page.locator('#nb-ref-body tr').first();
  await expect(first.locator('th')).toHaveText(exp.trts[1]);
  await expect(first.locator('td').nth(0)).toHaveText(exp.or1);
  await expect(first.locator('td').nth(1)).toContainText(exp.lo1 + ' to ');
  await expect(page.locator('#nb-comp-body tr')).toHaveCount(exp.comps);
  await expect(page.locator('#nb-q')).toContainText(`Q = ${exp.Q} on ${exp.df} degrees of freedom`);
  expect(exp.noEv).toBeGreaterThan(0);
  await expect(page.locator('#nb-excluded li')).toHaveCount(await page.evaluate(() => { const e = AlmNetBin.last().fit.excluded; return e.studiesNoEvents.length + e.studiesAllEvents.length + e.arms.length + e.designsSingle.length + e.corrected.length + e.treatments.length; }));
  await expect(page.locator('#nb-excluded')).toContainText('has no event in any arm and is left out');
  // another reference re-draws the table
  await page.selectOption('#nb-ref', exp.trts[2]);
  await expect(page.locator('#nb-ref-cap')).toContainText('against ' + exp.trts[2]);
  await page.locator('#nb-out details summary').click();
  await expect(page.locator('#nb-r')).toContainText('netmetabin(p, method = "MH", cc.pooled = FALSE, reference.group = "' + exp.trts[2] + '")');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#nb-csv')]);
  expect(dl.suggestedFilename()).toBe('nma-rare-events.csv');
  const after = await page.evaluate(() => ['league-host', 'het-host', 'sucra-host'].map((id) => document.getElementById(id).innerHTML));
  expect(after).toEqual(before);
  expect(errors).toEqual([]);
});

test('non-central hypergeometric model and the pooled correction; changing method, tick or data clears the result', async ({ page }) => {
  await page.click('#nb-load');
  await page.selectOption('#nb-method', 'NCH');
  await page.click('#nb-run');
  await expect(page.locator('#nb-status')).toContainText('Non-central hypergeometric network meta-analysis');
  await expect(page.locator('#nb-q')).toContainText('has no inconsistency test');
  await expect(page.locator('#nb-method-note')).toContainText('these are at the exact maximum');
  const or = await page.evaluate(() => { const r = AlmNetBin.last().fit; return Number(Math.exp(r.TE[1][0])).toPrecision(4); });
  await expect(page.locator('#nb-ref-body tr').first().locator('td').nth(0)).toHaveText(or);
  await page.check('#nb-cc');
  await expect(page.locator('#nb-out')).toBeHidden();
  await expect(page.locator('#nb-status')).toHaveText('Inputs changed. Analyse the arm counts again.');
  await expect(page.locator('#nb-csv')).toBeDisabled();
  await page.click('#nb-run');
  await expect(page.locator('#nb-out')).toBeVisible();
  await expect(page.locator('#nb-r')).toContainText('method = "NCH", cc.pooled = TRUE');
  await page.selectOption('#nb-method', 'MH');
  await expect(page.locator('#nb-out')).toBeHidden();
  await page.click('#nb-run');
  await expect(page.locator('#nb-out')).toBeVisible();
  await page.locator('#nb-data').press('End'); await page.locator('#nb-data').type(' ');
  await expect(page.locator('#nb-out')).toBeHidden();
});

test('bad lines are listed and nothing is calculated; a network that falls apart is refused with the reason', async ({ page }) => {
  await page.fill('#nb-data', 's1, A, 3, 50\ns1, B, 60, 50\ns2, A, x, 10\ns2, B, 1, 10\ns3, C, 1, 10');
  await page.click('#nb-run');
  await expect(page.locator('#nb-status')).toContainText('Analysis refused: 3 problem(s) in the data');
  await expect(page.locator('#nb-errors li')).toHaveCount(3);
  await expect(page.locator('#nb-errors')).toContainText('Line 2: events and total must be whole numbers with 0 <= events <= total');
  await expect(page.locator('#nb-ref-body tr')).toHaveCount(0);
  await page.fill('#nb-data', '1, A, 3, 50\n1, B, 6, 50\n2, B, 0, 60\n2, C, 5, 60\n3, C, 4, 55\n3, D, 2, 55\n4, C, 7, 65\n4, D, 3, 65');
  await page.click('#nb-run');
  await expect(page.locator('#nb-status')).toContainText('Analysis refused: after arms without events are set aside the network falls into 2 separate parts');
  await expect(page.locator('#nb-excluded')).toContainText('Arm B of design B:C has no events across that design and is left out.');
  await expect(page.locator('#nb-ref-body tr')).toHaveCount(0);
  await expect(page.locator('#nb-csv')).toBeDisabled();
  await page.check('#nb-cc');
  await page.click('#nb-run');
  await expect(page.locator('#nb-status')).toContainText('Mantel-Haenszel network meta-analysis: 4 treatments, 4 studies, 3 designs.');
  await expect(page.locator('#nb-excluded')).toContainText('Design B:C: 0.5 added to events and non-events of every arm');
});
