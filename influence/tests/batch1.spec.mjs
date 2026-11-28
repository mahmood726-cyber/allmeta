/**
 * Parity batch 1 in the real page (rendered DOM, visible controls, real downloads).
 * Run from influence/tests with @playwright/test resolvable:
 *   ALM_BASE_URL=http://127.0.0.1:18282 npx playwright test -c batch1.config.mjs
 * No metafor reference value is used here.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const KEYS = ['rstudent', 'dffits', 'cook', 'covr', 'tau2del', 'qedel', 'hat', 'weight', 'dfbetas'];
const FIELD = { rstudent: 'resid', dffits: 'dffits', cook: 'cooksD', covr: 'covRatio', tau2del: 'loo_tau2', qedel: 'loo_Q', hat: 'hat', weight: 'weight', dfbetas: 'dfbetas' };
async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/influence/index.html');
  await page.waitForFunction(() => typeof window._almLastDiag === 'function' && document.querySelectorAll('#body tr').length > 0);
  return errors;
}
async function openPanel(page) { await page.locator('#par-panel > summary').click(); await expect(page.locator('#par-idx-rstudent')).toBeVisible(); }
const marks = (page, id) => page.locator(`#${id} g.par-mark`).evaluateAll(els => els.map(e => ({ i: Number(e.dataset.i), v: Number(e.dataset.value), infl: e.dataset.influential, label: e.dataset.label })));

test('collapsed by default; existing plots and tables untouched by opening it', async ({ page }) => {
  const errors = await open(page);
  expect(await page.locator('#par-panel').evaluate(e => e.tagName === 'DETAILS' && !e.open)).toBe(true);
  const grab = () => page.evaluate(() => ['model-summary', 'diag-table', 'loo-plot', 'influence-plot', 'baujat-plot', 'radial-plot', 'radial-summary'].map(id => document.getElementById(id).outerHTML).join('\n') + JSON.stringify(window.__almResults()) + window.__almInfluenceStudyCsv());
  const a = await grab(); await openPanel(page); expect(await grab()).toBe(a); expect(errors).toEqual([]);
});
test('nine panels draw one mark per study with the page\'s own values, flags and lines', async ({ page }) => {
  const errors = await open(page); await openPanel(page);
  const { diag, full } = await page.evaluate(() => ({ diag: window._almLastDiag(), full: window._almLastInfluence() }));
  for (const key of KEYS) {
    const m = await marks(page, 'par-idx-' + key);
    expect(m.map(x => x.i)).toEqual(diag.map((_, i) => i));
    expect(m.map(x => x.v)).toEqual(diag.map(d => d[FIELD[key]]));
    expect(m.map(x => x.infl)).toEqual(diag.map(d => String(d.influential)));
    expect(m.map(x => x.label)).toEqual(diag.map((_, i) => String(i + 1)));
  }
  const L = await page.locator('#par-idx-qedel line.par-line').evaluateAll(e => e.map(x => [x.dataset.line, Number(x.dataset.value)]));
  expect(L).toEqual([['full', full.Q], ['df', full.df]]);
  expect(errors).toEqual([]);
});
test('options: panel choice, labels, linear/log, influential only, digits', async ({ page }) => {
  await open(page); await openPanel(page);
  await page.locator('#par-idx-select').selectOption(['cook', 'dfbetas']);
  for (const key of KEYS) (await page.locator(`#par-idx-${key} g.par-mark`).count()) === (['cook', 'dfbetas'].includes(key) ? 10 : 0) || expect(key).toBe('drawn only when selected');
  await page.locator('#par-idx-label').selectOption('name');
  expect((await marks(page, 'par-idx-cook')).map(x => x.label)[5]).toBe('Outlier');
  await page.locator('#par-idx-select').selectOption('covr');
  const scale = () => page.locator('#par-idx-covr g.par-axis[data-axis="y"]').getAttribute('data-scale');
  expect(await scale()).toBe('log'); await page.locator('#par-idx-logcov').uncheck(); expect(await scale()).toBe('linear');
  const n = await page.evaluate(() => window._almLastDiag().filter(d => d.influential).length);
  await expect(page.locator('#par-infl-table tbody tr[data-i]')).toHaveCount(10);
  await page.locator('#par-idx-infonly').check();
  await expect(page.locator('#par-infl-table tbody tr[data-i]')).toHaveCount(n);
  await page.locator('#par-digits').fill('7');
  const bad = await page.locator('#par-infl-table td[data-key="rstudent_z"], #par-infl-table td[data-key="qe_del"]').evaluateAll(t => t.filter(x => x.textContent !== Number(x.dataset.value).toFixed(7)).length);
  expect(bad).toBe(0);
  // The existing table keeps its own digits.
  await expect(page.locator('#body tr').first().locator('td').nth(4)).toHaveText(/^-?\d+\.\d\d$/);
});
test('bad digits or limits: message, no numbers, no export; fixed again when corrected', async ({ page }) => {
  await open(page); await openPanel(page);
  for (const [id, bad, good, msg] of [['par-digits', '99', '4', /digits/i], ['par-baujat-xlim', '5,1', '', /x limits/i], ['par-baujat-ylim', 'a', '0, 2', /y limits/i]]) {
    await page.locator('#' + id).fill(bad);
    await expect(page.locator('#par-idx-note')).toContainText(msg);
    expect(await page.locator('#par-panel g.par-mark, #par-infl-table tr[data-i]').count()).toBe(0);
    expect(await page.evaluate(() => { try { window.__almInfluenceParity(); return 'exported'; } catch (e) { return 'refused'; } })).toBe('refused');
    await page.locator('#' + id).fill(good);
    await expect(page.locator('#par-infl-table tr[data-i]')).toHaveCount(10);
  }
});
test('Baujat copy: symbol, limits, labels, grid; the existing Baujat plot does not move', async ({ page }) => {
  await open(page); await openPanel(page);
  const before = await page.locator('#baujat-plot').innerHTML();
  const bj = await page.evaluate(() => window.__almBaujat);
  const m = await page.locator('#par-baujat g.par-mark').evaluateAll(e => e.map(x => [Number(x.dataset.x), Number(x.dataset.y), x.querySelector('text').textContent]));
  expect(m).toEqual(bj.x.map((x, i) => [x, bj.y[i], String(i + 1)]));
  await page.locator('#par-baujat-symbol').selectOption('label');
  await expect(page.locator('#par-baujat g.par-mark text').nth(5)).toHaveText('Outlier');
  await page.locator('#par-baujat-symbol').selectOption('point');
  await expect(page.locator('#par-baujat g.par-mark circle')).toHaveCount(10);
  await page.locator('#par-baujat-xlim').fill('0, 4'); await page.locator('#par-baujat-ylim').fill('-1, 3');
  await page.locator('#par-baujat-xlab').fill('X & <b>'); await page.locator('#par-baujat-ylab').fill('Why'); await page.locator('#par-baujat-grid').check();
  const ax = await page.locator('#par-baujat g.par-axis').evaluateAll(e => e.map(x => [x.dataset.axis, x.dataset.lo, x.dataset.hi]));
  expect(ax).toEqual([['x', '0', '4'], ['y', '-1', '3']]);
  await expect(page.locator('#par-baujat')).toContainText('X & <b>'); expect(await page.locator('#par-baujat .par-grid').count()).toBeGreaterThan(0);
  await expect(page.locator('#par-baujat g.par-mark')).toHaveCount(10);
  expect(await page.locator('#baujat-plot').innerHTML()).toBe(before);
});
test('no stale output: editing the input clears the new results, an option cannot revive them, a refused input shows none', async ({ page }) => {
  await open(page); await openPanel(page);
  const n = () => page.locator('#par-panel g.par-mark, #par-infl-table tr[data-i]').count();
  expect(await n()).toBeGreaterThan(0);
  const src = page.locator('#src'), data = await src.inputValue();
  await src.fill(data + '\n0.3, 0.1, New');
  expect(await n()).toBe(0);
  await page.locator('#par-digits').fill('2'); expect(await n()).toBe(0);
  expect(await page.evaluate(() => { try { window.__almInfluenceParity(); return 1; } catch (e) { return e.message; } })).toMatch(/Run the analysis/);
  await page.locator('#btn-run').click();
  await expect(page.locator('#par-infl-table tr[data-i]')).toHaveCount(11);
  await src.evaluate(el => { el.value += '\n0.1, 0.1, Silent'; }); // value set without an event
  await page.locator('#par-digits').fill('3'); expect(await n()).toBe(0);
  await src.fill('rubbish'); await page.locator('#btn-run').click(); expect(await n()).toBe(0);
  await src.fill(data); await page.locator('#btn-run').click(); expect(await n()).toBeGreaterThan(0);
});
test('downloads: JSON, CSV and R; the R script can be rebuilt from the JSON alone; line map skips blank lines', async ({ page }) => {
  await open(page); await openPanel(page);
  await page.locator('#src').fill('0.1, 0.10, =A\n\n0.3, 0.12, B\n0.25, 0.08, "C"\n\n0.9, 0.1, D\n'); await page.locator('#btn-run').click();
  const get = async id => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#' + id).click()]); return [d.suggestedFilename(), readFileSync(await d.path(), 'utf8')]; };
  const [jn, j] = await get('par-export-json'), [cn, c] = await get('par-export-csv'), [rn, r] = await get('par-export-r');
  expect([jn, cn, rn]).toEqual(['influence-parity.json', 'influence-parity-studies.csv', 'influence-parity.R']);
  const x = JSON.parse(j);
  expect(x).toEqual(await page.evaluate(() => window.__almInfluenceParity()));
  expect(x.model.retained_input_lines).toEqual([1, 3, 4, 6]); expect(x.input.map(a => a.yi)).toEqual([0.1, 0.3, 0.25, 0.9]);
  expect(x.studies.map(s => s.dfbetas)).toEqual(await page.evaluate(() => window._almLastDiag().map(d => d.dfbetas)));
  expect(c.split('\r\n')[1].startsWith("'=A,1,")).toBe(true); expect(c.trim().split('\r\n')).toHaveLength(5);
  const ctx = vm.createContext({ globalThis: {} });
  vm.runInContext(readFileSync(new URL('../r-script.js', import.meta.url), 'utf8'), ctx);
  expect(ctx.globalThis.AlmInfluenceR.buildParity(x)).toBe(r);
});
test('autosave payload and the existing download list are unchanged', async ({ page }) => {
  await open(page); await openPanel(page);
  await page.locator('#src').press('End');
  await page.locator('#src').type(' ');
  await page.waitForFunction(() => localStorage.getItem('alm-autosave:influence'));
  const keys = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('alm-autosave:influence')).values));
  expect(keys.filter(k => k.startsWith('par-'))).toEqual([]);
  expect(await page.locator('#alm-plot-mount input[type=checkbox]').evaluateAll(e => e.map(x => x.value))).toEqual(['loo', 'influence', 'baujat', 'radial']);
});
test('new plots download from their own list', async ({ page }) => {
  await open(page); await openPanel(page);
  await page.locator('#par-idx-select').selectOption(['cook']);
  const own = page.locator('#par-panel .par-plot-mount');
  await own.locator('select').first().selectOption('svg');
  const [d] = await Promise.all([page.waitForEvent('download'), own.getByRole('button', { name: "Download Cook's distance (index plot)", exact: true }).click()]);
  expect(d.suggestedFilename()).toBe('influence-parity-cook.svg');
  expect(readFileSync(await d.path(), 'utf8')).toContain('par-mark');
});
test('k = 200 with long names: every label printed, no console error, page does not scroll sideways', async ({ page }) => {
  const errors = await open(page); await openPanel(page);
  await page.locator('#src').fill(Array.from({ length: 200 }, (_, i) => `${Math.sin(i) / 3}, ${0.05 + (i % 7) / 50}, A fairly long study name number ${i}`).join('\n'));
  await page.locator('#btn-run').click();
  await page.locator('#par-idx-label').selectOption('name');
  expect(await page.locator('#par-idx-hat g.par-tick[data-axis="x"] text').evaluateAll(t => t.filter(x => /long study name number \d+$/.test(x.textContent)).length)).toBe(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  expect(errors).toEqual([]);
});
// ---- p11fix (independent review, 27 Nov 2026) ----
test('p11fix P2: SE 1e-160 is refused without any console error (no plot built from the refused fit)', async ({ page }) => {
  const errors = await open(page); await openPanel(page);
  await page.locator('#src').fill('0.1, 1e-160\n0.5, 1\n0.2, 1'); await page.locator('#btn-run').click();
  await expect(page.locator('#input-error')).toBeVisible();
  expect(await page.locator('#par-panel g.par-mark, #par-infl-table tr[data-i]').count()).toBe(0);
  expect(errors).toEqual([]);
});
test('p11fix P2: a 3000-character study name does not widen the page; the full name stays available', async ({ page }) => {
  const errors = await open(page); await openPanel(page);
  const long = 'W'.repeat(3000);
  await page.locator('#src').fill(`0.1, 0.2, ${long}\n0.5, 0.3, b\n0.2, 0.3, c`); await page.locator('#btn-run').click();
  // The existing tables that print the name (#diag-table, #radial-summary; unchanged by this batch) already widen the page with
  // such a name, on main too; they are hidden for the measurement so that only the new panel can widen the page.
  await page.evaluate(() => { document.getElementById('diag-table').closest('.table-wrap').style.display = 'none'; document.getElementById('radial-summary').style.display = 'none'; });
  for (const [lab, sym] of [['number', 'number'], ['name', 'label']]) {
    await page.locator('#par-idx-label').selectOption(lab); await page.locator('#par-baujat-symbol').selectOption(sym);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
  expect(await page.locator('#par-infl-table th[scope=row]').first().getAttribute('title')).toBe(long);
  expect(await page.locator('#par-idx-hat g.par-mark').first().getAttribute('data-label')).toBe(long);
  const j = await page.evaluate(() => window.__almInfluenceParity());
  expect(j.input[0].study).toBe(long); expect(j.studies[0].study).toBe(long);
  expect(errors).toEqual([]);
});
test('p11fix (agy check 2): radial plot y range holds the +-2 band when the pooled effect is negative', async ({ page }) => {
  const errors = await open(page);
  for (const sign of [-1, 1]) {
    await page.locator('#src').fill([1.0, 1.2, 0.8, 1.1].map((e, i) => `${sign * e}, 0.1, S${i + 1}`).join('\n')); await page.locator('#btn-run').click();
    const ys = await page.locator('#radial-plot line').evaluateAll(ls => ls.flatMap(l => [Number(l.getAttribute('y1')), Number(l.getAttribute('y2'))]));
    expect(ys.length).toBeGreaterThan(0);
    for (const y of ys) { expect(y).toBeGreaterThanOrEqual(20 - 1e-9); expect(y).toBeLessThanOrEqual(258 + 1e-9); } // padT .. padT + ph
  }
  expect(errors).toEqual([]);
});
