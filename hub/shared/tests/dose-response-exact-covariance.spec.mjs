/**
 * dosresmeta 2.2.0 register I001/I002 on the dose-response page: the default numbers stay dosresmeta's, a visible
 * note gives the result under the corrected covariance reconstruction, and a checkbox (default off) makes the
 * corrected one the displayed result. The live R comparison is refused while the corrected one is shown.
 * Engine numbers: unit/rbug-drm-covariance-ci-ir.test.mjs.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP = ALM_BASE_URL + '/dose-response-ma/index.html';
const BENIGN = /frame-ancestors|ERR_CONNECTION/;

async function setv(page, o) {
  for (const [id, v] of Object.entries(o)) {
    await page.evaluate(([id, v]) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v;
      e.dispatchEvent(new Event(e.tagName === 'SELECT' || e.type === 'checkbox' ? 'change' : 'input')); }, [id, v]);
  }
}
const state = (page) => page.evaluate(() => ({ last: window._almLastDoseResponse(), head: document.getElementById('headline').innerText,
  msgs: document.getElementById('msgs').innerText, note: (document.querySelector('#msgs [data-covariance-note]') || {}).innerText || null,
  kind: (document.querySelector('#msgs [data-covariance-note]') || { dataset: {} }).dataset.covarianceNote || null }));
// crude tables: log relative risks and SEs computed from the counts
const crudeRows = (id, A, N, type) => A.map((a, k) => {
  const l = (x, n) => type === 'cc' ? Math.log(x / (n - x)) : Math.log(x / n), s = (x, n) => type === 'cc' ? 1 / x + 1 / (n - x) : type === 'ir' ? 1 / x : 1 / x - 1 / n;
  return [id, k * 10, a, N[k], k ? l(a, N[k]) - l(A[0], N[0]) : 0, k ? Math.sqrt(s(a, N[k]) + s(A[0], N[0])) : '', type].join(', ');
}).join('\n');

test('default example: dosresmeta numbers stay, a note gives the corrected result, the checkbox switches', async ({ page }) => {
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errs.push(m.text()); });
  await page.goto(APP, { waitUntil: 'load' });
  const box = page.getByRole('checkbox', { name: 'Use the corrected covariance reconstruction (differs from dosresmeta 2.2.0)' });
  await expect(box).toBeVisible(); await expect(box).not.toBeChecked(); await expect(box).toBeEnabled();
  let s = await state(page);
  // default: unchanged dosresmeta slope for alcohol_cvd (6-decimal example rows), Greenland-Longnecker, REML
  expect(s.last.covarianceReconstruction).toBe('dosresmeta-2.2.0');
  expect(s.last.engine).toBe('fitDR (dosresmeta 2.2.0 port)');
  expect(s.last.covarianceAffected).toEqual(['5', '6']);
  expect(Math.abs(s.last.slope - (-0.0043654))).toBeLessThan(5e-8);
  expect(s.head).toContain('−0.004365'.replace('−', '-'));
  expect(s.head).not.toContain('corrected reconstruction');
  expect(s.kind).toBe('dosresmeta-2.2.0');
  expect(s.note).toMatch(/for cumulative-incidence data, the Greenland–Longnecker reconstruction in dosresmeta 2\.2\.0, which this page reproduces by default, does not return the entered counts when it is given crude \(unadjusted\) data/);
  expect(s.note).toContain('2 of the 6 studies');
  expect(s.note).toMatch(/With the corrected reconstruction: dose = -0\.0045358 \(SE 0\.005921\)\. Shown \(dosresmeta's\): dose = -0\.0043654 \(SE 0\.005889\)\./);
  expect(s.note).toMatch(/Largest difference: 0\.029 standard errors in a coefficient, 0\.54% in a standard error\./);
  const dflt = s.last;
  expect(dflt.covarianceComparison.other).toBe('corrected');
  expect(Math.abs(dflt.covarianceComparison.beta[0] - (-0.0045358))).toBeLessThan(5e-8);

  await box.check();
  s = await state(page);
  expect(s.last.covarianceReconstruction).toBe('corrected');
  expect(s.last.engine).toContain('corrected covariance reconstruction');
  expect(s.last.slope).toBeCloseTo(dflt.covarianceComparison.beta[0], 15);
  expect(s.head).toContain('Greenland–Longnecker covariance (corrected reconstruction)');
  expect(s.head).toContain('-0.004536');
  expect(s.kind).toBe('corrected');
  expect(s.note).toMatch(/The results shown use the corrected reconstruction and so differ from dosresmeta 2\.2\.0, whose reconstruction gives: dose = -0\.0043654 \(SE 0\.005889\)\. Shown: dose = -0\.0045358 \(SE 0\.005921\)\./);
  expect(s.note).toContain('The live comparison with R is not offered in this mode');
  expect(s.last.covarianceComparison.beta[0]).toBeCloseTo(dflt.slope, 15);
  // the coefficient table and the study table follow the displayed analysis
  await expect(page.locator('#coef-body')).toContainText('-0.0045358');
  // live validation must not compare the corrected analysis with dosresmeta
  const live = await page.evaluate(() => { try { window.AlmDoseValidate.live.currentState(); return 'ok'; } catch (e) { return e.message; } });
  expect(live).toMatch(/Live R comparison unavailable: the corrected covariance reconstruction is selected/);

  await box.uncheck();
  s = await state(page);
  expect(s.last.slope).toBe(dflt.slope); expect(s.last.cov).toEqual(dflt.cov); expect(s.kind).toBe('dosresmeta-2.2.0');
  expect(await page.evaluate(() => { try { return typeof window.AlmDoseValidate.live.buildScript(window.AlmDoseValidate.live.currentState()); } catch (e) { return e.message; } })).toBe('string');
  expect(errs).toEqual([]);
});

test('other models, Hamling, PM/DL and one-stage: the note follows the displayed analysis', async ({ page }) => {
  await page.goto(APP, { waitUntil: 'load' });
  for (const o of [{ 'f-shape': 'quadratic' }, { 'f-shape': 'linear', 'f-cov': 'h' }, { 'f-cov': 'gl', 'f-method': 'PM' }, { 'f-method': 'DL' }, { 'f-method': 'REML', 'f-proc': '1stage' }, { 'f-shape': 'spline3', 'f-proc': '2stage' }]) {
    await setv(page, { ...o, 'f-exactcov': false });
    const a = await state(page);
    expect(a.kind, JSON.stringify(o)).toBe('dosresmeta-2.2.0');
    await setv(page, { 'f-exactcov': true });
    const b = await state(page);
    expect(b.kind, JSON.stringify(o)).toBe('corrected');
    // the two analyses are each other's "other"
    b.last.beta.forEach((v, i) => { expect(v).toBeCloseTo(a.last.covarianceComparison.beta[i], 14); expect(a.last.beta[i]).toBeCloseTo(b.last.covarianceComparison.beta[i], 14); });
    expect(b.last.beta).not.toEqual(a.last.beta);
    expect(a.note).toContain(a.last.covariance === 'h' ? 'the Hamling reconstruction' : 'the Greenland–Longnecker reconstruction');
  }
});

test('no note and no change when no study is concerned; the box is disabled for independent covariance', async ({ page }) => {
  await page.goto(APP, { waitUntil: 'load' });
  // case-control only (studies 1-4 of the example)
  const cc = await page.evaluate(() => document.getElementById('f-data').value.split('\n').filter((l) => !/, ci$/.test(l)).join('\n'));
  await setv(page, { 'f-data': cc });
  for (const cov of ['gl', 'h']) {
    await setv(page, { 'f-cov': cov, 'f-exactcov': false });
    const a = await state(page);
    await setv(page, { 'f-exactcov': true });
    const b = await state(page);
    expect(a.kind).toBeNull(); expect(b.kind).toBeNull();
    expect(b.last.beta).toEqual(a.last.beta); expect(b.last.cov).toEqual(a.last.cov);
    expect(b.head).not.toContain('corrected reconstruction');
    expect(b.last.engine).toBe('fitDR (dosresmeta 2.2.0 port)');
    // nothing differs from dosresmeta, so the live comparison stays available
    expect(await page.evaluate(() => { try { window.AlmDoseValidate.live.currentState(); return 'ok'; } catch (e) { return e.message; } })).toBe('ok');
  }
  // rate data: Greenland-Longnecker is not concerned, Hamling is
  const ir = [crudeRows('A', [40, 60, 90], [100, 120, 150], 'ir'), crudeRows('B', [12, 20, 33, 41], [5000, 6100, 7000, 6500], 'ir')].join('\n');
  await setv(page, { 'f-data': ir, 'f-cov': 'gl', 'f-exactcov': false });
  expect((await state(page)).kind).toBeNull();
  await setv(page, { 'f-cov': 'h' });
  const h = await state(page);
  expect(h.kind).toBe('dosresmeta-2.2.0'); expect(h.note).toContain('for rate data, the Hamling reconstruction');
  // independent covariance: nothing to reconstruct
  await setv(page, { 'f-cov': 'indep' });
  await expect(page.locator('#f-exactcov')).toBeDisabled();
  const i = await state(page);
  expect(i.kind).toBeNull(); expect(i.last.covarianceReconstruction).toBe('none');
});

test('crude cumulative-incidence tables: the corrected result is the exact generalised least squares slope', async ({ page }) => {
  await page.goto(APP, { waitUntil: 'load' });
  const A = [[40, 60, 90], [30, 45, 80]], N = [[100, 120, 150], [100, 110, 140]];
  await setv(page, { 'f-data': A.map((a, i) => crudeRows('S' + i, a, N[i], 'ci')).join('\n'), 'f-method': 'FE', 'f-exactcov': true });
  const s = await state(page);
  // closed form: per-study covariance diag(1/A - 1/N) + (1/A0 - 1/N0), doses 10 and 20 from reference 0
  let num = 0, den = 0;
  A.forEach((a, i) => { const n = N[i], c = 1 / a[0] - 1 / n[0], v1 = 1 / a[1] - 1 / n[1] + c, v2 = 1 / a[2] - 1 / n[2] + c, det = v1 * v2 - c * c;
    const y1 = Math.log(a[1] / n[1]) - Math.log(a[0] / n[0]), y2 = Math.log(a[2] / n[2]) - Math.log(a[0] / n[0]);
    den += (10 * (v2 * 10 - c * 20) + 20 * (-c * 10 + v1 * 20)) / det; num += (10 * (v2 * y1 - c * y2) + 20 * (-c * y1 + v1 * y2)) / det; });
  expect(Math.abs(s.last.slope - num / den)).toBeLessThan(1e-9 * Math.sqrt(1 / den));
  expect(Math.abs(s.last.se - Math.sqrt(1 / den))).toBeLessThan(1e-9 * Math.sqrt(1 / den));
  await setv(page, { 'f-exactcov': false });
  const d = await state(page);
  expect(Math.abs(d.last.slope - num / den)).toBeGreaterThan(1e-4 * Math.sqrt(1 / den)); // dosresmeta's reconstruction: not the exact value
  expect(d.kind).toBe('dosresmeta-2.2.0');
});

test('a table dosresmeta\'s Hamling reconstruction refuses: the refusal says the corrected one can fit it', async ({ page }) => {
  await page.goto(APP, { waitUntil: 'load' });
  const rows = [crudeRows('A', [300, 280, 310, 250, 400], [400, 350, 500, 300, 420], 'ci'), crudeRows('B', [40, 60, 90], [100, 120, 150], 'ci')].join('\n');
  await setv(page, { 'f-data': rows, 'f-cov': 'h', 'f-method': 'FE', 'f-exactcov': false });
  let s = await state(page);
  expect(s.last).toBeNull();
  expect(s.msgs).toMatch(/study A: covariance reconstruction failed.*The corrected covariance reconstruction can fit these data: tick “Use the corrected covariance reconstruction”\./);
  await setv(page, { 'f-exactcov': true });
  s = await state(page);
  expect(s.last).not.toBeNull();
  expect(s.kind).toBe('corrected');
  expect(s.note).toMatch(/whose own reconstruction cannot fit these data \(study A: covariance reconstruction failed/);
});
