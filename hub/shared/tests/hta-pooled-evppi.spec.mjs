/**
 * HTA page, section "Evidence to model": the value of information of the POOLED EFFECT alone (EVPPI), from the draws of the probabilistic run.
 * The numbers on the page are compared with (a) hand calculations made here from the page's own draws: EVPI, the block estimator, and the spline
 * regression solved by normal equations with a different basis, and (b) R (a natural-spline lm and voi::evpi / voi::evppi(so)) when R is on this machine.
 * The engine is compared with R and voi in unit/hta-pooled-evppi-r-validation.test.mjs.
 */
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
function watch(page) { const errs = []; page.on('pageerror', (e) => errs.push(e.message)); return errs; }
const run = (page) => page.locator('#pm-run').dispatchEvent('click');
async function open(page) {
  await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await page.goto(BASE + '/HTA/index.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!window.HtaPooledModelUI && !!window.PooledEvppi)).toBe(true);
  await page.click('#btn-demo'); await page.locator('.nav-item[data-section="pooled-model"]').click();
  await expect(page.locator('#section-pooled-model')).toBeVisible();
}
const q7 = (s, p) => { const h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return s[lo] + (h - lo) * (s[hi] - s[lo]); };
// a second implementation: normal equations (Gauss-Jordan with pivoting) on a truncated-power natural spline basis over the unscaled effect
function handRegression(theta, y, df) {
  const n = theta.length, s = [...theta].sort((a, b) => a - b), t = []; for (let k = 0; k <= df; k++) t.push(q7(s, k / df));
  const K = t.length, p3 = (v) => (v > 0 ? v ** 3 : 0), sc = (t[K - 1] - t[0]);
  const row = (x) => { const r = [1, (x - t[0]) / sc]; for (let j = 0; j < K - 2; j++) r.push((p3((x - t[j]) / sc) - p3((x - t[K - 2]) / sc) * (t[K - 1] - t[j]) / (t[K - 1] - t[K - 2]) + p3((x - t[K - 1]) / sc) * (t[K - 2] - t[j]) / (t[K - 1] - t[K - 2])) / 1); return r; };
  const X = theta.map(row), p = X[0].length, M = Array.from({ length: p }, () => new Array(p + 1).fill(0));
  for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) { for (let b = 0; b < p; b++) M[a][b] += X[i][a] * X[i][b]; M[a][p] += X[i][a] * y[i]; }
  for (let c = 0; c < p; c++) { let piv = c; for (let r = c + 1; r < p; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r; [M[c], M[piv]] = [M[piv], M[c]]; const d = M[c][c]; for (let j = c; j <= p; j++) M[c][j] /= d; for (let r = 0; r < p; r++) if (r !== c) { const f = M[r][c]; for (let j = c; j <= p; j++) M[r][j] -= f * M[c][j]; } }
  const beta = M.map(r => r[p]); return X.map(r => r.reduce((a, v, i) => a + v * beta[i], 0));
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, maxPos = (a) => a.reduce((x, y) => x + (y > 0 ? y : 0), 0) / a.length;

test('EVPPI of the pooled effect (Markov): page numbers equal hand calculations from the page draws and R, the note states the limits, the hand-off keeps its fields', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.selectOption('#pm-measure', 'HR'); await page.selectOption('#pm-counting', 'beginning'); await page.fill('#pm-horizon', '10'); await page.fill('#pm-iter', '2000');
  await expect(page.locator('#pm-evppi-box')).toBeHidden();
  await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-evppi-box')).toBeVisible(); await expect(page.locator('#pm-evppi-rows tr')).toHaveCount(10);
  const got = await page.evaluate(() => { const l = window.HtaPooledModelUI.last(); return { theta: l.prob.draws.map(d => d.logEffect), dC: l.prob.dC, dQ: l.prob.dQ, wtp: l.prob.ceac.map(c => c.wtp), evpiPage: l.prob.evpi.map(e => e.evpi) }; });
  expect(got.theta).toHaveLength(2000);
  const rows = await page.locator('#pm-evppi-rows tr').evaluateAll(trs => trs.map(tr => Array.from(tr.querySelectorAll('td')).map(td => td.textContent)));
  const num = (t) => Number(t.replace(/[^0-9.\-]/g, ''));
  const file = path.join(os.tmpdir(), 'evppi-' + process.pid + '.json'); fs.writeFileSync(file, JSON.stringify(got));
  const rs = spawnSync('Rscript', ['--version'], { encoding: 'utf8' }); let R = null;
  if (!rs.error) {
    const script = path.join(os.tmpdir(), 'evppi-' + process.pid + '.R');
    fs.writeFileSync(script, `d <- jsonlite::fromJSON(commandArgs(TRUE)[1]); out <- lapply(d$wtp, function(w){ y <- w*d$dQ - d$dC; f <- fitted(lm(y ~ splines::ns(d$theta, df = 5))); c(evpi = mean(pmax(y,0)) - max(mean(y),0), evppi = mean(pmax(f,0)) - max(mean(f),0)) }); cat(jsonlite::toJSON(do.call(rbind, out), digits = NA))\n`);
    const o = spawnSync('Rscript', [script, file], { encoding: 'utf8' }); fs.unlinkSync(script); expect(o.status, o.stderr).toBe(0); R = JSON.parse(o.stdout);
  }
  fs.unlinkSync(file);
  let checkedPositive = 0;
  got.wtp.forEach((w, i) => {
    const y = got.dQ.map((q, k) => w * q - got.dC[k]), evpi = maxPos(y) - Math.max(mean(y), 0), f = handRegression(got.theta, y, 5), evppi = maxPos(f) - Math.max(mean(f), 0);
    // block estimator by hand
    const order = got.theta.map((v, k) => k).sort((a, b) => got.theta[a] - got.theta[b] || a - b), B = 40, m = 2000 / B; let so = 0; for (let b = 0; b < B; b++) { let s = 0; for (let k = 0; k < m; k++) s += y[order[b * m + k]]; s /= m; so += s > 0 ? s : 0; } so = so / B - Math.max(mean(y), 0);
    expect(num(rows[i][0])).toBe(w); expect(Math.abs(num(rows[i][1]) - evpi)).toBeLessThanOrEqual(0.51); expect(Math.abs(num(rows[i][2]) - evppi)).toBeLessThanOrEqual(0.51); expect(Math.abs(num(rows[i][4]) - so)).toBeLessThanOrEqual(0.51);
    expect(Math.abs(got.evpiPage[i] - evpi)).toBeLessThan(1e-6 * Math.max(1, evpi));   // the page's EVPI is the same number
    if (R) { expect(Math.abs(R[i][0] - evpi)).toBeLessThan(1e-7 * Math.max(1, evpi)); expect(Math.abs(R[i][1] - evppi)).toBeLessThan(1e-6 * Math.max(1, evppi)); }
    if (evppi > 1) { checkedPositive++; expect(Math.abs(num(rows[i][3].replace('%', '')) - Math.round(100 * evppi / evpi))).toBeLessThanOrEqual(1); }
    expect(evppi).toBeGreaterThanOrEqual(-1e-9);
  });
  expect(checkedPositive).toBeGreaterThanOrEqual(2);   // the comparison is not vacuous: at least two thresholds have a positive EVPPI
  const note = await page.locator('#pm-evppi-note').textContent();
  for (const s of ['Monte Carlo error', 'not the value of a new study', 'natural cubic spline', 'any other input', 'voi']) expect(note).toContain(s);
  const json = JSON.parse(await page.inputValue('#pm-handoff'));
  for (const k of ['icer_per_qaly', 'nmb_at_30k', 'prob_ce_30k', 'incremental_cost', 'incremental_qaly', 'budget_impact_year1', 'model_type', 'nice_reference_case_flags']) expect(json, k).toHaveProperty(k);
  expect(json.evppi_pooled_effect.method).toBe('natural_cubic_spline_regression'); expect(json.evppi_pooled_effect.by_wtp).toHaveLength(10); expect(json.evppi_pooled_effect.draws).toBe(2000); expect(json.nice_reference_case_flags).toContain('evppi_pooled_effect_estimated');
  const b30 = json.evppi_pooled_effect.by_wtp.find(x => x.wtp === 30000), i30 = got.wtp.indexOf(30000); expect(Math.abs(b30.evppi - num(rows[i30][2]))).toBeLessThanOrEqual(0.51);
  // too few draws: the box says why and no block is in the hand-off
  await page.fill('#pm-iter', '100'); await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-evppi-note')).toContainText('between 200 and'); await expect(page.locator('#pm-evppi-rows tr')).toHaveCount(0);
  expect(JSON.parse(await page.inputValue('#pm-handoff')).evppi_pooled_effect).toBeUndefined();
  expect(errs).toEqual([]);
});

test('EVPPI of the pooled effect: the decision tree and the partitioned-survival model also show it, and every model type keeps its existing hand-off', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.fill('#pm-iter', '1000');
  let totalPositive = 0;
  for (const type of ['tree', 'psm', 'markov']) {
    await page.selectOption('#pm-model-type', type); await run(page);
    await expect(page.locator('#pm-message'), type).toHaveText(''); await expect(page.locator('#pm-evppi-box'), type).toBeVisible();
    const n = await page.locator('#pm-evppi-rows tr').count(); expect(n, type).toBe(10); const note = await page.locator('#pm-evppi-note').textContent(); expect(note).toContain('pooled effect');
    // the page's numbers for THIS model type equal the hand solution from the page's own draws (same independent calculation as the Markov test)
    const got = await page.evaluate(() => { const l = window.HtaPooledModelUI.last(); return { theta: l.prob.draws.map(d => d.logEffect), dC: l.prob.dC, dQ: l.prob.dQ, wtp: l.prob.ceac.map(c => c.wtp) }; });
    expect(got.theta.length, type).toBeGreaterThanOrEqual(200);
    const rows = await page.locator('#pm-evppi-rows tr').evaluateAll(trs => trs.map(tr => Array.from(tr.querySelectorAll('td')).map(td => td.textContent))), num = (t) => Number(t.replace(/[^0-9.\-]/g, '')); let positive = 0;
    got.wtp.forEach((w, i) => { const y = got.dQ.map((q, k) => w * q - got.dC[k]), evpi = maxPos(y) - Math.max(mean(y), 0), f = handRegression(got.theta, y, 5), evppi = maxPos(f) - Math.max(mean(f), 0);
      expect(Math.abs(num(rows[i][1]) - evpi), type + ' evpi ' + w).toBeLessThanOrEqual(0.51); expect(Math.abs(num(rows[i][2]) - evppi), type + ' evppi ' + w).toBeLessThanOrEqual(0.51); if (evppi > 1) positive++; });
    totalPositive += positive; console.log(type + ': thresholds with EVPPI > 1: ' + positive);
    const json = JSON.parse(await page.inputValue('#pm-handoff')); for (const k of ['icer_per_qaly', 'nmb_at_30k', 'incremental_cost', 'model_type']) expect(json, type + ' ' + k).toHaveProperty(k);
    expect(json.evppi_pooled_effect.by_wtp, type).toHaveLength(10);
    console.log(type + ': EVPPI rows ' + n);
  }
  expect(totalPositive, 'the comparison is not vacuous across the three model types').toBeGreaterThanOrEqual(2);
  expect(errs).toEqual([]);
});
