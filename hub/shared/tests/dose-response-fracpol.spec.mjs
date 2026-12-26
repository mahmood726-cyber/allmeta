/**
 * Fractional polynomial panel of dose-response-ma (fracpol.js, fracpol-panel.js): the panel on the
 * page gives the numbers of the R reference (dose-response-ma/validate/fracpol-reference.json,
 * data set alcohol_cvd = the page's example), reacts to its controls, and does not widen the page.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP = ALM_BASE_URL + '/dose-response-ma/index.html';
const BENIGN = /frame-ancestors|ERR_CONNECTION/;
const REF = JSON.parse(readFileSync(new URL('../../../dose-response-ma/validate/fracpol-reference.json', import.meta.url), 'utf-8'));
const CVD = REF.datasets.find((d) => d.dataset === 'alcohol_cvd');
const rowsText = (d) => d.rows.map((r) => [r.id, r.dose, r.cases, r.n, r.logrr, r.se == null ? '' : r.se, r.type].join(', ')).join('\n');
const exactAic = (d, method) => d.fits.filter((f) => f.ok && f.proc === '1stage' && f.method === method)
  .map((f) => ({ p: f.p, aic: -2 * (f.exact ? Math.max(f.exact.logLik, f.logLik) : f.logLik) + 2 * (f.p.length + (method === 'ml' ? f.p.length * (f.p.length + 1) / 2 : 0)) })).sort((a, b) => a.aic - b.aic);
const label = (p) => (p.length === 1 ? `FP1(${p[0]})` : `FP2(${p[0]}, ${p[1]})`);

async function open(page) {
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(APP, { waitUntil: 'load' });
  await expect(page.locator('#alm-fracpol')).toBeVisible();
  return errs;
}
async function fit(page) { await page.click('#fp-run'); await expect(page.locator('#fp-out')).toBeVisible({ timeout: 60000 }); }

test.describe('dose-response-ma fractional polynomials', () => {
  test.setTimeout(120000);

  test('R data (alcohol_cvd): ranking, chosen curve and predictions equal the R reference', async ({ page }) => {
    const errs = await open(page);
    await page.fill('#f-data', rowsText(CVD));
    await fit(page);
    const ref = exactAic(CVD, 'ml');
    await expect(page.locator('#fp-rank-body tr')).toHaveCount(44);
    await expect(page.locator('#fp-headline')).toContainText(`Lowest AIC: ${label(ref[0].p)} among 44 curves`);
    await expect(page.locator('#fp-headline')).toContainText('(dose + 0.1) / 10');
    const got = await page.evaluate(() => { const L = window._almLastFracPol(); return { ranked: L.search.ranked.map((m) => ({ p: m.powers, aic: m.aic })), coef: L.final.coef, logLik: L.final.logLik, powers: L.final.powers, pred: L.predictions.map((p) => p.logRR) }; });
    const byP = new Map(ref.map((x) => [x.p.join(','), x.aic]));
    for (const m of got.ranked) expect(Math.abs(m.aic - byP.get(m.p.join(',')))).toBeLessThan(2e-6);
    // chosen curve estimated by REML: the exact REML optimum of R
    const f = CVD.fits.find((x) => x.proc === '1stage' && x.method === 'reml' && x.p.join(',') === got.powers.join(','));
    expect(Math.abs(got.logLik - f.exact.logLik)).toBeLessThan(1e-6);
    f.exact.coef.forEach((b, i) => expect(Math.abs(got.coef[i] - b) / Math.sqrt(i === 0 ? f.exact.vcov[0] : f.exact.vcov[2])).toBeLessThan(1e-4));
    await expect(page.locator('#fp-coef tr')).toHaveCount(got.powers.length);
    await expect(page.locator('#fp-pred tr')).toHaveCount(got.pred.length + 1);
    await expect(page.locator('#fp-plot svg')).toBeVisible();
    await expect(page.locator('#fp-tests tr')).toHaveCount(3);
    expect(errs).toEqual([]);
  });

  test('controls: fixed-effect ranking shows p-values; degree and chosen curve are respected', async ({ page }) => {
    const errs = await open(page);
    await page.fill('#f-data', rowsText(CVD));
    await page.selectOption('#fp-rank', 'fixed'); await page.selectOption('#fp-degree', '1'); await page.selectOption('#fp-method', 'fixed');
    await fit(page);
    const ref = exactAic(CVD, 'fixed').filter((x) => x.p.length === 1);
    await expect(page.locator('#fp-rank-body tr')).toHaveCount(8);
    await expect(page.locator('#fp-headline')).toContainText(`Lowest AIC: ${label(ref[0].p)} among 8 curves`);
    await expect(page.locator('#fp-tests tr')).toHaveCount(1); // only FP1 against a straight line
    await expect(page.locator('#fp-tests tr td').last()).not.toHaveText('—');
    await page.selectOption('#fp-degree', 'both');
    await expect(page.locator('#fp-out')).toBeHidden();
    await expect(page.locator('#fp-msg')).toContainText('press Fit fractional polynomials again');
    await page.selectOption('#fp-choice', 'fp1');
    await fit(page);
    await expect(page.locator('#fp-rank-body tr')).toHaveCount(44);
    await expect(page.locator('#fp-headline')).toContainText(`Reported curve: ${label(ref[0].p)}`);
    await expect(page.locator('#fp-tests tr')).toHaveCount(3);
    expect(errs).toEqual([]);
  });

  test('shift and scale: blank follows dosresmeta; a shift that leaves a dose at 0 or below is refused in words', async ({ page }) => {
    const errs = await open(page);
    await fit(page); // the page's example
    await expect(page.locator('#fp-headline')).toContainText('(dose + 0.1) / 10');
    await page.fill('#fp-shift', '1'); await page.fill('#fp-scale', '1');
    await fit(page);
    await expect(page.locator('#fp-headline')).toContainText('(dose + 1) / 1');
    await page.fill('#fp-shift', '0');
    await page.click('#fp-run');
    await expect(page.locator('#fp-msg')).toContainText('must be greater than 0');
    await expect(page.locator('#fp-out')).toBeHidden();
    await page.fill('#fp-shift', '0,5');
    await page.click('#fp-run');
    await expect(page.locator('#fp-msg')).toContainText('Shift');
    await page.fill('#fp-shift', ''); await page.fill('#fp-powers', '1, two');
    await page.click('#fp-run');
    await expect(page.locator('#fp-msg')).toContainText('Powers, entry 2');
    expect(errs).toEqual([]);
  });

  test('editing the study rows withdraws the results; R code and CSV download', async ({ page }) => {
    const errs = await open(page);
    await fit(page);
    await page.click('#fp-rshow');
    await expect(page.locator('#fp-rcode')).toBeVisible();
    await expect(page.locator('#fp-rcode')).toContainText('fracpol(dose, p = p, shift = shift, scale = scale)');
    const [csv] = await Promise.all([page.waitForEvent('download'), page.click('#fp-csv')]);
    expect(csv.suggestedFilename()).toBe('fractional-polynomials.csv');
    const [rdl] = await Promise.all([page.waitForEvent('download'), page.click('#fp-rdl')]);
    expect(rdl.suggestedFilename()).toBe('fractional-polynomials.R');
    await page.locator('#f-data').pressSequentially(' ');
    await expect(page.locator('#fp-out')).toBeHidden();
    expect(await page.evaluate(() => window._almLastFracPol())).toBeNull();
    expect(errs).toEqual([]);
  });

  test('the page analysis and its autosave are untouched by the panel', async ({ page }) => {
    const errs = await open(page);
    await page.click('#btn-run');
    const before = await page.evaluate(() => JSON.stringify(window._almLastDoseResponse()));
    expect(JSON.parse(before).beta.length).toBe(1);
    const stored = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
    await fit(page);
    expect(await page.evaluate(() => JSON.stringify(window._almLastDoseResponse()))).toBe(before);
    expect(await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])))).toBe(stored);
    await expect(page.locator('#coef-body tr')).toHaveCount(1);
    expect(await page.evaluate(() => [...document.querySelectorAll('#alm-fracpol input, #alm-fracpol select')].every((el) => el.hasAttribute('data-alm-noautosave')))).toBe(true);
    expect(errs).toEqual([]);
  });

  test('phone width: the panel with results is no wider than the page without the panel', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const bare = await ctx.newPage();
    await bare.route('**/fracpol-panel.js', (r) => r.abort());
    await bare.goto(APP, { waitUntil: 'load' });
    const base = await bare.evaluate(() => document.documentElement.scrollWidth);
    const page = await ctx.newPage();
    await page.goto(APP, { waitUntil: 'load' });
    await fit(page);
    await page.click('#fp-rshow');
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    const out = await page.evaluate(() => [...document.querySelectorAll('#alm-fracpol, #alm-fracpol > *')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).map((el) => el.id || el.tagName));
    expect(out).toEqual([]);
    expect(w).toBeLessThanOrEqual(base);
    await ctx.close();
  });
});
