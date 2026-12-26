import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Multimodel inference" panel on meta-regression: what a user sees equals R (metafor fits, MuMIn dredge / model.avg /
// sw; meta-regression/validate/multimodel-reference.json), and the page's own results never change.
// unit/metareg-multimodel-r.test.mjs checks the engine on every reference data set.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'meta-regression', 'validate', 'multimodel-reference.json'), 'utf8'));
const bd = ref.sets.find((s) => s.id === 'bangertdrowns2004');
test.beforeEach(async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/meta-regression/index.html');
});

test('keyboard user: the write-up example equals MuMIn; tables, R code and CSV appear; results above untouched', async ({ page }) => {
  await expect(page.locator('#alm-mmi h2')).toHaveText('Multimodel inference: all subsets of the moderators');
  await expect(page.locator('#mmi-csv')).toBeDisabled(); await expect(page.locator('#mmi-rbtn')).toBeDisabled();
  const before = await page.locator('.preview-wrap').innerHTML(), plusBefore = await page.locator('#alm-plus').innerHTML();
  await page.locator('#mmi-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mmi-status')).toHaveText('Fitted 128 models (ML, AICc).');
  await expect(page.locator('#mmi-summary')).toContainText('128 models fitted to 41 studies. Best model by AICc: imag');
  await expect(page.locator('#alm-mmi table.mmi-models tbody tr')).toHaveCount(10);
  // sums of weights as sw() of MuMIn
  const R = bd.ML.crit.AICc.mumin, terms = bd.ML.terms;
  const st = await page.evaluate(() => { const r = window.AlmMultimodelPanel.state().res; return { imp: r.importance, full: r.full, subset: r.subset, top: r.models[0] }; });
  st.imp.forEach((q, j) => expect(Math.abs(q.importance - R.importance[j]), q.name).toBeLessThan(1e-6));
  st.full.forEach((q, j) => { expect(Math.abs(q.est - R.full_revised.est[j]), q.name).toBeLessThan(1e-5 * R.full_revised.se[j]); expect(Math.abs(q.se / R.full_revised.se[j] - 1), q.name).toBeLessThan(1e-5); });
  st.subset.forEach((q, j) => { expect(Math.abs(q.est - R.subset_revised.est[j]), q.name).toBeLessThan(1e-5 * R.subset_revised.se[j]); });
  // and the numbers on screen are those numbers
  const imag = st.imp.find((q) => q.name === 'imag'); expect(terms.indexOf('imag')).toBe(5);
  const row = page.locator('#alm-mmi table.mmi-imp tbody tr').first();
  await expect(row.locator('th')).toHaveText('imag'); await expect(row.locator('td').first()).toHaveText(imag.importance.toFixed(4)); await expect(row.locator('td').first()).toHaveText('0.8478');
  await expect(page.locator('#alm-mmi table.mmi-full tbody tr')).toHaveCount(8); await expect(page.locator('#alm-mmi table.mmi-cond tbody tr')).toHaveCount(8);
  await expect(page.locator('#alm-mmi table.mmi-full tbody tr').nth(6).locator('th')).toHaveText('imag');
  await expect(page.locator('#alm-mmi table.mmi-full tbody tr').nth(6).locator('td').first()).toHaveText(String(Number(R.full_revised.est[6].toPrecision(5))));
  // all models on request
  await page.locator('#mmi-more').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#alm-mmi table.mmi-models tbody tr')).toHaveCount(128); await expect(page.locator('#mmi-more')).toBeFocused();
  // R code
  await page.locator('#mmi-rbtn').click();
  await expect(page.locator('#mmi-rcode')).toContainText('full <- rma(yi, vi, mods = ~ length + wic + feedback + info + pers + imag + meta, data = dat, method = "ML",');
  await expect(page.locator('#mmi-rcode')).toContainText('res <- dredge(full, rank = "AICc"');
  // CSV
  const download = page.waitForEvent('download'); await page.locator('#mmi-csv').click();
  const d = await download; expect(d.suggestedFilename()).toBe('meta-regression-multimodel.csv');
  const csv = readFileSync(await d.path(), 'utf8'); expect(csv.split('\n').filter((l) => /^\d+,/.test(l)).length).toBe(128); expect(csv).toContain('moderator,sum_of_weights,models_containing');
  expect(await page.locator('.preview-wrap').innerHTML()).toBe(before); expect(await page.locator('#alm-plus').innerHTML()).toBe(plusBefore);
});

test('criterion, estimator and standard-error formula change the results as in R; REML carries a warning', async ({ page }) => {
  await page.selectOption('#mmi-crit', 'BIC'); await page.selectOption('#mmi-var', 'buckland'); await page.locator('#mmi-level').fill('0.9');
  await page.locator('#mmi-run').click();
  await expect(page.locator('#mmi-status')).toHaveText('Fitted 128 models (ML, BIC).');
  const R = bd.ML.crit.BIC.mumin;
  let st = await page.evaluate(() => { const r = window.AlmMultimodelPanel.state().res; return { imp: r.importance, full: r.full, z: r.zCrit }; });
  st.imp.forEach((q, j) => expect(Math.abs(q.importance - R.importance[j]), q.name).toBeLessThan(1e-6));
  st.full.forEach((q, j) => { expect(Math.abs(q.se / R.full_buckland.se[j] - 1), q.name).toBeLessThan(1e-5); expect(Math.abs((q.upper - q.est) / (1.6448536269514722 * q.se) - 1)).toBeLessThan(1e-12); });
  await expect(page.locator('#alm-mmi .mmi-warn')).toHaveCount(0);
  await expect(page.locator('#alm-mmi table.mmi-full thead th').nth(5)).toHaveText('90% CI lower');
  // a changed setting withdraws the results until the next fit
  await page.selectOption('#mmi-method', 'REML');
  await expect(page.locator('#mmi-status')).toHaveText('Input changed. Press "Fit all models" to update the results.');
  await expect(page.locator('#alm-mmi table')).toHaveCount(0); await expect(page.locator('#mmi-csv')).toBeDisabled();
  await page.locator('#mmi-run').click();
  await expect(page.locator('#alm-mmi .mmi-warn')).toContainText('restricted likelihoods of models with different moderators are not comparable');
  const RR = bd.REML.crit.BIC.mumin;
  st = await page.evaluate(() => { const r = window.AlmMultimodelPanel.state().res; return { imp: r.importance }; });
  st.imp.forEach((q, j) => expect(Math.abs(q.importance - RR.importance[j]), q.name).toBeLessThan(1e-6));
});

test('bad input is refused with the line and the reason; nothing stale stays on screen', async ({ page }) => {
  await page.locator('#mmi-run').click(); await expect(page.locator('#alm-mmi table.mmi-models')).toBeVisible();
  const data = page.locator('#mmi-data');
  await data.fill('yi,vi,dose,age\n0.1,0.02,1,50\n0.3,0.03,two,61\n');
  await page.locator('#mmi-run').click();
  await expect(page.locator('#mmi-status')).toHaveText('Line 3: moderator dose "two" is not a number.'); await expect(page.locator('#mmi-status')).toHaveClass(/mmi-refused/);
  await expect(page.locator('#alm-mmi table')).toHaveCount(0);
  await data.fill('yi,vi,a,b\n0.1,0.02,1,2\n0.3,0.03,2,4\n-0.2,0.05,3,6\n0.5,0.04,4,8\n0.2,0.02,5,10\n0.0,0.06,6,12\n0.4,0.03,8,16\n');
  await page.locator('#mmi-run').click();
  await expect(page.locator('#mmi-status')).toHaveText('Moderator "b" is a linear combination of the moderators before it; remove one of them.');
  await data.fill('yi,vi,a\n0.1,0.02,1\n0.3,0.03,2\n-0.2,0.05,3\n0.5,0.04,4\n0.2,0.02,5\n0.0,0.06,6\n0.4,0.03,8\n');
  await page.locator('#mmi-level').fill('95'); await page.locator('#mmi-run').click();
  await expect(page.locator('#mmi-status')).toHaveText('The confidence level must be a number between 0 and 1, for example 0.95.');
  await page.locator('#mmi-level').fill('0,95'); await data.press('Control+Enter');
  await expect(page.locator('#mmi-status')).toHaveText('Fitted 2 models (ML, AICc).');
  await page.locator('#mmi-example').click();
  await expect(page.locator('#mmi-status')).toHaveText('Fitted 128 models (ML, AICc).');
});

test('phone width: the panel does not widen the page and does not overlap the sections around it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  // width of the page without the panel (other sections may already be a few px wider on some runners)
  await page.route('**/multimodel-panel.js', (r) => r.abort());
  await page.goto('/meta-regression/index.html');
  const without = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.unroute('**/multimodel-panel.js');
  await page.goto('/meta-regression/index.html');
  await page.locator('#mmi-run').click(); await expect(page.locator('#alm-mmi table.mmi-models')).toBeVisible();
  await page.locator('#mmi-more').click(); await page.locator('#mmi-rbtn').click();
  const w = await page.evaluate(() => { const s = document.getElementById('alm-mmi').getBoundingClientRect(), prev = document.getElementById('alm-mmi').previousElementSibling.getBoundingClientRect();
    return { doc: document.documentElement.scrollWidth, panel: s.width, right: s.right, top: s.top, prevBottom: prev.bottom, pos: getComputedStyle(document.getElementById('alm-mmi')).position }; });
  expect(w.doc).toBeLessThanOrEqual(Math.max(390, without)); expect(w.right).toBeLessThanOrEqual(390.5); expect(w.pos).toBe('static'); expect(w.top).toBeGreaterThanOrEqual(w.prevBottom - 0.5);
});

test('the panel is never written into the page\'s saved state', async ({ page }) => {
  const keysOf = () => page.evaluate(() => Object.keys((JSON.parse(localStorage.getItem('alm-autosave:meta-regression') || '{}').values) || {}).sort());
  await page.locator('#mmi-data').fill('yi,vi,a\n0.1,0.02,1\n0.3,0.03,2\n-0.2,0.05,3\n0.5,0.04,4\n0.2,0.02,5\n0.0,0.06,6\n0.4,0.03,8\n');
  await page.selectOption('#mmi-crit', 'BIC'); await page.locator('#mmi-level').fill('0.9');
  await page.waitForTimeout(1500);
  expect(await keysOf()).toEqual([]);
  await page.evaluate(() => document.getElementById('f-data').dispatchEvent(new Event('input', { bubbles: true })));
  await expect.poll(keysOf, { timeout: 10000 }).toContain('f-data');
  const keys = await keysOf(); expect(keys.filter((k) => /^mmi-/.test(k))).toEqual([]);
});
