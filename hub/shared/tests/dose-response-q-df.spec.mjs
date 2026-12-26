/**
 * dosresmeta 2.2.0 register I023/I024 on the dose-response page: each per-coefficient Q test is shown with
 * dosresmeta's degrees of freedom and with studies − predictors (mixmeta), and no p-value is shown at 0 df.
 * Engine numbers: unit/rbug-drm-q-df.test.mjs.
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
const rowsOf = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#tests-body tr')].map((tr) => [tr.children[0].innerText.trim(), tr.children[1].innerText.replace(/\s*\n\s*/g, ' | ').trim()])));
const firstStudies = (page, n) => page.evaluate((n) => document.getElementById('f-data').value.split('\n').filter((l) => /^#/.test(l) || +l.split(',')[0] <= n).join('\n'), n);

test('quadratic example: both conventions beside each other, footnote shown; the test of all coefficients is as before', async ({ page }) => {
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errs.push(m.text()); });
  await page.goto(APP, { waitUntil: 'load' });
  await expect(page.locator('#tests-note')).toBeHidden(); // linear: no per-coefficient test
  expect(Object.keys(await rowsOf(page)).filter((k) => /^Q for /.test(k))).toEqual([]);
  await setv(page, { 'f-shape': 'quadratic', 'f-method': 'FE' });
  const rows = await rowsOf(page), last = await page.evaluate(() => window._almLastDoseResponse());
  expect(rows['Q test of heterogeneity (all coefficients)']).toBe('Q = 35.118, df = 10, p = 0.0001');
  expect(rows['Q for dose']).toBe('Q = 18.492 | dosresmeta, df = k − dose terms = 4: p = 0.0010 | mixmeta convention, df = k − 1 = 5: p = 0.0024');
  expect(rows['Q for dose²']).toBe('Q = 17.409 | dosresmeta, df = k − dose terms = 4: p = 0.0016 | mixmeta convention, df = k − 1 = 5: p = 0.0038');
  expect(last.qtest.df).toEqual([10, 4, 4]); expect(last.qtest.dfPredictors).toEqual([10, 5, 5]);
  const note = page.locator('#tests-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('dosresmeta 2.2.0 subtracts the number of dose terms from k; mixmeta subtracts 1. Neither is exact.');
  await expect(note).toContainText('The test of all coefficients is not affected.');
  // one-stage: no Q test at all, footnote gone
  await setv(page, { 'f-proc': '1stage' });
  await expect(note).toBeHidden();
  expect(errs).toEqual([]);
});

test('0 degrees of freedom: "not available" instead of p = 0, p < 0.0001 or a dash', async ({ page }) => {
  await page.goto(APP, { waitUntil: 'load' });
  // two studies, quadratic: dosresmeta's per-coefficient df is 2 − 2 = 0 and it prints p = 0
  await setv(page, { 'f-data': await firstStudies(page, 2), 'f-shape': 'quadratic', 'f-method': 'FE' });
  let rows = await rowsOf(page);
  expect(rows['Q test of heterogeneity (all coefficients)']).toBe('Q = 18.277, df = 2, p = 0.0001');
  expect(rows['Q for dose']).toBe('Q = 3.989 | dosresmeta, df = k − dose terms = 0: p not available (0 degrees of freedom) | mixmeta convention, df = k − 1 = 1: p = 0.0458');
  expect(rows['Q for dose²']).toBe('Q = 2.387 | dosresmeta, df = k − dose terms = 0: p not available (0 degrees of freedom) | mixmeta convention, df = k − 1 = 1: p = 0.1224');
  expect(rows['I² (from Q)']).toBe('89.1%');
  // the engine's dosresmeta-compatible field is still 0 there (the parity corpus pins it)
  expect((await page.evaluate(() => window._almLastDoseResponse())).qtest.p.slice(1)).toEqual([0, 0]);

  // two studies and a covariate: as many coefficients as study estimates, so nothing is left to test
  const withCov = (await firstStudies(page, 2)).split('\n').map((l) => /^#/.test(l) ? l : l + ', ' + (+l.split(',')[0] - 1)).join('\n');
  await setv(page, { 'f-data': withCov, 'f-mod': true });
  rows = await rowsOf(page);
  expect(rows['Q test of heterogeneity (all coefficients)']).toBe('Q = 0.000, df = 0, p not available (0 degrees of freedom)');
  expect(rows['I² (from Q)']).toBe('not available (0 degrees of freedom)');
  expect(rows['Q for dose']).toBe('Q = 0.000 | dosresmeta, df = k − dose terms = 0: p not available (0 degrees of freedom) | mixmeta convention, df = k − 2 = 0: p not available (0 degrees of freedom)');
  const last = await page.evaluate(() => window._almLastDoseResponse());
  expect(last.I2).toBeNull(); expect(last.qtest.pPredictors).toEqual([null, null, null]);
  await expect(page.locator('#tests-note')).toContainText('mixmeta subtracts 2 (the intercept and the covariate)');
  const all = Object.values(rows).join(' ');
  expect(all).not.toMatch(/= 0[,:] p [<=]/);
});

test('fewer studies than dose terms: no p-value from a negative df', async ({ page }) => {
  await page.goto(APP, { waitUntil: 'load' });
  await setv(page, { 'f-data': await firstStudies(page, 2), 'f-shape': 'spline4', 'f-method': 'FE' });
  const rows = await rowsOf(page);
  expect(rows['Q for dose']).toMatch(/dosresmeta, df = k − dose terms = -1: p not available \(fewer studies than dose terms\) \| mixmeta convention, df = k − 1 = 1: p = 0\.\d{4}$/);
  expect(Object.values(rows).join(' ')).not.toMatch(/p = [1-9]\d*\.\d/); // main showed "p = 2.…" here
});
