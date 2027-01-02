/**
 * HTA page, section "Evidence to model": subgroups, one pooled effect per subgroup. Each subgroup's cost per QALY is compared with an independent
 * hand-written Markov recursion made in this file; the test for subgroup differences is computed by hand (Cochran Q between subgroups; for 3 subgroups the
 * chi-square tail on 2 degrees of freedom is exp(-Q/2)). The engine is compared with a base-R fixture in unit/hta-pooled-subgroup-r-validation.test.mjs.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
function watch(page) { const errs = []; page.on('pageerror', (e) => errs.push(e.message)); return errs; }
const run = (page) => page.locator('#pm-run').dispatchEvent('click');
async function open(page) {
  await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await page.goto(BASE + '/HTA/index.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!window.HtaPooledModelUI && !!window.PooledSubgroup)).toBe(true);
  await page.click('#btn-demo'); await page.locator('.nav-item[data-section="pooled-model"]').click();
  await expect(page.locator('#section-pooled-model')).toBeVisible();
}
const W = (c, N) => c === 'life-table' ? Array.from({ length: N + 1 }, (_, t) => (t === 0 || t === N ? 0.5 : 1)) : c === 'beginning' ? Array.from({ length: N + 1 }, (_, t) => (t < N ? 1 : 0)) : Array.from({ length: N + 1 }, (_, t) => (t >= 1 ? 1 : 0));
// independent model: x_{t+1} = x_t P, cost and QALY sums with the counting weights and discounting (1 + r)^-t
function arm(pe, dBg, dProg, cW, cP, uW, uP, s) {
  const N = s.horizon, w = W(s.counting, N); let x = [1, 0, 0], cost = 0, qaly = 0;
  for (let t = 0; t <= N; t++) { cost += w[t] * (x[0] * cW + x[1] * cP) / Math.pow(1 + s.discountCosts, t); qaly += w[t] * (x[0] * uW + x[1] * uP) / Math.pow(1 + s.discountQalys, t); x = [x[0] * (1 - pe - dBg), x[0] * pe + x[1] * (1 - dProg), x[0] * dBg + x[1] * dProg + x[2]]; }
  return { cost, qaly };
}

// extra cost and extra QALYs of the new treatment for a given pooled ratio, by the independent recursion
function effect(spec, ratio) {
  const b = spec.baseline, c = spec.costs, u = spec.utilities, m = spec.effect.measure;
  const p1 = m === 'HR' ? 1 - Math.pow(1 - b.pEvent, ratio) : m === 'RR' ? Math.min(1, b.pEvent * ratio) : (b.pEvent * ratio / (1 - b.pEvent + b.pEvent * ratio));
  const a = arm(p1, b.dBg, b.dProg, c.well + c.drugInt, c.prog, u.well, u.prog, spec.settings), k = arm(b.pEvent, b.dBg, b.dProg, c.well + c.drugComp, c.prog, u.well, u.prog, spec.settings);
  return { dC: a.cost - k.cost, dQ: a.qaly - k.qaly };
}
const num = (t) => Number(String(t).replace(/[^0-9.\-]/g, ''));
const LINES = 'Younger than 65; 0.55; 0.40; 0.76; 6\nAged 65 or older; 0.92; 0.70; 1.21; 5\nWomen; 0.70; 0.50; 0.98; 4';

test('subgroups: each subgroup cost per QALY equals an independent hand model; the test for a difference is computed by hand; the hand-off carries them; a new run clears them', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.selectOption('#pm-ci', 'hk'); await page.fill('#pm-iter', '200'); await page.locator('#pm-iter').blur();
  await expect(page.locator('#pm-sg-out')).toBeHidden();
  await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-sg-card')).toBeVisible();
  const spec = await page.evaluate(() => window.HtaPooledModelUI.last().spec);
  await page.fill('#sg-lines', LINES); await page.locator('#sg-lines').blur(); await page.locator('#sg-run').click(); await expect(page.locator('#pm-sg-out')).toBeVisible(); await expect(page.locator('#pm-sg-msg')).toHaveText('');
  const rows = await page.locator('#pm-sg-rows tr').evaluateAll((trs) => trs.map((tr) => Array.from(tr.children).map((td) => td.textContent))); expect(rows.length).toBe(4); expect(rows[0][0]).toContain('All');
  const groups = [['Younger than 65', 0.55, 0.40, 0.76, 6], ['Aged 65 or older', 0.92, 0.70, 1.21, 5], ['Women', 0.70, 0.50, 0.98, 4]];
  // Hartung-Knapp is selected: the standard error uses t with k - 1 degrees of freedom; the page has the quantile function of the engine, the hand model uses a table value
  const T = { 6: 2.5705818366, 5: 2.7764451052, 4: 3.1824463053 };   // qt(0.975, k - 1), k = 6, 5, 4 -> df 5, 4, 3 ... (df = k - 1)
  const se = groups.map(([, , lo, hi, k]) => (Math.log(hi) - Math.log(lo)) / (2 * T[k])), l = groups.map((g) => Math.log(g[1]));
  groups.forEach((g, i) => { const e = effect(spec, g[1]); expect(rows[i + 1][0]).toBe(g[0]); expect(Math.abs(num(rows[i + 1][3]) - e.dC), g[0] + ' extra cost').toBeLessThanOrEqual(0.51); expect(Math.abs(num(rows[i + 1][4]) - e.dQ), g[0] + ' extra QALYs').toBeLessThanOrEqual(0.0006);
    if (e.dC > 0 && e.dQ > 0) expect(Math.abs(num(rows[i + 1][2]) - e.dC / e.dQ), g[0] + ' cost per QALY').toBeLessThanOrEqual(0.51 + 0.001 * e.dC / e.dQ * 0); });
  const w = se.map((s) => 1 / (s * s)), lb = w.reduce((a, x, i) => a + x * l[i], 0) / w.reduce((a, x) => a + x, 0), Q = w.reduce((a, x, i) => a + x * (l[i] - lb) ** 2, 0), p = Math.exp(-Q / 2);
  const txt = await page.locator('#pm-sg-test').textContent(), mq = txt.match(/Q = ([0-9.]+) on 2 degrees of freedom, p = (<?[0-9]+(?:\.[0-9]+)?)/); expect(mq, txt).toBeTruthy();
  expect(Math.abs(Number(mq[1]) - Q)).toBeLessThanOrEqual(0.006); expect(mq[2].startsWith('<') ? p : Math.abs(Number(mq[2]) - p)).toBeLessThanOrEqual(mq[2].startsWith('<') ? 0.0001 : 0.00006);
  await expect(page.locator('#pm-sg-note')).toContainText('exploratory');
  const h = JSON.parse(await page.inputValue('#pm-handoff')); expect(h.subgroups.rows.map((r) => r.name)).toEqual(groups.map((g) => g[0])); expect(h.subgroups.effect_interval_method).toBe('hartung_knapp'); expect(h.subgroups.exploratory).toBe(true); expect(h.subgroups.source).toBe('typed_by_user');
  expect(h.subgroups.difference_test.df).toBe(2); expect(Math.abs(h.subgroups.difference_test.q - Q)).toBeLessThanOrEqual(1e-6 * Math.max(1, Q)); expect(h.nice_reference_case_flags).toEqual(expect.arrayContaining(['subgroup_effects_typed_by_user', 'subgroup_results_exploratory']));
  expect(h.icer_per_qaly, 'the overall fields are untouched').toBeTruthy(); const st = await page.evaluate(() => JSON.parse(localStorage.getItem('hta-handoff-v1')).handoff); expect(st.subgroups.rows.length).toBe(3);
  // a second subgroup run does not duplicate the flags
  await page.locator('#sg-run').click(); const h2 = JSON.parse(await page.inputValue('#pm-handoff')); expect(h2.nice_reference_case_flags.filter((f) => f === 'subgroup_results_exploratory').length).toBe(1);
  // editing the subgroup text makes the shown results stale: they go from the page, the hand-off and storage until the subgroups are run again
  await page.locator('#sg-lines').fill(LINES + '\nX; 1; 0.5; 2'); await expect(page.locator('#pm-sg-out')).toBeHidden(); await expect(page.locator('#pm-sg-msg')).toContainText('Subgroups changed');
  expect(JSON.parse(await page.inputValue('#pm-handoff')).subgroups).toBeUndefined(); expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hta-handoff-v1')).handoff.subgroups)).toBeUndefined();
  expect(JSON.parse(await page.inputValue('#pm-handoff')).nice_reference_case_flags.filter((f) => /^subgroup_/.test(f))).toEqual([]);
  await page.locator('#sg-lines').fill(LINES); await page.locator('#sg-run').click(); await expect(page.locator('#pm-sg-out')).toBeVisible(); expect(JSON.parse(await page.inputValue('#pm-handoff')).subgroups.rows.length).toBe(3);
  // a comma is not a separator and decimals with a comma are refused, never read as two numbers
  await page.locator('#sg-lines').fill('A,1,0.5,1,5'); await page.locator('#sg-run').click(); await expect(page.locator('#pm-sg-msg')).toContainText('not a separator'); await expect(page.locator('#pm-sg-out')).toBeHidden();
  await page.locator('#sg-lines').fill(LINES); await page.locator('#sg-run').click(); await expect(page.locator('#pm-sg-out')).toBeVisible();
  // a new model run clears the subgroup results, the hand-off block and storage
  await page.locator('#pm-iter').blur(); await run(page); await expect(page.locator('#pm-sg-out')).toBeHidden(); expect(JSON.parse(await page.inputValue('#pm-handoff')).subgroups).toBeUndefined();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hta-handoff-v1')).handoff.subgroups)).toBeUndefined();
  expect(errs).toEqual([]);
});

test('subgroups: refusals name the line, a Hartung-Knapp interval needs the number of studies, a refused run leaves no earlier results; tree and survival work and a subgroup with the overall ratio reproduces the overall row', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.fill('#pm-iter', '200'); await page.locator('#pm-iter').blur(); await run(page); await expect(page.locator('#pm-message')).toHaveText('');
  const bad = async (text, re) => { await page.fill('#sg-lines', text); await page.locator('#sg-lines').blur(); await page.locator('#sg-run').click(); await expect(page.locator('#pm-sg-msg')).toContainText(re); await expect(page.locator('#pm-sg-out')).toBeHidden(); };
  await page.fill('#sg-lines', 'A; 0.6; 0.4; 0.9'); await page.locator('#sg-lines').blur(); await page.locator('#sg-run').click(); await expect(page.locator('#pm-sg-out')).toBeVisible();
  await bad('', 'at least one'); await bad('A; 0.6; 0.4; 0.9\nB; x; 0.4; 0.9', 'Line 2'); await bad('A; 0.6; 0.7; 0.9', '0 < lower'); await bad('A; 0.6; 0.4; 0.9\na; 0.6; 0.4; 0.9', 'used twice'); await bad('A; 0.6; 0.4; 0.9; 1.5', 'whole number');
  expect(JSON.parse(await page.inputValue('#pm-handoff')).subgroups, 'a refused run leaves no earlier block').toBeUndefined();
  await page.selectOption('#pm-ci', 'hk'); await page.locator('#pm-iter').blur(); await run(page); await bad('A; 0.6; 0.4; 0.9', 'number of studies');
  await page.selectOption('#pm-ci', 'z'); await page.locator('#pm-iter').blur();
  for (const type of ['tree', 'psm']) {
    await page.selectOption('#pm-model-type', type); await page.locator('#pm-iter').blur(); await run(page); await expect(page.locator('#pm-message'), type).toHaveText('');
    const ratio = await page.inputValue('#pm-ratio'), lo = await page.inputValue('#pm-lo'), hi = await page.inputValue('#pm-hi');
    await page.fill('#sg-lines', `Same as overall; ${ratio}; ${lo}; ${hi}\nStronger; ${(Number(ratio) * 0.8).toFixed(3)}; ${(Number(lo) * 0.7).toFixed(3)}; ${(Number(hi) * 0.9).toFixed(3)}`); await page.locator('#sg-lines').blur(); await page.locator('#sg-run').click(); await expect(page.locator('#pm-sg-msg'), type).toHaveText(''); await expect(page.locator('#pm-sg-out'), type).toBeVisible();
    const rows = await page.locator('#pm-sg-rows tr').evaluateAll((trs) => trs.map((tr) => Array.from(tr.children).map((td) => td.textContent))); expect(rows.length, type).toBe(3);
    expect(rows[1][2], type + ': a subgroup with the overall ratio gives the overall cost per QALY').toBe(rows[0][2]); expect(rows[1][5], type + ' net benefit').toBe(rows[0][5]);
    expect(rows[2][4], type + ': a stronger effect changes the extra QALYs').not.toBe(rows[0][4]);
    const h = JSON.parse(await page.inputValue('#pm-handoff')); expect(h.subgroups.rows.length, type).toBe(2);
  }
  expect(errs).toEqual([]);
});
