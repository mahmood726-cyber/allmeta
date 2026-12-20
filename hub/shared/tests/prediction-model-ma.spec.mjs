// prediction-model-ma page in the browser: the numbers on screen equal metamisc (saved R reference:
// ccalc, oecalc, valmeta), bad input is refused with the line named, decimal commas and NA are read,
// studies that cannot be pooled are listed, results go stale when inputs change, the downloads carry
// the same numbers, and the page does not scroll sideways on a phone.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../prediction-model-ma/validate/valmeta-reference.json', import.meta.url), 'utf8'));
const R = v => (typeof v === 'string' ? NaN : v);
const fit = (set, model, method = 'REML', test_ = 'knha', level = 0.95, key = 'fits') =>
  set[key].find(f => f.model === model && f.method === method && f.test === test_ && f.level === level);
const fmt = x => { const a = Math.abs(x); const d = Math.max(0, 3 - Math.floor(Math.log10(a))); return x.toFixed(d); };
const close = (a, b, tol = 1e-8) => expect(Math.abs(a - b) / Math.max(1, Math.abs(b))).toBeLessThan(tol);

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/prediction-model-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  return errors;
}
const state = page => page.evaluate(() => { const l = window.__almPredictionModel; if (!l) return null; const v = l.result;
  return { est: v.est, ciLb: v.ciLb, ciUb: v.ciUb, piLb: v.piLb, piUb: v.piUb, fit: v.fit, used: v.used, study: v.study, opts: l.opts }; });
async function example(page, value) { await page.locator('#f-example').selectOption(value); await expect(page.locator('#analysis-status')).toBeVisible(); }

test('the built-in example is EuroSCORE II as shipped with metamisc and equals valmeta on load', async ({ page }) => {
  const errors = await open(page);
  const d = ref.cstat.euroscore.data;
  const lines = (await page.locator('#f-data').inputValue()).trim().split('\n');
  expect(lines.length).toBe(24);
  expect(lines[1].split(',').slice(1, 7)).toEqual([d.cstat[0], '', d['cstat.cilb'][0], d['cstat.ciub'][0], d.N[0], d.O[0]].map(String));
  const f = fit(ref.cstat.euroscore, 'normal/logit');
  const main = page.locator('#tbl-main');
  await expect(main.locator('tbody tr').nth(0)).toContainText('Hartung-Knapp');
  await expect(main.locator('tbody tr').nth(0)).toContainText(fmt(f.est));
  await expect(main.locator('tbody tr').nth(0)).toContainText(`${fmt(f.ci_lb)} to ${fmt(f.ci_ub)}`);
  await expect(main.locator('tbody tr').nth(1)).toContainText(`${fmt(f.pi_lb)} to ${fmt(f.pi_ub)}`);
  const s = await state(page);
  close(s.est, f.est); close(s.ciLb, f.ci_lb); close(s.ciUb, f.ci_ub); close(s.piLb, f.pi_lb); close(s.piUb, f.pi_ub); close(s.fit.tau2, f.tau2);
  expect(s.fit.k).toBe(23);
  await expect(page.locator('#het')).toContainText('I² = ' + f.I2.toFixed(1) + '%');
  await expect(page.locator('#plot svg')).toBeVisible();
  await expect(page.locator('#tbl-studies tbody tr')).toHaveCount(23);
  expect(errors).toEqual([]);
});

test('study table names the route of each standard error and equals ccalc', async ({ page }) => {
  await open(page);
  const st = ref.cstat.euroscore.study.find(x => x.model === 'normal/logit' && x.approx === 4 && x.level === 0.95);
  const s = await state(page);
  s.study.forEach((row, i) => { close(row.theta, st.theta[i], 1e-11); close(row.se, st.se[i], 1e-11); expect(row.seSource).toBe(st.se_source[i]); });
  const rows = page.locator('#tbl-studies tbody tr');
  await expect(rows.nth(0)).toContainText('reported interval');
  await expect(rows.nth(3)).toContainText('reported SE');
  const iNewcombe = st.se_source.findIndex(x => /Newcombe/.test(x));
  expect(iNewcombe).toBeGreaterThan(-1);
  await expect(rows.nth(iNewcombe)).toContainText('n and events (Newcombe 4)');
});

test('O:E ratio of EuroSCORE II: log and untransformed scale, DerSimonian-Laird without Hartung-Knapp, 90% level', async ({ page }) => {
  await open(page);
  await example(page, 'euroscore:OE');
  let f = fit(ref.oe.euroscore, 'normal/log');
  let s = await state(page);
  close(s.est, f.est); close(s.ciLb, f.ci_lb); close(s.piUb, f.pi_ub);
  await expect(page.locator('#tbl-main tbody tr').nth(0)).toContainText(fmt(f.est));
  await page.locator('#f-scale').selectOption('identity');
  await page.locator('#f-tau').selectOption('DL');
  await page.locator('#f-hk').uncheck();
  await page.locator('#f-level').selectOption('0.9');
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await page.locator('#btn-run').click();
  f = fit(ref.oe.euroscore, 'normal/identity', 'DL', 'z', 0.9);
  s = await state(page);
  close(s.est, f.est, 1e-10); close(s.ciLb, f.ci_lb, 1e-10); close(s.ciUb, f.ci_ub, 1e-10); close(s.piLb, f.pi_lb, 1e-10); close(s.fit.tau2, f.tau2, 1e-10);
  await expect(page.locator('#tbl-main')).toContainText('90% interval');
});

test('every route to an O:E ratio in one table: sources, unused studies and pooled result equal R', async ({ page }) => {
  await open(page);
  await example(page, 'mixedoe:OE');
  const set = ref.oe.mixed_routes, st = set.study.find(x => x.model === 'normal/log' && x.level === 0.95), f = fit(set, 'normal/log');
  const s = await state(page);
  s.study.forEach((row, i) => { if (!Number.isNaN(R(st.se[i]))) { close(row.theta, st.theta[i], 1e-11); close(row.se, st.se[i], 1e-11); expect(row.source).toBe(st.source[i]); } });
  expect(s.fit.k).toBe(f.k);
  close(s.est, f.est); close(s.ciLb, f.ci_lb); close(s.piLb, f.pi_lb);
  await expect(page.locator('#unused')).toContainText('V7');
  await expect(page.locator('#unused')).toContainText('no standard error can be derived');
  await expect(page.locator('#tbl-studies')).toContainText('Poisson, from O');
  await expect(page.locator('#tbl-studies')).toContainText('E:O');
  // The R script for a table with an E:O column cannot use valmeta (no such argument).
  const r = await page.evaluate(() => window.__almPredictionModelExports.rScript());
  expect(r).toContain('oecalc(');
  expect(r).toContain('EO = eo');
});

test('c from the SD of the linear predictor on the logit scale: corrected standard error, with a note', async ({ page }) => {
  await open(page);
  await example(page, 'mixedc:cstat');
  const set = ref.cstat.mixed_routes, f = fit(set, 'normal/logit', 'REML', 'knha', 0.95), fx = set.fixed.fits.find(x => x.method === 'REML' && x.test === 'knha');
  const s = await state(page);
  close(s.est, fx.est, 1e-6); close(s.ciLb, fx.ci_lb, 1e-6); close(s.piUb, fx.pi_ub, 1e-6);
  expect(Math.abs(s.est - f.est)).toBeGreaterThan(1e-6);          // metamisc as shipped gives another answer
  await expect(page.locator('#sdlp-note')).toContainText('Differs from metamisc 0.4.0');
  await expect(page.locator('#sdlp-note')).toContainText('V11');
  expect(await page.evaluate(() => window.__almPredictionModelExports.rScript())).toContain('restore.c.var.hanley2');
  // Untransformed scale: the package is right, no note, and the page equals it.
  await page.locator('#f-scale').selectOption('identity');
  await page.locator('#btn-run').click();
  await expect(page.locator('#sdlp-note')).toHaveCount(0);
  const fi = fit(set, 'normal/identity'), si = await state(page);
  close(si.est, fi.est, 1e-6); close(si.piLb, fi.pi_lb, 1e-6);
  // Hanley-McNeil instead of Newcombe 4 changes the count-based standard errors.
  await page.locator('#f-approx').selectOption('2');
  await page.locator('#btn-run').click();
  const st2 = set.study.find(x => x.model === 'normal/identity' && x.approx === 2 && x.level === 0.95), s2 = await state(page);
  s2.study.forEach((row, i) => { if (!Number.isNaN(R(st2.se[i]))) close(row.se, st2.se[i], 1e-6); });
  await expect(page.locator('#tbl-studies')).toContainText('n and events (Hanley-McNeil)');
});

test('bad input is refused with the line named; nothing is analysed', async ({ page }) => {
  await open(page);
  const data = page.locator('#f-data');
  await data.fill('study,cstat,cstat_se\nA,0.8,0.02\nB,1.2,0.03\nC,0.7,-0.01\nA,0.75,0.02');
  await page.locator('#btn-run').click();
  const issues = page.locator('#input-issues');
  await expect(issues).toContainText('line 3 (B): the c-statistic must be between 0 and 1 (found 1.2)');
  await expect(issues).toContainText('line 4 (C): the standard error of c must be above 0');
  await expect(issues).toContainText('line 5: the label "A" is used twice (line 2)');
  await expect(page.locator('#tbl-main')).toHaveCount(0);
  await expect(page.locator('#btn-csv')).toBeDisabled();
  expect(await state(page)).toBeNull();
  await data.fill('A,0.8,0.02\nB,0.7,0.03');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('a header row naming the columns is needed');
  await data.fill('study,n,events\nA,100,120\nB,200,20');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('line 2 (A): more events (120) than participants (100)');
  await data.fill('study,oe,oe_se\nA,1.1,0.1\nB,0.9,0.2');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('No c-statistic column');
  await data.fill('study,cstat,cstat_lower\nA,0.8,0.7\nB,0.7,0.6');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('only one confidence limit of c is given');
});

test('decimal commas with semicolons, NA cells and a percentage level are read', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill('study;cstat;cstat_se;cstat_lower;cstat_upper;cstat_level;n;events\nA;0,80;0,02;NA;NA;;NA;NA\nB;0,70;;0,62;0,77;90;;\nC;0,75;NA;NA;NA;NA;500;60\nD;0,78;NA;NA;NA;NA;NA;NA');
  await page.locator('#btn-run').click();
  await expect(page.locator('#tbl-main')).toBeVisible();
  const s = await state(page);
  expect(s.fit.k).toBe(3);
  const z90 = 1.6448536269514722;
  close(s.study[0].se, 0.02 / (0.8 * 0.2), 1e-12);
  close(s.study[1].se, (Math.log(0.77 / 0.23) - Math.log(0.62 / 0.38)) / (2 * z90), 1e-12);
  expect(s.study[2].seSource).toBe('Newcombe (Method 4)');
  await expect(page.locator('#unused')).toContainText('D (no standard error can be derived');
  await expect(page.locator('#result')).toContainText('read with a decimal comma');
  await expect(page.locator('#result')).toContainText('read as a percentage');
});

test('two studies: no prediction interval; common effect: no between-study variance', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill('study,cstat,cstat_se\nA,0.80,0.02\nB,0.70,0.03');
  await page.locator('#btn-run').click();
  await expect(page.locator('#no-pi')).toBeVisible();
  await expect(page.locator('#tbl-main tbody tr')).toHaveCount(1);
  await example(page, 'framingham:cstat');
  await page.locator('#f-tau').selectOption('FE');
  await page.locator('#btn-run').click();
  const f = fit(ref.cstat.framingham, 'normal/logit', 'FE', 'knha'), s = await state(page);
  close(s.est, f.est, 1e-10); close(s.ciLb, f.ci_lb, 1e-10);
  expect(s.fit.test).toBe('z');
  await expect(page.locator('#tbl-main tbody tr')).toHaveCount(1);
  await expect(page.locator('#tbl-main')).toContainText('Common effect');
});

test('downloads carry the numbers on screen and switch off when the inputs change', async ({ page }) => {
  await open(page);
  const s = await state(page);
  const csv = await page.evaluate(() => window.__almPredictionModelExports.csv());
  const lines = csv.trim().split('\r\n');
  expect(lines[0].split(',').slice(0, 5)).toEqual(['section', 'study_or_model', 'estimate', 'lower', 'upper']);
  expect(lines[1].split(',')[2]).toBe(String(s.est));
  expect(lines[2]).toContain('prediction interval');
  expect(lines.length).toBe(3 + 23);
  const r = await page.evaluate(() => window.__almPredictionModelExports.rScript());
  expect(r).toContain('library(metamisc)');
  expect(r).toContain('valmeta(measure = "cstat", cstat = cstat, cstat.se = cstat_se, cstat.cilb = cstat_lower, cstat.ciub = cstat_upper, N = n, O = events,');
  expect(r).toContain('method = "REML", test = "knha"');
  expect(r).toContain('model.cstat = "normal/logit"');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-json').click()]);
  expect(dl.suggestedFilename()).toBe('prediction-model-results.json');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-r').click()]);
  expect(dl2.suggestedFilename()).toBe('prediction-model-metamisc.R');
  await page.locator('#f-level').selectOption('0.99');
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await page.locator('#btn-run').click();
  await expect(page.locator('#btn-csv')).toBeEnabled();
  await expect(page.locator('#analysis-status')).toBeVisible();
});

test('controls have accessible names and the page does not scroll sideways at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  for (const id of ['f-data', 'f-measure', 'f-scale', 'f-tau', 'f-level', 'f-approx', 'f-hk', 'f-example']) {
    expect(await page.locator(`label[for="${id}"]`).count(), id).toBeGreaterThan(0);
  }
  await example(page, 'mixedoe:OE');
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }));
  // Name what sticks out, so a failure on another browser says which control it is.
  const out = await page.evaluate(() => [...document.querySelectorAll('select, input, textarea, button, .tablewrap, svg, .panel, .toolbar, .msg')]
    .filter(el => el.getBoundingClientRect().right > window.innerWidth + 0.5).map(el => el.id || el.className || el.tagName));
  expect(out).toEqual([]);
  const wide = await page.evaluate(() => { const lim = document.documentElement.clientWidth; const name = el => el.tagName + '#' + el.id + '.' + String(el.className.baseVal ?? el.className); const clipper = el => { for (let a = el.parentElement; a; a = a.parentElement) { if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) return a; } return null; }; const els = [...document.querySelectorAll('body *')]; const past = els.filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > lim + 0.5 && !clipper(el); }); const unclipped = past.filter(el => !past.some(o => o !== el && el.contains(o))).slice(0, 10).map(el => name(el) + ' right ' + Math.round(el.getBoundingClientRect().right) + ' ' + getComputedStyle(el).position); const spill = els.filter(el => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && getComputedStyle(el).overflowX === 'visible' && getComputedStyle(el).display !== 'inline'); const deepest = spill.filter(el => !spill.some(o => o !== el && el.contains(o))).slice(0, 10).map(el => name(el) + ' scroll ' + el.scrollWidth + ' client ' + el.clientWidth); const wraps = [...document.querySelectorAll('.tablewrap')].slice(0, 6).map(el => 'wrap right ' + Math.round(el.getBoundingClientRect().right) + ' client ' + el.clientWidth + ' scroll ' + el.scrollWidth + ' ox ' + getComputedStyle(el).overflowX); return { doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, unclipped, deepest, wraps }; });
  expect(w.doc, JSON.stringify(wide)).toBeLessThanOrEqual(w.win);
  await expect(page.locator('#plot svg')).toHaveAttribute('role', 'img');
});

test('an estimate outside its own confidence interval is refused with the line named', async ({ page }) => {
  await open(page);
  const data = page.locator('#f-data'), issues = page.locator('#input-issues');
  await data.fill('study,cstat,cstat_lower,cstat_upper\nA,0.80,0.10,0.20\nB,0.70,0.60,0.78');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('line 2 (A): the c-statistic 0.8 lies outside its own confidence interval (0.1 to 0.2)');
  await expect(page.locator('#tbl-main')).toHaveCount(0);
  expect(await state(page)).toBeNull();
  await page.locator('#f-measure').selectOption('OE');
  await data.fill('study,oe,oe_lower,oe_upper\nA,1.50,0.90,1.10\nB,1.00,0.90,1.10');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('line 2 (A): the O:E ratio 1.5 lies outside its own confidence interval (0.9 to 1.1)');
  expect(await state(page)).toBeNull();
});

test('R script for an E:O file prints a prediction interval only where the page shows one', async ({ page }) => {
  await open(page);
  await example(page, 'mixedoe:OE');
  let r = await page.evaluate(() => window.__almPredictionModelExports.rScript());
  expect(r).toContain('pi.lb = tr(pi[1])');                       // random effects, k >= 3: the page shows one
  await page.locator('#f-tau').selectOption('FE');
  await page.locator('#btn-run').click();
  await expect(page.locator('#tbl-main')).toContainText('Common effect');
  expect((await state(page)).piLb).toBeNaN();
  r = await page.evaluate(() => window.__almPredictionModelExports.rScript());
  expect(r).toContain('oecalc(');
  expect(r).not.toContain('pi.lb');
  expect(r).not.toContain('qt(');
});
