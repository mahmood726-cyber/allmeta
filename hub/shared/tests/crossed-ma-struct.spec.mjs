// crossed-ma, panel "Covariance structure between levels" (metafor rma.mv struct=) in the browser:
// what a user sees equals the saved R reference (crossed-ma/validate/struct-reference.json), the page's
// own analysis is untouched, bad input is refused with the line named, results go stale when inputs
// change, and the CSV / R downloads carry the same numbers. The engine is checked on every reference
// case in unit/crossed-ma-struct-r.test.mjs.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../crossed-ma/validate/struct-reference.json', import.meta.url), 'utf8'));
const refCase = id => ref.cases.find(c => c.id === id);
const state = page => page.evaluate(() => window.__almStruct && window.__almStruct.fit);
const near = (a, b, tol) => expect(Math.abs(a - b)).toBeLessThan(tol * Math.max(1, Math.abs(b)));

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/crossed-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  await expect(page.locator('#alm-struct')).toBeVisible();
  return errors;
}
const fit = async page => { await page.locator('#almst-run').click(); };

test('unconverged HCS profile limits are unavailable and warned about on screen and in CSV', async ({ page }) => {
  await open(page);
  // Synthetic adversarial review case 29, also exercised by the Node convergence regression.
  const yi = [.2849,-.2216,-.0977,-.0264,-.5127,-.3449,-.0961,-.3232,-.3254,-.0807,.0143,-.0487,.767,.0032,-.3255,-.1824,.1224,.9593,-.3874,-.5082,.0137,-.3867,-.2304,.7333,-.8822,.1611,-.1554,.3819,.4623,-.1148,.0841,-.1438];
  const vi = [.0137,.0539,.0734,.0774,.0529,.0407,.0626,.0437,.0877,.0619,.0712,.0125,.0246,.0847,.0272,.0118,.0814,.0704,.0822,.0675,.0309,.0449,.087,.0719,.0282,.0659,.0252,.0114,.018,.0747,.0517,.0706];
  await page.locator('#almst-data').fill('trial,outcome,yi,vi\n' + yi.map((y, i) => [Math.floor(i / 4), i % 4, y, vi[i]].join(',')).join('\n'));
  await page.locator('#almst-fixed').selectOption('intercept');
  await page.locator('#almst-struct').selectOption('HCS');
  await fit(page);
  const row = page.locator('#almst-params tbody tr').last();
  await expect(row).toContainText('not available');
  await expect(row).toContainText('limit not reliable');
  await expect(row).not.toContainText('-0.9659');
  const download = page.waitForEvent('download');
  await page.locator('#almst-csv').click();
  const csv = readFileSync(await (await download).path(), 'utf8');
  const rho = csv.split(/\r?\n/).find(line => line.startsWith('correlation,rho,'));
  expect(rho).toContain('limit not reliable');
  expect(rho.split(',')[6]).toBe('');
});

test('sparse UN warns when G is indefinite while preserving the converged fit', async ({ page }) => {
  await open(page);
  await page.locator('#almst-data').fill('trial,outcome,yi,vi\ns1,a,0,.1\ns1,b,.4,.1\ns2,a,1,.1\ns2,c,.7,.1\ns3,b,-.5,.1\ns4,c,.2,.1');
  await page.locator('#almst-fixed').selectOption('intercept');
  await page.locator('#almst-profile').uncheck();
  await fit(page);
  const f = await state(page);
  expect(f.converged).toBe(true);
  expect(f.rho).toEqual([1, 1, 0]);
  await expect(page.locator('#almst-indefinite')).toBeVisible();
  await expect(page.locator('#almst-indefinite')).toContainText('not a possible covariance matrix');
  await expect(page.locator('#almst-indefinite')).toContainText('UN');
  await expect(page.locator('#almst-indefinite')).not.toContainText('correlation is below');
  await expect(page.locator('#almst-G')).toBeVisible();
});

test('the panel starts unfitted with the Berkey data; fitting UN equals R; the analysis above does not change', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#almst-status')).toHaveText('Not fitted for the current input.');
  await expect(page.locator('#almst-csv')).toBeDisabled(); await expect(page.locator('#almst-r')).toBeDisabled();
  const d = ref.sets.berkey1998, rows = (await page.locator('#almst-data').inputValue()).trim().split('\n');
  expect(rows[0]).toBe('trial,outcome,yi,vi'); expect(rows.length).toBe(11);
  expect(rows[1]).toBe([d.outer[0], d.inner[0], d.yi[0], d.vi[0]].join(','));
  const before = await page.locator('#result').innerHTML(), beforeComp = await page.locator('#components').innerHTML();
  await page.locator('#almst-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#almst-status')).toHaveText('Fitted for the current input.');
  const f = await state(page), c = refCase('berkey1998-UN-REML-levels'), m = c.metafor, e = c.exact;
  expect(f.struct).toBe('UN'); expect(f.method).toBe('REML'); expect(f.k).toBe(10); expect(f.converged).toBe(true);
  near(f.logLik, e.logLik, 1e-10); near(f.logLik, m.logLik, 1e-8);
  f.beta.forEach((b, i) => { near(b, e.beta[i], 1e-8); near(b, m.beta[i], 1e-4); near(f.se[i], e.se[i], 1e-8); });
  f.tau2.forEach((t, i) => { near(t, e.tau2[i], 1e-8); near(t, m.tau2[i], 1e-4); });
  near(f.rho[0], e.rho[0], 1e-8); near(f.rho[0], m.rho[0], 1e-4);
  await expect(page.locator('#almst-summary')).toContainText('10 effect sizes in 5 levels of trial, 2 levels of outcome (PD, AL); structure UN, REML');
  await expect(page.locator('#almst-coef tbody tr').nth(0)).toContainText(['PD', m.beta[0].toFixed(4), m.se[0].toFixed(5).slice(0, 6)].join(''));
  await expect(page.locator('#almst-coef tbody tr').nth(1)).toContainText('AL' + m.beta[1].toFixed(4));
  await expect(page.locator('#almst-tests tbody tr')).toHaveCount(3);
  await expect(page.locator('#almst-tests tbody tr').nth(1)).toContainText('All means are zero');
  await expect(page.locator('#almst-tests tbody tr').nth(2)).toContainText('All means are equal');
  near(f.QM.statistic, m.QM, 1e-4); near(f.equal.statistic, m.equal.QM, 1e-4); near(f.QE.statistic, m.QE, 1e-10);
  await expect(page.locator('#almst-params tbody tr')).toHaveCount(3);
  await expect(page.locator('#almst-params tbody tr').nth(2)).toContainText('correlation ρ (PD, AL)' + e.rho[0].toFixed(4));
  await expect(page.locator('#almst-params thead')).toContainText('95% CI (profile likelihood)');
  await expect(page.locator('#almst-G tbody tr')).toHaveCount(2);
  await expect(page.locator('#almst-plot svg .almst-pt')).toHaveCount(2);
  await expect(page.locator('#almst-fit')).toContainText('5 parameters');
  near(f.AIC, m.AIC, 1e-7); near(f.BIC, m.BIC, 1e-7); near(f.AICc, m.AICc, 1e-7);
  await expect(page.locator('#almst-rcode')).toContainText('random = ~ inner | outer, struct = "UN"');
  // the page's own analysis is exactly as before
  expect(await page.locator('#result').innerHTML()).toBe(before);
  expect(await page.locator('#components').innerHTML()).toBe(beforeComp);
  // downloads
  let download = page.waitForEvent('download'); await page.locator('#almst-csv').click();
  let dl = await download; expect(dl.suggestedFilename()).toBe('crossed-ma-structure.csv');
  const csv = readFileSync(await dl.path(), 'utf8');
  expect(csv.startsWith('section,name,estimate,se,statistic,p_value,lower,upper,note\r\n')).toBe(true);
  expect(csv).toContain('mean effect,PD,' + f.beta[0] + ',' + f.se[0] + ',');
  expect(csv).toContain('correlation,"rho (PD, AL)",' + f.rho[0] + ',');
  expect(csv).toContain('fit,logLik,' + f.logLik + ',');
  download = page.waitForEvent('download'); await page.locator('#almst-r').click();
  dl = await download; expect(dl.suggestedFilename()).toBe('crossed-ma-structure.R');
  const r = readFileSync(await dl.path(), 'utf8');
  expect(r).toContain('library(metafor)'); expect(r).toContain('mods = ~ inner - 1, random = ~ inner | outer, struct = "UN"'); expect(r).toContain('method = "REML", test = "z", level = 95)');
  expect(r).toContain('anova(res, X = cbind(-1, diag(1)))');
  expect(errors).toEqual([]);
});

test('time points (Ishak 2007): HAR equals R, the correlation on its boundary is named, all eight structures are compared', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await open(page);
  await page.locator('#almst-compare').check();
  await page.locator('#almst-example').selectOption('ishak');
  await expect(page.locator('#almst-status')).toHaveText('Fitted for the current input.', { timeout: 60000 });
  const f = await state(page), c = refCase('ishak2007-HAR-REML-levels');
  expect(f.struct).toBe('HAR'); expect(f.k).toBe(82); expect(f.outerLevels).toBe(46); expect(f.levels).toEqual(['1', '2', '3', '4']);
  near(f.logLik, c.exact.logLik, 1e-10); expect(f.logLik).toBeGreaterThan(c.metafor.logLik - 1e-9);
  f.tau2.forEach((t, i) => near(t, c.exact.tau2[i], 1e-7));
  expect(f.rho[0]).toBe(1);
  await expect(page.locator('#almst-params tbody tr').nth(4)).toContainText('boundary (the likelihood still rises at 1)');
  await expect(page.locator('#almst-compare-table tbody tr')).toHaveCount(8);
  const comp = await page.evaluate(() => window.__almStruct.comp);
  for (const row of comp) {
    const rc = refCase(`ishak2007-${row.struct}-REML-levels`);
    near(row.logLik, rc.exact.logLik, 1e-9); expect(row.logLik).toBeGreaterThan(rc.metafor.logLik - 1e-9);
    near(row.AIC + 2 * row.logLik, rc.metafor.AIC + 2 * rc.metafor.logLik, 1e-9);
  }
  await expect(page.locator('#almst-compare-table')).toContainText('HAR (shown above)');
  // a common mean and ML, t tests
  await page.locator('#almst-fixed').selectOption('intercept'); await page.locator('#almst-method').selectOption('ML'); await page.locator('#almst-struct').selectOption('CAR'); await page.locator('#almst-compare').uncheck();
  await expect(page.locator('#almst-status')).toContainText('The inputs changed');
  await fit(page);
  const g = await state(page), c2 = refCase('ishak2007-CAR-ML-intercept');
  near(g.logLik, c2.exact.logLik, 1e-10); near(g.beta[0], c2.exact.beta[0], 1e-7);
  await expect(page.locator('#almst-coef tbody tr')).toHaveCount(1);
  await expect(page.locator('#almst-tests tbody tr')).toHaveCount(1);
  await expect(page.locator('#almst-rcode')).toContainText('mods = ~ 1, random = ~ time | outer, struct = "CAR"');
  expect(errors).toEqual([]);
});

test('correlated sampling errors and t tests equal R (vcalc)', async ({ page }) => {
  await open(page);
  await page.locator('#almst-struct').selectOption('CS'); await page.locator('#almst-rhow').fill('0.5');
  await fit(page);
  let f = await state(page), c = refCase('berkey1998-CS-REML-levels-rw0.5');
  near(f.logLik, c.exact.logLik, 1e-10); near(f.tau2[0], c.exact.tau2[0], 1e-7); near(f.rho[0], c.exact.rho[0], 1e-7); near(f.beta[1], c.metafor.beta[1], 1e-4);
  await expect(page.locator('#almst-summary')).toContainText('sampling errors within a study correlated 0.5');
  await expect(page.locator('#almst-rcode')).toContainText('V <- vcalc(vi, cluster = outer, obs = obs, rho = 0.5, data = dat)');
  await page.locator('#almst-rhow').fill('0'); await page.locator('#almst-test').selectOption('t');
  await fit(page);
  f = await state(page); c = refCase('berkey1998-CS-REML-levels-t');
  expect(f.ddf).toBe(8);
  f.pval.forEach((p, i) => near(p, c.metafor.pval[i], 1e-4));
  near(f.QM.statistic, c.metafor.QM, 1e-4); expect(f.QM.df2).toBe(8);
  await expect(page.locator('#almst-coef thead')).toContainText('t');
});

test('bad input is refused with the line or column named; decimal commas are read; results go stale on edits', async ({ page }) => {
  await open(page);
  const data = page.locator('#almst-data'), good = await data.inputValue();
  await data.fill(good.replace(/\n1,AL,[^\n]*/, '\n1,AL,abc,0.003')); await fit(page);
  await expect(page.locator('#almst-issues')).toContainText('line 3: "abc" is not a number (yi)');
  await expect(page.locator('#almst-status')).toHaveText('No result: the input has problems (listed under the data box).');
  await expect(page.locator('#almst-out')).toBeEmpty(); await expect(page.locator('#almst-csv')).toBeDisabled();
  await data.fill(good); await page.locator('#almst-inner').fill('arm'); await fit(page);
  await expect(page.locator('#almst-issues')).toContainText('Kind-of-effect column (inner): there is no column "arm" (columns: trial, outcome)');
  await page.locator('#almst-inner').fill('outcome'); await page.locator('#almst-rhow').fill('1,5'); await fit(page);
  await expect(page.locator('#almst-issues')).toContainText('Correlation between sampling errors: "1,5" is not a number between -1 and 1');
  await page.locator('#almst-rhow').fill('0'); await page.locator('#almst-struct').selectOption('AR'); await fit(page);
  await expect(page.locator('#almst-status')).toContainText('the inner column must hold numbers');
  await page.locator('#almst-struct').selectOption('UN');
  await data.fill(good.replace(/0\.0075/, '0')); await fit(page);
  await expect(page.locator('#almst-issues')).toContainText('line 2: the sampling variance must be greater than 0');
  // semicolons and decimal commas give the same fit as the built-in data
  await data.fill(good); await fit(page);
  const a = await state(page);
  await data.fill(good.split('\n').map(l => l.split(',').map(x => x.replace('.', ',')).join(';')).join('\n')); await fit(page);
  await expect(page.locator('#almst-status')).toHaveText('Fitted for the current input.');
  const b = await state(page);
  expect(b.logLik).toBe(a.logLik); expect(b.beta).toEqual(a.beta);
  await expect(page.locator('#almst-out')).toContainText('read with a decimal comma');
  // stale
  await page.locator('#almst-level').selectOption('0.9');
  await expect(page.locator('#almst-status')).toHaveText('The inputs changed after these results were made. Press Fit this structure.');
  await expect(page.locator('#almst-csv')).toBeDisabled(); await expect(page.locator('#almst-r')).toBeDisabled();
  expect(await state(page)).toBeNull();
  await fit(page);
  await expect(page.locator('#almst-coef caption')).toContainText('90% confidence intervals');
});

test('a level seen in one study only: its variance is held at 0 and the page says so (as metafor)', async ({ page }) => {
  await open(page);
  const d = ref.sets.assink2016;
  await page.locator('#almst-data').fill(['study,deltype,yi,vi'].concat(d.yi.map((y, i) => [d.outer[i], d.inner[i], y, d.vi[i]].join(','))).join('\n'));
  await page.locator('#almst-outer').fill('study'); await page.locator('#almst-inner').fill('deltype'); await page.locator('#almst-struct').selectOption('HCS'); await page.locator('#almst-profile').uncheck();
  await fit(page);
  const f = await state(page), c = refCase('assink2016-HCS-REML-levels');
  near(f.logLik, c.exact.logLik, 1e-10); expect(f.tau2[2]).toBe(0); expect(c.metafor.tau2[2]).toBe(0);
  await expect(page.locator('#almst-params tbody tr').nth(2)).toContainText('held at 0: this level occurs in one study only (as in metafor)');
  await expect(page.locator('#almst-counts tbody tr').nth(2)).toContainText('covert');
  await expect(page.locator('#almst-params thead')).not.toContainText('profile likelihood');
});

test('phone width: the panel does not make the page wider than it is without the panel', async ({ browser }) => {
  const width = async (withPanel) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } }), page = await ctx.newPage();
    if (!withPanel) await page.route('**/struct-panel.js', r => r.abort());
    await page.goto('/crossed-ma/index.html');
    await expect(page.locator('#tbl-main')).toBeVisible();
    if (withPanel) { await page.locator('#almst-compare').check(); await page.locator('#almst-example').selectOption('ishak'); await expect(page.locator('#almst-status')).toHaveText('Fitted for the current input.', { timeout: 60000 }); }
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    const out = withPanel ? await page.evaluate(() => { const lim = document.documentElement.clientWidth; return [...document.querySelectorAll('#alm-struct, #alm-struct > *, #alm-struct .almst-grid > *, #alm-struct select, #alm-struct input, #alm-struct textarea, #alm-struct .tablewrap, #alm-struct svg, #alm-struct pre')].filter(el => el.getBoundingClientRect().right > lim + 0.5).map(el => el.id || el.className || el.tagName); }) : [];
    // Innermost elements past the right edge, with what clips them: a failure then says what widened the page.
    const wide = await page.evaluate(() => { const lim = document.documentElement.clientWidth; const name = el => el.tagName + '#' + el.id + '.' + String(el.className.baseVal ?? el.className); const clipper = el => { for (let a = el.parentElement; a; a = a.parentElement) { if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) return a; } return null; }; const els = [...document.querySelectorAll('body *')]; const past = els.filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > lim + 0.5 && !clipper(el); }); const unclipped = past.filter(el => !past.some(o => o !== el && el.contains(o))).slice(0, 10).map(el => name(el) + ' right ' + Math.round(el.getBoundingClientRect().right) + ' ' + getComputedStyle(el).position); const spill = els.filter(el => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && getComputedStyle(el).overflowX === 'visible' && getComputedStyle(el).display !== 'inline'); const deepest = spill.filter(el => !spill.some(o => o !== el && el.contains(o))).slice(0, 10).map(el => name(el) + ' scroll ' + el.scrollWidth + ' client ' + el.clientWidth); const wraps = [...document.querySelectorAll('.tablewrap')].slice(0, 6).map(el => 'wrap right ' + Math.round(el.getBoundingClientRect().right) + ' client ' + el.clientWidth + ' scroll ' + el.scrollWidth + ' ox ' + getComputedStyle(el).overflowX); return { doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, unclipped, deepest, wraps }; });
    await ctx.close();
    return { w, out, wide };
  };
  test.setTimeout(120000);
  const base = await width(false), panel = await width(true);
  expect(panel.out).toEqual([]);
  expect(panel.w, 'with panel: ' + JSON.stringify(panel.wide) + ' / without: ' + JSON.stringify(base.wide)).toBeLessThanOrEqual(base.w);
});
