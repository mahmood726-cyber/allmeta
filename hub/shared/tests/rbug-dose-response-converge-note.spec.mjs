// R-package bug bench, wave 2 (unit dependence / absolute stopping rule, here inherited from R dosresmeta / mixmeta).
// Decision of 24 Dec 2026: the main panel keeps the dosresmeta stopping point as its default (so the numbers equal
// the R package) and says so in a note whenever a reported prediction differs from the fit carried to the optimum
// by more than 1e-3 of the converged standard error. When the default fit fails in the entered dose unit although the
// fit carried to the optimum exists, the refusal says that plainly and gives the converged coefficients.
// Data: the page's own example (dosresmeta::alcohol_cvd, 6 studies).
import { test, expect } from '@playwright/test';

async function open(page) {
  await page.goto('/dose-response-ma/index.html');
  await expect(page.locator('#btn-run')).toBeVisible();
  await page.waitForFunction(() => !!window.AlmDoseResponse && document.getElementById('f-data').value.length > 100);
}
async function fit(page, { shape, proc, method, scale = 1 }) {
  if (scale !== 1) {
    const text = await page.locator('#f-data').inputValue();
    const out = text.split('\n').map(line => {
      if (line.startsWith('#')) return line;
      const c = line.split(',').map(s => s.trim()); c[1] = String(+(Number(c[1]) * scale).toPrecision(12)); return c.join(', ');
    }).join('\n');
    await page.locator('#f-data').fill(out);
  }
  await page.locator('#f-shape').selectOption(shape);
  await page.locator('#f-proc').selectOption(proc);
  await page.locator('#f-method').selectOption(method);
  await page.locator('#btn-run').click();
}
const last = page => page.evaluate(() => window._almLastDoseResponse());

test('quadratic one-stage REML: default numbers stay as dosresmeta, and a note gives the converged values', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await fit(page, { shape: 'quadratic', proc: '1stage', method: 'REML' });
  await expect(page.locator('#pred-body tr')).not.toHaveCount(0);
  const r = await last(page);
  // default unchanged: the dosresmeta stopping point (coefficients pinned from the engine without polish)
  const ref = await page.evaluate(() => { const s = window._almLastDoseResponseValidation().studies; const f = window.AlmDoseResponse.fitDR(s, { model: 'quadratic', covariance: 'gl', proc: '1stage', method: 'reml' }); return f.coef; });
  expect(r.beta).toEqual(ref);
  const note = page.locator('#converge-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('dosresmeta');
  await expect(note).toContainText('carried to the optimum');
  expect(r.convergence.differs).toBe(true);
  expect(r.convergence.gap).toBeGreaterThan(1e-3);
  expect(r.convergence.predictions.length).toBe(r.predictions.length);
  // the converged prediction shown in the note is the polished fit's
  const pol = await page.evaluate(() => { const s = window._almLastDoseResponseValidation().studies; const l = window._almLastDoseResponse(); const f = window.AlmDoseResponse.fitDR(s, { model: 'quadratic', covariance: 'gl', proc: '1stage', method: 'reml', polish: true }); return f.predict(l.predictions.map(p => p.dose), l.referenceDose).map(p => p.logRR); });
  r.convergence.predictions.forEach((p, i) => expect(Math.abs(p.logRR - pol[i])).toBeLessThan(1e-12));
  // carried into the exported results
  expect(r.warnings.some(w => /carried to the optimum/.test(w))).toBe(true);
});

test('linear two-stage REML: default and converged agree, so there is no note', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await fit(page, { shape: 'linear', proc: '2stage', method: 'REML' });
  await expect(page.locator('#pred-body tr')).not.toHaveCount(0);
  await expect(page.locator('#converge-note')).toHaveCount(0);
  const r = await last(page);
  expect(r.convergence.differs).toBe(false);
  expect(r.convergence.gap).toBeLessThan(1e-3);
  expect(r.warnings.some(w => /carried to the optimum/.test(w))).toBe(false);
});

test('fixed effect and method of moments have no iterative stopping point: no comparison, no note', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await fit(page, { shape: 'quadratic', proc: '2stage', method: 'FE' });
  await expect(page.locator('#pred-body tr')).not.toHaveCount(0);
  await expect(page.locator('#converge-note')).toHaveCount(0);
  expect((await last(page)).convergence).toBe(null);
});

test('dose x100, quadratic one-stage REML: the default fit fails, and the refusal says the converged fit exists', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await fit(page, { shape: 'quadratic', proc: '1stage', method: 'REML', scale: 100 });
  const msg = page.locator('#msgs');
  await expect(msg).toContainText('not positive definite');
  await expect(msg).toContainText('depends on the unit of the dose');
  await expect(msg).toContainText('carried to the optimum');
  await expect(page.locator('#converge-fail-note')).toBeVisible();
  expect(await last(page)).toBe(null); // still a refusal: no default result is invented
});
