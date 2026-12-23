import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
// The "Full Bayesian network meta-analysis by MCMC" panel of the bayesian-nma page (the models of R's gemtc).
// The sampler is checked against gemtc, R's log density and an exact calculation in
// unit/b10-bayesian-nma-mcmc-r.test.mjs; here: what a user sees equals the module run with the same seed, results
// are near gemtc's shipped reference, the panel does not touch the page's own quick analysis, the page's contrasts
// can be copied in and give the page's (netmeta-checked) common-effect answer, bad input is refused line by line,
// and stale or unfinished output is never shown.
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const REF = JSON.parse(readFileSync(new URL('../../../bayesian-nma/validate/gemtc-reference.json', import.meta.url), 'utf-8'));
const done = (page) => expect(page.locator('#mc-status')).toContainText(/^Done in /, { timeout: 120_000 });
async function setNum(page, id, v) { await page.fill(id, String(v)); await page.dispatchEvent(id, 'change'); }

test.beforeEach(async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/bayesian-nma/index.html');
  await page.click('#btn-run');
  await expect(page.locator('#eff-body tr').first()).toBeVisible();
  await expect(page.locator('#mc-run')).toBeVisible();
});

test('keyboard user loads the smoking example and runs the chains; tables equal the module; near gemtc; CSV and R code; quick analysis unchanged', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  const before = await page.evaluate(() => ['eff-body', 'sucra'].map((id) => document.getElementById(id).innerHTML));
  await expect(page.locator('#mc-out')).toBeHidden();
  await expect(page.locator('#mc-csv')).toBeDisabled();
  await expect(page.locator('#mc-stop')).toBeDisabled();
  await page.locator('#mc-load').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mc-status')).toContainText('Example loaded: Smoking cessation');
  await expect(page.locator('#mc-cols')).toHaveText('study, treatment, responders, sample size');
  await expect(page.locator('#mc-ref option')).toHaveCount(5);
  await setNum(page, '#mc-adapt', 2000); await setNum(page, '#mc-iter', 6000); await setNum(page, '#mc-seed', 42);
  await page.locator('#mc-run').focus(); await page.keyboard.press('Enter');
  await done(page);
  await expect(page.locator('#mc-status')).toContainText('4 treatments, 24 studies, 4 chains, 24000 draws kept.');
  await expect(page.locator('#mc-out')).toBeVisible();
  await expect(page.locator('#mc-progress')).toBeHidden();
  const exp = await page.evaluate(() => {
    const r = AlmBnmaPanel.analyse(document.getElementById('mc-data').value, 'binom', { nChain: 4, nAdapt: 2000, nIter: 6000, thin: 1, seed: 42, direction: 'high' });
    const f = (x, d = 3) => x.toFixed(d), top = r.ranking.slice().sort((a, b) => b.sucra - a.sucra)[0];
    return { rows: r.vsRef.map((c) => [c.t2 + ' vs A', f(c.mean), f(c.sd), f(c.median), f(c.q025) + ' to ' + f(c.q975), f(Math.exp(c.median)) + ' (' + f(Math.exp(c.q025)) + ' to ' + f(Math.exp(c.q975)) + ')', f(c.mcse, 4), String(Math.round(c.ess)), f(c.rhat)]),
      sd: [f(r.sd.mean), f(r.sd.sd)], top: [top.treatment, f(top.sucra), f(top.pBest)], dic: f(r.dic.DIC, 2), means: r.vsRef.map((c) => c.mean), sdMean: r.sd.mean, mcse: r.vsRef.map((c) => c.mcse), csv: AlmBnmaPanel.toCSV(r), rhat: r.maxRhat };
  });
  await expect(page.locator('#mc-eff-cap')).toHaveText('Random-effects consistency model: log odds ratio of each treatment against A (posterior)');
  await expect(page.locator('#mc-eff-body tr')).toHaveCount(4);
  for (let i = 0; i < 3; i++) expect(await page.locator('#mc-eff-body tr').nth(i).locator('th,td').allTextContents()).toEqual(exp.rows[i]);
  const sdRow = await page.locator('#mc-eff-body tr').nth(3).locator('th,td').allTextContents();
  expect(sdRow[0]).toBe('Heterogeneity SD (sd.d)'); expect(sdRow.slice(1, 3)).toEqual(exp.sd);
  expect(await page.locator('#mc-rank-body tr').first().locator('th,td').allTextContents().then((c) => c.slice(0, 3))).toEqual(exp.top);
  await expect(page.locator('#mc-rank-head th')).toHaveCount(8);
  await expect(page.locator('#mc-fit')).toContainText('DIC ' + exp.dic + '.');
  await expect(page.locator('#mc-fit')).toContainText('on 50 data points');
  await expect(page.locator('#mc-model-note')).toContainText('heterogeneity SD uniform from 0 to 3.523');
  await expect(page.locator('#mc-warnings')).toBeHidden();
  expect(exp.rhat).toBeLessThan(1.02);
  // gemtc's shipped reference for this network (Lu and Ades smoking): d.A.B, d.A.C, d.A.D, sd.d
  const g = REF.summaries['luades-smoking'];
  for (let i = 0; i < 3; i++) expect(Math.abs(exp.means[i] - g.statistics[i][0])).toBeLessThan(4.5 * Math.hypot(exp.mcse[i], g.statistics[i][3]));
  expect(Math.abs(exp.sdMean - g.statistics[3][0])).toBeLessThan(0.03);
  // CSV
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#mc-csv')]);
  expect(dl.suggestedFilename()).toBe('bayesian-nma-mcmc.csv');
  expect(readFileSync(await dl.path(), 'utf-8')).toBe(exp.csv);
  // R code
  await page.locator('#alm-mcmc details summary').click();
  await expect(page.locator('#mc-r')).toContainText('mtc.network(data.ab = dat)');
  await expect(page.locator('#mc-r')).toContainText('likelihood = "binom", link = "logit", linearModel = "random", n.chain = 4');
  await expect(page.locator('#mc-r')).toContainText('n.adapt = 2000, n.iter = 6000, thin = 1');
  // the quick analysis above is untouched
  expect(await page.evaluate(() => ['eff-body', 'sucra'].map((id) => document.getElementById(id).innerHTML))).toEqual(before);
  // a changed input clears the output instead of leaving stale numbers
  await page.selectOption('#mc-linear', 'fixed');
  await expect(page.locator('#mc-out')).toBeHidden();
  await expect(page.locator('#mc-csv')).toBeDisabled();
  await expect(page.locator('#mc-status')).toHaveText('Inputs changed. Run the MCMC again.');
  expect(errors).toEqual([]);
});

test('the page\'s own contrasts copied into the panel: fixed-effect MCMC gives the page\'s common-effect estimates and standard errors', async ({ page }) => {
  // consistent network, DerSimonian-Laird tau2 = 0, so the quick analysis is the common-effect fit that
  // bayesian-nma-parity.spec.mjs checks against netmeta
  const fixture = ['A, B, 0.20, 0.10', 'A, B, 0.35, 0.12', 'A, B, 0.28, 0.09', 'A, C, 0.50, 0.11', 'A, C, 0.42, 0.13', 'B, C, 0.18, 0.10', 'B, C, 0.25, 0.14'].join('\n');
  await page.fill('#src', fixture); await page.fill('#ref', 'A'); await page.selectOption('#direction', 'positive'); await page.click('#btn-run');
  const quick = await page.locator('#eff-body tr').evaluateAll((rows) => rows.map((r) => Array.from(r.cells).map((c) => c.textContent.trim())));
  expect(quick.length).toBe(2);
  await page.click('#mc-from-page');
  await expect(page.locator('#mc-status')).toContainText('Contrasts copied: each line is taken as its own two-arm study.');
  await expect(page.locator('#mc-kind')).toHaveValue('contrast');
  await expect(page.locator('#mc-ref')).toHaveValue('A');
  await expect(page.locator('#mc-direction')).toHaveValue('high');
  expect((await page.inputValue('#mc-data')).split('\n').slice(0, 2)).toEqual(['row1, B, NA, NA', 'row1, A, 0.2, 0.1']);
  await page.selectOption('#mc-linear', 'fixed'); await setNum(page, '#mc-adapt', 1000); await setNum(page, '#mc-iter', 10000);
  await page.click('#mc-run'); await done(page);
  await expect(page.locator('#mc-eff-cap')).toHaveText('Fixed-effect consistency model: difference of each treatment against A (posterior)');
  await expect(page.locator('#mc-eff-body tr')).toHaveCount(2);
  await expect(page.locator('#mc-ratio-head')).toBeHidden();
  const last = await page.evaluate(() => AlmBnmaPanel._last().rep.vsRef.map((c) => ({ t: c.t2, mean: c.mean, sd: c.sd, mcse: c.mcse })));
  for (const row of quick) {
    const name = row[0].replace(/\s*vs.*$/i, '').trim(), est = parseFloat(row[1]), se = parseFloat(row[2]);
    const c = last.find((x) => x.t === name) || last.find((x) => row[0].includes(x.t));
    expect(c, 'row ' + row[0]).toBeTruthy();
    // the page's contrast "A, B, effect" is A against B, and its table gives each treatment against the reference
    expect(Math.abs(c.mean - est)).toBeLessThan(4.5 * c.mcse + 0.0006);
    expect(Math.abs(c.sd / se - 1)).toBeLessThan(0.04);
  }
});

test('bad lines are listed and nothing is run; a split network and a bad setting are refused with the reason', async ({ page }) => {
  await page.fill('#mc-data', 's1, A, 3, 10\ns1, B, 12, 10\ns2, A, 1, 10\ns2, B, x, 10\ns3, A, 1, 20');
  await page.click('#mc-run');
  await expect(page.locator('#mc-status')).toHaveText('Not run: 3 problems in the data.');
  await expect(page.locator('#mc-errors li')).toHaveCount(3);
  await expect(page.locator('#mc-errors li').first()).toContainText('Line 2: responders and sample size must be whole numbers');
  await expect(page.locator('#mc-errors li').last()).toContainText('Study s3 has one arm only');
  await expect(page.locator('#mc-out')).toBeHidden();
  await page.fill('#mc-data', 's1, A, 3, 10\ns1, B, 5, 10\ns2, C, 1, 10\ns2, D, 4, 10');
  await page.click('#mc-run');
  await expect(page.locator('#mc-errors li')).toHaveText(['The network is not connected: it falls into 2 separate parts.']);
  await expect(page.locator('#mc-out')).toBeHidden();
  await page.fill('#mc-data', 's1, A, 3, 10\ns1, B, 5, 10\ns2, A, 1, 10\ns2, B, 4, 10');
  await setNum(page, '#mc-chains', 0);
  await page.click('#mc-run');
  await expect(page.locator('#mc-errors li')).toHaveText(['Chains must be a whole number from 1 to 8.']);
  await setNum(page, '#mc-chains', 1); await setNum(page, '#mc-adapt', 200); await setNum(page, '#mc-iter', 300);
  await page.click('#mc-run'); await done(page);
  await expect(page.locator('#mc-status')).toContainText('Read the warning below.');
  await expect(page.locator('#mc-warnings li').first()).toContainText('One chain only');
});

test('Poisson and normal examples run; stopping a run shows nothing; reference and ranking direction are honoured', async ({ page }) => {
  await page.selectOption('#mc-example', 'dietfat'); await page.click('#mc-load');
  await expect(page.locator('#mc-kind')).toHaveValue('poisson');
  await expect(page.locator('#mc-direction')).toHaveValue('low');
  await setNum(page, '#mc-adapt', 1000); await setNum(page, '#mc-iter', 4000);
  await page.click('#mc-run'); await done(page);
  await expect(page.locator('#mc-eff-cap')).toContainText('log rate ratio of each treatment against control');
  await expect(page.locator('#mc-ratio-head')).toHaveText('Rate ratio (95% CrI)');
  const g = REF.summaries['dietfat.re'].statistics[0][0];
  expect(Math.abs(await page.evaluate(() => AlmBnmaPanel._last().rep.vsRef[0].mean) - g)).toBeLessThan(0.02);
  await expect(page.locator('#mc-model-note')).toContainText('baseline rates Gamma(0.001, 0.001)');
  // normal arm data with standard deviations and sample sizes; reference D; lower is better
  await page.selectOption('#mc-example', 'parkinson'); await page.click('#mc-load');
  await expect(page.locator('#mc-out')).toBeHidden();
  await page.selectOption('#mc-ref', 'D');
  await setNum(page, '#mc-iter', 8000);
  await page.click('#mc-run'); await done(page);
  await expect(page.locator('#mc-eff-body tr')).toHaveCount(5);
  await expect(page.locator('#mc-eff-body tr').first().locator('th')).toHaveText('A vs D');
  const pk = await page.evaluate(() => { const r = AlmBnmaPanel._last().rep; return { m: r.vsRef.map((c) => [c.name, c.mean, c.mcse]), best: r.ranking.slice().sort((a, b) => b.sucra - a.sucra)[0].treatment, lowest: r.vsRef.slice().sort((a, b) => a.mean - b.mean)[0].t2 }; });
  for (const [name, mean, mcse] of pk.m) expect(Math.abs(mean - REF.exact.parkinson.rel[name].mean)).toBeLessThan(4.5 * mcse);
  expect(pk.best).toBe(pk.lowest);
  await expect(page.locator('#mc-rank-cap')).toContainText('lower values are better');
  // stop a long run: nothing from it is shown, and the run button comes back
  await setNum(page, '#mc-iter', 4000000);
  await page.click('#mc-run');
  await expect(page.locator('#mc-status')).toContainText('Running: chain 1 of 4');
  await expect(page.locator('#mc-run')).toBeDisabled();
  await page.click('#mc-stop');
  await expect(page.locator('#mc-status')).toHaveText('Stopped. Nothing is shown from an unfinished run.');
  await expect(page.locator('#mc-out')).toBeHidden();
  await expect(page.locator('#mc-run')).toBeEnabled();
  await expect(page.locator('#mc-stop')).toBeDisabled();
});
