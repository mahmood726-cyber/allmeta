/**
 * HTA page, section "Evidence to model": one-way and two-way sensitivity analysis, tornado and thresholds (Markov model).
 * The numbers on the page are compared with an independent hand-written Markov recursion made in this file (a matrix recursion with the
 * three state-counting rules), not with the page's own engine. The engine is compared with a base-R fixture and dampack in
 * unit/hta-pooled-sensitivity-r-validation.test.mjs.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
function watch(page) { const errs = []; page.on('pageerror', (e) => errs.push(e.message)); return errs; }
const run = (page) => page.locator('#pm-run').dispatchEvent('click');
async function open(page) {
  await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await page.goto(BASE + '/HTA/index.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!window.HtaPooledModelUI && !!window.PooledSensitivity)).toBe(true);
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
function delta(spec, ov, wtp) {
  const b = spec.baseline, c = spec.costs, u = spec.utilities, v = Object.assign({ ratio: Math.exp(spec.effect.logEst), pEvent: b.pEvent, dBg: b.dBg, dProg: b.dProg, drugInt: c.drugInt, drugComp: c.drugComp, cWell: c.well, cProg: c.prog, uWell: u.well, uProg: u.prog }, ov);
  const p1 = spec.effect.measure === 'HR' ? 1 - Math.pow(1 - v.pEvent, v.ratio) : spec.effect.measure === 'RR' ? Math.min(1, v.pEvent * v.ratio) : (v.pEvent * v.ratio / (1 - v.pEvent + v.pEvent * v.ratio));
  const a = arm(p1, v.dBg, v.dProg, v.cWell + v.drugInt, v.cProg, v.uWell, v.uProg, spec.settings), c0 = arm(v.pEvent, v.dBg, v.dProg, v.cWell + v.drugComp, v.cProg, v.uWell, v.uProg, spec.settings);
  return wtp * (a.qaly - c0.qaly) - (a.cost - c0.cost);
}
const num = (t) => Number(String(t).replace(/[^0-9.\-]/g, ''));

test('sensitivity: the tornado, the thresholds and the two-way grid equal an independent hand model; the hand-off carries them', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  // blur the box before Run: a real click on Run blurs it first; dispatching the click does not, and a later blur would fire its change event
  await page.selectOption('#pm-direction', 'bad'); await page.fill('#pm-iter', '200'); await page.locator('#pm-iter').blur();
  await expect(page.locator('#pm-sa-card')).toBeHidden();
  await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-sa-card')).toBeVisible(); await expect(page.locator('#pm-sa-ranges tr')).toHaveCount(10);
  const spec = await page.evaluate(() => window.HtaPooledModelUI.last().spec);
  await expect(page.locator('#sa-lo-ratio')).toHaveValue(String(Number((await page.inputValue('#pm-lo')).length ? Number(await page.inputValue('#pm-lo')).toPrecision(10) : 0)));
  await expect(page.locator('#sa-lo-drugInt')).toHaveValue(String(Number((spec.costs.drugInt * 0.8).toPrecision(10))));
  await page.fill('#sa-wtp', '30000'); await page.fill('#sa-n', '7');
  await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-out')).toBeVisible(); await expect(page.locator('#pm-sa-msg')).toHaveText('');
  const rows = await page.locator('#pm-sa-tornado tr').evaluateAll(trs => trs.map(tr => Array.from(tr.querySelectorAll('td')).map(td => td.textContent)));
  const used = await page.evaluate(() => window.PooledSensitivity.PARAMS.filter(p => document.getElementById('sa-use-' + p.key).checked).map(p => ({ key: p.key, label: p.label, lo: Number(document.getElementById('sa-lo-' + p.key).value), hi: Number(document.getElementById('sa-hi-' + p.key).value) })));
  expect(rows.length).toBe(used.length); expect(used.length).toBeGreaterThanOrEqual(9);
  const hand = used.map(u => { const dl = delta(spec, { [u.key]: u.lo }, 30000), dh = delta(spec, { [u.key]: u.hi }, 30000); return Object.assign({}, u, { dl, dh, swing: Math.abs(dh - dl) }); }).sort((a, b) => b.swing - a.swing);
  let flips = 0;
  hand.forEach((h, i) => { expect(rows[i][0], 'tornado order').toBe(h.label); expect(Math.abs(num(rows[i][2]) - h.dl), h.key + ' low').toBeLessThanOrEqual(0.51); expect(Math.abs(num(rows[i][3]) - h.dh), h.key + ' high').toBeLessThanOrEqual(0.51); expect(rows[i][5]).toBe(h.dl * h.dh < 0 ? 'Yes' : 'No'); if (h.dl * h.dh < 0) flips++; });
  expect(flips, 'at least one input flips the decision in its range, so the threshold check is not vacuous').toBeGreaterThanOrEqual(1);
  // thresholds: at the value shown the hand model is at the edge (the sign changes across it)
  const lis = await page.locator('#pm-sa-thresholds li').allTextContents(); expect(lis.length).toBe(used.length); let checked = 0;
  hand.forEach((h) => { const li = lis.find(t => t.startsWith(h.label + ':')); if (h.dl * h.dh < 0) { const m = li.match(/changes at ([0-9.,\-]+)/); expect(m, li).toBeTruthy(); const x = num(m[1]); const a = delta(spec, { [h.key]: x * (1 - 2e-3) }, 30000), b = delta(spec, { [h.key]: x * (1 + 2e-3) }, 30000); expect(a * b, h.key + ' sign change across ' + x).toBeLessThan(0); checked++; } else expect(li).toContain('no change of decision'); });
  expect(checked).toBe(flips);
  // two-way: ratio x drugInt
  await page.selectOption('#sa-x', 'ratio'); await page.selectOption('#sa-y', 'drugInt'); await page.fill('#sa-g', '9'); await page.locator('#sa-run2').click(); await expect(page.locator('#pm-sa-two-box')).toBeVisible();
  const grid = await page.locator('#pm-sa-two tbody tr').evaluateAll(trs => trs.map(tr => Array.from(tr.children).map(c => c.textContent))); expect(grid.length).toBe(9); expect(grid[0].length).toBe(10);
  const head = await page.locator('#pm-sa-two thead th').allTextContents(); expect(head.length).toBe(9);
  const rr = used.find(u => u.key === 'ratio'), dd = used.find(u => u.key === 'drugInt'); let pos = 0, neg = 0;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) { const x = rr.lo + (rr.hi - rr.lo) * i / 8, y = dd.lo + (dd.hi - dd.lo) * j / 8, d = delta(spec, { ratio: x, drugInt: y }, 30000); expect(Math.abs(num(grid[i][j + 1]) - d), `cell ${i},${j}`).toBeLessThanOrEqual(0.51); if (d > 0) pos++; else neg++; }
  expect(pos > 0 && neg > 0, 'the grid contains both decisions').toBe(true);
  await expect(page.locator('#pm-sa-msg2')).toContainText('% of the 9 x 9 grid favours the new treatment');
  // the hand-off
  const json = JSON.parse(await page.inputValue('#pm-handoff')); for (const k of ['icer_per_qaly', 'nmb_at_30k', 'incremental_cost', 'model_type', 'nice_reference_case_flags']) expect(json, k).toHaveProperty(k);
  const sd = json.sensitivity_deterministic; expect(sd.wtp_per_qaly).toBe(30000); expect(sd.ranges_are_placeholders).toBe(true); expect(sd.one_way).toHaveLength(used.length); expect(sd.tornado_order[0]).toBe(hand[0].key); expect(sd.two_way.rows).toBe(9);
  expect(json.nice_reference_case_flags).toContain('sensitivity_ranges_placeholder_unchanged'); expect(json.nice_reference_case_flags).not.toContain('sensitivity_ranges_typed_by_user');
  // typed ranges change the flag and the numbers
  await page.fill('#sa-hi-cProg', '9000'); await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-out')).toBeVisible();
  const j2 = JSON.parse(await page.inputValue('#pm-handoff')); expect(j2.sensitivity_deterministic.ranges_are_placeholders).toBe(false); expect(j2.nice_reference_case_flags).toContain('sensitivity_ranges_typed_by_user'); expect(j2.nice_reference_case_flags).not.toContain('sensitivity_ranges_placeholder_unchanged'); expect(j2.sensitivity_deterministic.two_way).toBeNull();
  const cp = j2.sensitivity_deterministic.one_way.find(o => o.input === 'cProg'); expect(Math.abs(cp.net_benefit_difference_at_high - delta(spec, { cProg: 9000 }, 30000))).toBeLessThan(1e-6 * Math.max(1, Math.abs(cp.net_benefit_difference_at_high)));
  expect(errs).toEqual([]);
});

test('sensitivity: refusals on the page (low above high, negative willingness to pay, too few points, nothing ticked, two-way without a one-way), off for tree and survival, reset on a new run', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.fill('#pm-iter', '200'); await page.locator('#pm-iter').blur(); await run(page); await expect(page.locator('#pm-sa-card')).toBeVisible();
  await expect(page.locator('#sa-run2'), 'the two-way button appears only after a one-way run').toBeHidden();
  await page.fill('#sa-lo-drugInt', '9000'); await page.fill('#sa-hi-drugInt', '3000'); await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-msg')).toContainText('low value below its high'); await expect(page.locator('#pm-sa-out')).toBeHidden();
  await page.fill('#sa-lo-drugInt', '3000'); await page.fill('#sa-hi-drugInt', '9000'); await page.fill('#sa-wtp', '-5'); await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-msg')).toContainText('willingness to pay');
  await page.fill('#sa-wtp', '30000'); await page.fill('#sa-n', '2'); await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-msg')).toContainText('from 3 to 101');
  await page.fill('#sa-n', '5'); await page.fill('#sa-hi-uWell', '1.5'); await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-msg')).toContainText('from 0 to 1');
  await page.fill('#sa-hi-uWell', '0.95'); await page.fill('#sa-lo-uWell', ''); await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-msg')).toContainText('Give a low and a high');
  await page.fill('#sa-lo-uWell', '0.7'); await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-out')).toBeVisible();
  await page.locator('#sa-use-ratio').uncheck(); await page.selectOption('#sa-x', 'ratio'); await page.selectOption('#sa-y', 'drugInt'); await page.locator('#sa-run2').click(); await expect(page.locator('#pm-sa-msg2')).toContainText('ticked in the table');
  // a new model run rebuilds the table (ranges back to the placeholders) and drops the analysis from the hand-off
  await run(page); await expect(page.locator('#pm-sa-out')).toBeHidden(); await expect(page.locator('#sa-use-ratio')).toBeChecked(); expect(JSON.parse(await page.inputValue('#pm-handoff')).sensitivity_deterministic).toBeUndefined();
  for (const type of ['tree', 'psm']) { await page.selectOption('#pm-model-type', type); await run(page); await expect(page.locator('#pm-message'), type).toHaveText(''); await expect(page.locator('#pm-sa-off')).toBeVisible(); await expect(page.locator('#pm-sa-body')).toBeHidden(); expect(JSON.parse(await page.inputValue('#pm-handoff')).sensitivity_deterministic, type).toBeUndefined(); }
  expect(errs).toEqual([]);
});

test('sensitivity: a refused run clears the earlier analysis from the page, the hand-off and storage; a changed willingness to pay blocks the two-way run; the placeholder flag follows the ranges in use', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.fill('#pm-iter', '200'); await page.locator('#pm-iter').blur(); await run(page); await expect(page.locator('#pm-message')).toHaveText('');
  const hand = async () => JSON.parse(await page.inputValue('#pm-handoff')), stored = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('hta-handoff-v1')).handoff; } catch (e) { return null; } });
  await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-out')).toBeVisible();
  expect((await hand()).sensitivity_deterministic).toBeTruthy(); expect((await stored()).sensitivity_deterministic).toBeTruthy();
  // 1. a refused run (low above high) clears everything
  await page.locator('#sa-lo-drugInt').fill('9e9'); await page.locator('#sa-run').click();
  await expect(page.locator('#pm-sa-msg')).not.toHaveText(''); await expect(page.locator('#pm-sa-out')).toBeHidden();
  expect((await hand()).sensitivity_deterministic, 'hand-off cleared').toBeUndefined(); expect((await stored()).sensitivity_deterministic, 'storage cleared').toBeUndefined();
  expect(((await hand()).nice_reference_case_flags || []).filter(f => /^sensitivity_/.test(f)), 'flags cleared').toEqual([]);
  // 2. a blank bound refuses and clears as well
  await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-out')).toBeHidden();   // still refused (9e9 above the high value)
  await page.locator('#sa-lo-drugInt').fill(''); await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-msg')).toContainText('low and a high'); await expect(page.locator('#pm-sa-out')).toBeHidden();
  // 3. defaults back: the run works again; two-way at another willingness to pay is refused until the one-way run is repeated
  await page.locator('#pm-iter').blur(); await run(page); await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-out')).toBeVisible();
  expect((await hand()).sensitivity_deterministic.ranges_are_placeholders).toBe(true);
  await page.locator('#sa-wtp').fill('100000'); await page.selectOption('#sa-x', 'ratio'); await page.selectOption('#sa-y', 'drugInt'); await page.locator('#sa-run2').click();
  await expect(page.locator('#pm-sa-msg2')).toContainText('run the one-way analysis again'); expect((await hand()).sensitivity_deterministic.wtp_per_qaly).toBe(30000);
  await page.locator('#sa-run').click(); await page.locator('#sa-run2').click(); await expect(page.locator('#pm-sa-two-box')).toBeVisible(); expect((await hand()).sensitivity_deterministic.wtp_per_qaly).toBe(100000);
  // 4. the flag follows the ranges in use: edit a range for the two-way run, then restore it, then run a rejected two-way
  const orig = await page.inputValue('#sa-hi-ratio'); await page.locator('#sa-hi-ratio').fill('1.5'); await page.locator('#sa-run2').click();
  expect((await hand()).sensitivity_deterministic.ranges_are_placeholders, 'edited range -> typed').toBe(false); expect((await hand()).nice_reference_case_flags).toContain('sensitivity_ranges_typed_by_user');
  await page.locator('#sa-hi-ratio').fill(orig); await page.locator('#sa-run2').click();
  expect((await hand()).sensitivity_deterministic.ranges_are_placeholders, 'restored range -> placeholder again').toBe(true); expect((await hand()).nice_reference_case_flags).toContain('sensitivity_ranges_placeholder_unchanged');
  await page.locator('#sa-hi-ratio').fill('-1'); await page.locator('#sa-run2').click(); await expect(page.locator('#pm-sa-msg2')).not.toHaveText('');
  expect((await hand()).sensitivity_deterministic.ranges_are_placeholders, 'a rejected two-way run leaves the one-way flag').toBe(true); expect((await hand()).sensitivity_deterministic.two_way).toBeNull();
  // 5. an input typed as 0 can be varied once the user gives it a range
  await page.locator('#sa-hi-ratio').fill(orig);
  await page.fill('#pm-c-well', '0'); await page.locator('#pm-se-cwell').evaluate((el) => { el.value = '0'; }); await page.locator('#pm-c-well').blur(); await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#sa-use-cWell')).toBeEnabled(); await expect(page.locator('#sa-use-cWell')).not.toBeChecked();
  await page.locator('#sa-use-cWell').check(); await page.locator('#sa-lo-cWell').fill('0'); await page.locator('#sa-hi-cWell').fill('2000'); await page.locator('#sa-run').click(); await expect(page.locator('#pm-sa-out')).toBeVisible();
  expect((await hand()).sensitivity_deterministic.one_way.map(r => r.input)).toContain('cWell');
  expect(errs).toEqual([]);
});
