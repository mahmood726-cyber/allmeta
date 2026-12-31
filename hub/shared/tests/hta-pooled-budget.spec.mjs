/**
 * HTA page, section "Evidence to model", Markov model with the optional budget impact: the yearly cost trace of the model goes
 * through the page's BudgetImpactEngine. The numbers on the page are compared with a hand calculation made here (a cohort model and
 * the ISPOR arithmetic written out again), and the engine is compared with R in unit/hta-pooled-budget-r-validation.test.mjs.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
function watch(page) { const errs = []; page.on('pageerror', (e) => errs.push(e.message)); return errs; }
const run = (page) => page.locator('#pm-run').dispatchEvent('click');
async function open(page) {
  await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await page.goto(BASE + '/HTA/index.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!window.HtaPooledModelUI && !!window.PooledBudget)).toBe(true);
  await page.click('#btn-demo'); await page.locator('.nav-item[data-section="pooled-model"]').click();
  await expect(page.locator('#section-pooled-model')).toBeVisible();
}
// a cohort model written out again: states at times 0..N, cost of model year k from the states at its start (counting "beginning");
// the cohort that starts in budget year s is in model year y - s + 1 in budget year y
function handBudget({ p0, ratio, dBg, dProg, cWell, cProg, dInt, dComp, N, H, eligible, uptake, dr, mode }) {
  const p1 = 1 - Math.pow(1 - p0, ratio);
  const yearly = (p, drug) => { let w = 1, g = 0; const out = []; for (let y = 1; y <= N; y++) { out.push(w * (cWell + drug) + g * cProg); const nw = w * (1 - p - dBg), ng = g * (1 - dProg) + w * p; w = nw; g = ng; } return out; };
  const yi = yearly(p1, dInt), yc = yearly(p0, dComp), rows = [];
  for (let y = 1; y <= H; y++) {
    let without = 0, withNew = 0, onNew = 0;
    for (let s = 1; s <= y; s++) { const st = mode === 'new' || s === 1 ? eligible : 0, pat = Math.floor(st * uptake[s - 1] + 0.5), k = y - s; without += st * yc[k]; withNew += pat * yi[k] + (st - pat) * yc[k]; onNew += pat; }
    rows.push({ pat: onNew, without, withNew, inc: withNew - without, disc: (withNew - without) / Math.pow(1 + dr, y - 1) });
  }
  return { yi, yc, rows, total: rows.reduce((s, r) => s + r.inc, 0), totalDisc: rows.reduce((s, r) => s + r.disc, 0) };
}

test('budget impact: the page table equals a hand calculation with each cohort at its own model year; year 1 equals the hand-off at 100% uptake', async ({ page }) => {
  test.setTimeout(150000);
  const errs = watch(page); await open(page);
  await expect(page.locator('#pm-bia-card')).toBeVisible();
  await page.selectOption('#pm-direction', 'bad'); await page.selectOption('#pm-measure', 'HR'); await page.selectOption('#pm-counting', 'beginning');
  await page.fill('#pm-horizon', '10'); await page.fill('#pm-iter', '300'); await page.fill('#pm-pop', '1235');
  const input = { p0: 0.15, ratio: 0.7, dBg: 0.02, dProg: 0.2, cWell: 800, cProg: 4000, dInt: 6000, dComp: 500, N: 10, H: 4, eligible: 1235, uptake: [0.2, 0.4, 0.605, 0.8], dr: 0 };
  // no uptake typed: no budget table, the hand-off has the first-year budget at 100% uptake
  await run(page); await expect(page.locator('#pm-results')).toBeVisible(); await expect(page.locator('#pm-bia-box')).toBeHidden();
  const plain = JSON.parse(await page.inputValue('#pm-handoff')); expect(plain.budget_impact).toBeUndefined(); expect(plain.nice_reference_case_flags).not.toContain('budget_impact_cohort_timing');
  const full = handBudget({ ...input, uptake: [1, 1, 1, 1], mode: 'new' }); expect(plain.budget_impact_year1).toBeCloseTo(full.rows[0].inc, 4);
  await expect(page.locator('#pm-handoff-budget')).toContainText('100% uptake');
  // uptake typed as fractions is read as percentages, and the page says so
  await page.fill('#pm-bia-years', '4'); await page.fill('#pm-bia-uptake', '0.2, 0.4, 0.6, 0.8'); await run(page);
  await expect(page.locator('#pm-bia-note')).toContainText('CHECK THE UPTAKE'); await expect(page.locator('#pm-handoff-budget')).toContainText('uptake typed for year 1');
  // typed uptake, new patients each year, no discounting (the default)
  await expect(page.locator('#pm-bia-dr')).toHaveValue('0');
  await page.fill('#pm-bia-years', '4'); await page.fill('#pm-bia-uptake', '20, 40, 60.5, 80'); await run(page);
  await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-bia-box')).toBeVisible(); await expect(page.locator('#pm-bia-rows tr')).toHaveCount(4); await expect(page.locator('#pm-bia-note')).not.toContainText('CHECK THE UPTAKE');
  const h = handBudget({ ...input, mode: 'new' });
  const got = await page.evaluate(() => { const b = window.HtaPooledModelUI.last().bia; return { total: b.total, totalDisc: b.totalDiscounted, year1: b.year1, y100: b.year1At100, rows: b.rows.map(y => ({ pat: y.patientsOnNew, without: y.without, withNew: y.withNew, inc: y.incremental })) }; });
  h.rows.forEach((r, i) => { expect(got.rows[i].pat).toBe(r.pat); expect(got.rows[i].inc).toBeCloseTo(r.inc, 4); expect(got.rows[i].without).toBeCloseTo(r.without, 4); expect(got.rows[i].withNew).toBeCloseTo(r.withNew, 4); });
  expect(got.total).toBeCloseTo(h.total, 3); expect(got.totalDisc).toBeCloseTo(h.total, 3);   // undiscounted by default: the two are the same
  // the year-3 budget is NOT patients-on-new x year-3 cost: the cohorts have different model years (this would be the flat version)
  const flat = (3 * 0 + (h.rows[2].pat)) * (h.yi[2] - h.yc[2]); expect(Math.abs(h.rows[2].inc - flat)).toBeGreaterThan(1000);
  const cells = await page.locator('#pm-bia-rows tr').nth(2).locator('td').allTextContents(); expect(cells[0]).toBe('3'); expect(cells[1].replace(/[^0-9]/g, '')).toBe(String(h.rows[2].pat));
  expect(cells[4].replace(/[^0-9-]/g, '')).toBe(String(Math.round(h.rows[2].inc)));
  const json = JSON.parse(await page.inputValue('#pm-handoff'));
  expect(json.budget_impact_year1).toBeCloseTo(h.rows[0].inc, 4); expect(json.budget_impact.eligible_basis).toBe('new_patients_each_year'); expect(json.budget_impact.discount_rate).toBe(0);
  expect(json.nice_reference_case_flags).toContain('budget_impact_cohort_timing'); expect(json.budget_impact.net_by_year).toHaveLength(4); expect(json.budget_impact.net_total).toBeCloseTo(h.total, 3);
  await expect(page.locator('#pm-bia-note')).toContainText('NEW patients'); await expect(page.locator('#pm-bia-note')).toContainText('already on the comparator do not switch'); await expect(page.locator('#pm-bia-note')).toContainText('not discounted');
  // at 100% uptake in year 1 the table's year 1 is the hand-off figure of the run without uptake
  await page.fill('#pm-bia-uptake', '100, 40, 60.5, 80'); await run(page);
  const j2 = JSON.parse(await page.inputValue('#pm-handoff')); expect(j2.budget_impact_year1).toBeCloseTo(plain.budget_impact_year1, 6);
  // one group followed, with discounting switched on and said
  await page.selectOption('#pm-bia-mode', 'one'); await page.fill('#pm-bia-uptake', '20, 40, 60.5, 80'); await page.fill('#pm-bia-dr', '0.035'); await run(page);
  const g1 = handBudget({ ...input, mode: 'one', dr: 0.035 });
  const got1 = await page.evaluate(() => { const b = window.HtaPooledModelUI.last().bia; return { total: b.total, totalDisc: b.totalDiscounted, inc: b.rows.map(y => y.incremental) }; });
  g1.rows.forEach((r, i) => expect(got1.inc[i]).toBeCloseTo(r.inc, 4)); expect(got1.totalDisc).toBeCloseTo(g1.totalDisc, 3); expect(got1.totalDisc).not.toBeCloseTo(got1.total, 0);
  await expect(page.locator('#pm-bia-note')).toContainText('ONE group'); await expect(page.locator('#pm-bia-note')).toContainText('discounted at 3.5%');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('hta-handoff-v1')).handoff.budget_impact_year1); expect(stored).toBeCloseTo(g1.rows[0].inc, 4);
  // the tree has no budget card and no budget table
  await page.selectOption('#pm-model-type', 'tree'); await expect(page.locator('#pm-bia-card')).toBeHidden(); await run(page); await expect(page.locator('#pm-bia-box')).toBeHidden();
  const tj = JSON.parse(await page.inputValue('#pm-handoff')); expect(tj.budget_impact).toBeUndefined();
  expect(errs).toEqual([]);
});

test('budget impact: refusals are said in words and nothing is shown (uptake count, range, text, horizon, eligible)', async ({ page }) => {
  test.setTimeout(150000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.fill('#pm-iter', '200'); await page.fill('#pm-horizon', '5');
  const refused = async (re) => { await run(page); await expect(page.locator('#pm-message')).toContainText(re); await expect(page.locator('#pm-results')).toBeHidden(); await expect(page.locator('#pm-bia-box')).toBeHidden(); };
  await page.fill('#pm-pop', '1000'); await page.fill('#pm-bia-uptake', '20, 40');  await refused('one uptake value for each');
  await page.fill('#pm-bia-uptake', '20, 40, 60, 80, 120'); await refused('0 to 1');
  await page.fill('#pm-bia-uptake', '20, 40, abc, 80, 90'); await refused('numbers');
  await page.fill('#pm-bia-uptake', '20, 40, 60, 80, 90'); await page.fill('#pm-bia-years', '6'); await refused('one uptake value for each');
  await page.fill('#pm-bia-years', '5'); await page.fill('#pm-pop', ''); await refused('eligible patients'); await page.fill('#pm-pop', '1000.5'); await refused('whole number');
  await page.fill('#pm-pop', '1000'); await page.fill('#pm-bia-dr', '2'); await refused('discount');
  await page.fill('#pm-bia-dr', '0'); await page.fill('#pm-horizon', '4'); await refused('longer than the model horizon');
  await page.fill('#pm-horizon', '5'); await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-bia-rows tr')).toHaveCount(5);
  // no uptake typed, a hand-off year-1 figure is wanted, and the one-year budget run refuses (a negative cost per patient): no hand-off figure counted another way is kept
  await page.fill('#pm-bia-uptake', ''); await page.fill('#pm-pop', '25');
  await page.locator('#pm-markov-card details summary').first().click();
  for (const id of ['c-comp', 'c-well', 'c-prog', 'se-cint', 'se-ccomp', 'se-cwell', 'se-cprog']) await page.fill('#pm-' + id, '0'); await page.fill('#pm-c-int', '-100');
  await refused('Budget impact');
  expect(errs).toEqual([]);
});
