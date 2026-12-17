// correlation-ma "Range restriction and measurement error" panel in a real browser: the numbers on the
// page against psychmeta (artifact-reference.json), every example, stale results, refusals, CSV, R code,
// keyboard use, and that the page's own analysis is left alone.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(fs.readFileSync(path.join(here, '..', '..', '..', 'correlation-ma', 'validate', 'artifact-reference.json'), 'utf8'));
const open = async (page) => { await page.goto('/correlation-ma/index.html'); await page.waitForSelector('#alm-artifact #art-run'); };
const val = async (page, key) => Number(await page.locator(`#alm-artifact [data-key="${key}"]`).first().getAttribute('data-value'));
const close = (a, b, tol = 1e-10) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const refCase = (set, cols, pred) => REF.ma.find(c => c.part === 'sets' && c.set === set && c.cols === cols && !c.error && pred(c.opts));

test('default example (indirect restriction in X): numbers equal psychmeta ma_r_ic', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page);
  await expect(page.locator('#art-status')).toHaveText('Not calculated.');
  await expect(page.locator('#art-out')).toBeHidden();
  if ((await page.locator('#art-more').getAttribute('open')) === null) await page.locator('#art-more > summary').click();
  await page.selectOption('#art-asr', '1');
  await page.click('#art-run');
  await expect(page.locator('#art-table tbody tr')).toHaveCount(4);
  const c = refCase('uvirr', 'rxx,ryy,ux', o => o.correct_rr_x && !o.correct_rr_y && o.indirect_rr_x && Object.keys(o).length === 4);
  expect(c.type).toBe('Indirect RR in X (Case IV)');
  await expect(page.locator('#art-table [data-key=type]')).toHaveText(c.type);
  expect(await val(page, 'k')).toBe(c.bb[0]);
  expect(await val(page, 'N')).toBe(c.bb[1]);
  expect(close(await val(page, 'bb.mean'), c.bb[2])).toBe(true);
  expect(close(await val(page, 'bb.ci_lo'), c.bb[10])).toBe(true);
  expect(close(await val(page, 'ts.mean'), c.ts[0])).toBe(true);
  expect(close(await val(page, 'ts.sd_obs'), c.ts[4])).toBe(true);
  expect(close(await val(page, 'ts.sd_true'), c.ts[7])).toBe(true);
  expect(close(await val(page, 'ts.ci_lo'), c.ts[8])).toBe(true);
  expect(close(await val(page, 'ts.ci_hi'), c.ts[9])).toBe(true);
  expect(close(await val(page, 'ts.cr_lo'), c.ts[10])).toBe(true);
  expect(close(await val(page, 'ts.cr_hi'), c.ts[11])).toBe(true);
  expect(close(await val(page, 'vgx.mean'), c.vgx[0])).toBe(true);
  expect(close(await val(page, 'vgy.mean'), c.vgy[0])).toBe(true);
  await expect(page.locator('#art-studies tbody tr')).toHaveCount(c.bb[0]);
  expect(close(await val(page, 'st.rtpa'), c.st.yi[0])).toBe(true);
  expect(close(await val(page, 'st.A'), c.st.A[0])).toBe(true);
  await expect(page.locator('#art-summary')).toContainText('mean true-score correlation');
  await expect(page.locator('#art-single tbody tr')).toHaveCount(8);
  expect(errors).toEqual([]);
});

test('every example loads, sets its correction and computes', async ({ page }) => {
  await open(page);
  const want = { meas: 'Measurement error only', uvdrr: 'Direct RR in X (Case II)', uvirr: 'Indirect RR in X (Case IV)', bvdrr: 'Direct RR in X and Y', bvirr: 'Indirect RR in X and Y (Case V)', gonzalez: 'Indirect RR in X (Case IV)' };
  const keys = await page.locator('#art-example option').evaluateAll(os => os.map(o => o.value));
  expect(keys.sort()).toEqual(Object.keys(want).sort());
  for (const k of keys) {
    await page.selectOption('#art-example', k);
    await expect(page.locator('#art-out')).toBeHidden();
    await page.click('#art-run');
    await expect(page.locator('#art-table [data-key=type]')).toHaveText(want[k]);
    expect(Number.isFinite(await val(page, 'ts.mean'))).toBe(true);
  }
});

test('Case V: the page corrects every study; the package setting repeats what psychmeta prints', async ({ page }) => {
  await open(page);
  await page.selectOption('#art-example', 'bvirr');
  await page.click('#art-run');
  const c = refCase('bvirr12', 'rxx,ryy,ux,uy', o => o.correct_rr_x && o.correct_rr_y && o.indirect_rr_x && o.indirect_rr_y && Object.keys(o).length === 4);
  expect(c.fix && c.fix.ts).toBeTruthy();
  expect(close(await val(page, 'ts.mean'), c.fix.ts[0])).toBe(true);
  expect(close(await val(page, 'ts.ci_lo'), c.fix.ts[8])).toBe(true);
  await expect(page.locator('#art-notes')).toContainText('psychmeta 2.7.0 prints');
  if ((await page.locator('#art-more').getAttribute('open')) === null) await page.locator('#art-more > summary').click();
  await page.selectOption('#art-asr', '1');
  await expect(page.locator('#art-out')).toBeHidden();
  await page.click('#art-run');
  expect(close(await val(page, 'ts.mean'), c.ts[0])).toBe(true);
  expect(close(await val(page, 'ts.ci_hi'), c.ts[9])).toBe(true);
});

test('results are cleared when an input changes', async ({ page }) => {
  await open(page);
  await page.click('#art-run');
  await expect(page.locator('#art-out')).toBeVisible();
  await page.selectOption('#art-rrx', 'direct');
  await expect(page.locator('#art-out')).toBeHidden();
  await expect(page.locator('#art-status')).toContainText('Inputs changed');
  await expect(page.locator('#art-csv')).toBeDisabled();
  await page.click('#art-run');
  await expect(page.locator('#art-table [data-key=type]')).toHaveText('Direct RR in X (Case II)');
  await page.locator('#art-data').press('End');
  await page.locator('#art-data').type('\nExtra, 0.2, 80, 0.8, 0.8, 0.7');
  await expect(page.locator('#art-out')).toBeHidden();
});

test('bad lines are reported, gaps and impossible values are refused with a reason', async ({ page }) => {
  await open(page);
  await page.fill('#art-data', 'label, r, n, rxx, ryy, ux\nA, 0.3, 100, 0.8, 0.7, 0.8\nB, 0.4, 200, 0.8, 0.9, 0.7\nC; 0,5; 30\nD, 1.4, 50, 0.8, 0.8, 0.9');
  await page.click('#art-run');
  await expect(page.locator('#art-notice li')).toHaveCount(2);
  await expect(page.locator('#art-table [data-key=k]')).toHaveText('2');
  await page.fill('#art-data', 'label, r, n, rxx, ryy, ux\nA, 0.3, 100, 0.8, 0.7, 0.8\nB, 0.4, 200, NA, 0.9, 0.7');
  await page.click('#art-run');
  await expect(page.locator('#art-out')).toBeHidden();
  await expect(page.locator('#art-status')).toContainText('does not impute');
  await page.fill('#art-data', 'label, r, n\nA, 0.3, 100\nB, 0.4, 200');
  await page.click('#art-run');
  await expect(page.locator('#art-status')).toContainText('Nothing to correct');
  await page.fill('#art-data', 'label, r, n, bogus\nA, 0.3, 100, 1');
  await page.click('#art-run');
  await expect(page.locator('#art-status')).toContainText('not a column this panel knows');
  await page.fill('#art-data', 'label, r, n, rxx, ryy, ux, uy\nA, 0, 100, 0.8, 0.7, 0.8, 0.9\nB, 0.4, 200, 0.8, 0.9, 0.7, 0.8');
  await page.selectOption('#art-rrx', 'direct'); await page.selectOption('#art-rry', 'direct');
  await page.click('#art-run');
  await expect(page.locator('#art-status')).toContainText('not defined for a correlation of zero');
});

test('keyboard: Enter on the button computes; the study chooser changes the detail table', async ({ page }) => {
  await open(page);
  await page.locator('#art-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#art-out')).toBeVisible();
  const first = await val(page, 'one.rtpa');
  await page.selectOption('#art-study', '1');
  const second = await val(page, 'one.rtpa');
  expect(second).not.toBe(first);
  expect(close(second, await page.evaluate(() => window._almArtifact().singles[1].result.correlations.rtpa.value))).toBe(true);
});

test('CSV and R code carry the analysis', async ({ page }) => {
  await open(page);
  await page.click('#art-run');
  await page.evaluate(() => {
    window.__blobs = []; window.__dl = [];
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { window.__blobs.push(b); return create(b); };
    HTMLAnchorElement.prototype.click = function () { window.__dl.push(this.download); };
  });
  await page.click('#art-csv');
  const csv = await page.evaluate(async () => await window.__blobs[0].text());
  expect(await page.evaluate(() => window.__dl[0])).toBe('artifact-corrections.csv');
  expect(csv).toContain('"true-score correlation"');
  expect(csv).toContain('study,correlation,value,ci_lower,ci_upper,effective_n');
  expect(csv.split('\n').filter(l => /^"Study \d+",-?0\./.test(l)).length).toBe(20);
  await page.locator('#art-rdetails summary').click();
  const code = await page.locator('#art-rcode').textContent();
  expect(code).toContain('ma_r_ic(');
  expect(code).toContain('indirect_rr_x = TRUE');
  expect(code).toContain('correct_r(correction = "uvirr_x"');
});

test('the page keeps its own analysis and layout', async ({ page }) => {
  await page.goto('/correlation-ma/index.html');
  await page.waitForFunction(() => window._almLastCorrMA && window._almLastCorrMA());
  const before = await page.evaluate(() => JSON.stringify(window._almLastCorrMA()));
  await page.click('#art-run');
  await page.selectOption('#art-example', 'bvirr');
  await page.click('#art-run');
  expect(await page.evaluate(() => JSON.stringify(window._almLastCorrMA()))).toBe(before);
  expect(await page.locator('#f-data').inputValue()).not.toContain('rxx');
  // the section sits between the other panels and the footer, and does not widen the page
  expect(await page.evaluate(() => document.querySelector('#alm-artifact').nextElementSibling.tagName)).toBe('FOOTER');
  const w = await page.evaluate(() => { const el = document.querySelector('#alm-artifact'); return [el.getBoundingClientRect().right, document.documentElement.clientWidth]; });
  expect(w[0]).toBeLessThanOrEqual(w[1]);
});

test('phone width: the panel does not make the page wider than it already is', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  const base = await page.evaluate(() => { const el = document.getElementById('alm-artifact'); el.style.display = 'none'; const w = document.documentElement.scrollWidth; el.style.display = ''; return w; });
  await page.click('#art-run');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(base);
});

test('axe: no violations in the panel', async ({ page }) => {
  let AxeBuilder;
  try { AxeBuilder = (await import('@axe-core/playwright')).default; } catch (e) { test.skip(true, 'axe-core is not installed here'); }
  await open(page);
  await page.click('#art-run');
  const r = await new AxeBuilder({ page }).include('#alm-artifact').analyze();
  expect(r.violations.map(v => v.id + ': ' + v.nodes.length)).toEqual([]);
});

test('iterative weights: the note says the package stops the iterations early', async ({ page }) => {
  await open(page);
  await page.locator('#art-more > summary').click();
  await page.selectOption('#art-wt', 'REML');
  await page.click('#art-run');
  await expect(page.locator('#art-notes')).toContainText('carries the iterations to convergence');
  await page.selectOption('#art-wt', 'sample_size');
  await page.click('#art-run');
  await expect(page.locator('#art-notes')).not.toContainText('carries the iterations to convergence');
});
