// dose-response-ma in the browser: goodness of fit at 0 residual degrees of freedom is not shown as tested
// (dosresmeta 2.2.0 fault register I155). Companion of unit/rbug-drm-gof-zero-df.test.mjs.
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP = ALM_BASE_URL + '/dose-response-ma/index.html';

async function fit(page, data, shape) {
  await page.evaluate(([data, shape]) => {
    const set = (id, v, ev) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(ev)); };
    set('f-shape', shape, 'change'); set('f-data', data, 'input');
  }, [data, shape]);
  await page.click('#btn-run');
  return { text: await page.locator('#tests-body').innerText(), last: await page.evaluate(() => window._almLastDoseResponse()) };
}

test('0 residual degrees of freedom: no p-value and no adjusted R2; with degrees of freedom the rows are as before', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP, { waitUntil: 'load' });
  const example = (await page.inputValue('#f-data')).split('\n').filter(l => l.trim() && l[0] !== '#');
  const control = await fit(page, example.join('\n'), 'linear');
  expect(control.text).toMatch(/D = 44\.527, df = 18, p = 0\.0005/);
  expect(control.text).toMatch(/0\.0483 \(-0\.0045\)/);
  for (const [rows, shape] of [[example.slice(0, 2), 'linear'], [example.slice(0, 3), 'quadratic']]) {
    const r = await fit(page, rows.join('\n'), shape);
    expect(r.last.gof.df).toBe(0);
    expect(r.text).toContain('D = 0.000, df = 0: as many coefficients as non-reference points, so the curve passes through every point and its fit cannot be tested');
    expect(r.text).toContain('1.0000 by construction (no residual degrees of freedom; no adjusted value)');
    expect(r.text).not.toMatch(/df = 0, p/);
    expect(r.last.gof.p).toBeNull(); expect(r.last.gof.R2adj).toBeNull();
  }
  expect(errors).toEqual([]);
});
