/**
 * HTA page, Markov model with budget impact AND uncertainty: every probabilistic draw changes the model inputs, the uptake of each year and the
 * number of eligible patients, and the budget is calculated again. The per-draw budgets on the page are compared with the hand calculation
 * below (a cohort model and the ISPOR arithmetic written out again), draw by draw; the summary table is compared with quantiles of those hand totals.
 * The engine is compared with R in unit/hta-pooled-budget-psa-r-validation.test.mjs.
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


const q7 = (a, p) => { const s = [...a].sort((x, y) => x - y), h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return s[lo] + (h - lo) * (s[hi] - s[lo]); };
const base = { p0: 0.15, ratio: 0.7, dBg: 0.02, dProg: 0.2, cWell: 800, cProg: 4000, dInt: 6000, dComp: 500, N: 10, H: 4, eligible: 1000, uptake: [0.2, 0.4, 0.6, 0.8], dr: 0, mode: 'new' };

test('budget with uncertainty: every draw equals a hand calculation, the page summary equals quantiles of the hand totals, the hand-off carries the probabilistic block', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.selectOption('#pm-measure', 'HR'); await page.selectOption('#pm-counting', 'beginning');
  await page.fill('#pm-horizon', '10'); await page.fill('#pm-iter', '300'); await page.fill('#pm-pop', '1000');
  await page.fill('#pm-bia-years', '4'); await page.fill('#pm-bia-uptake', '20, 40, 60, 80'); await page.fill('#pm-bia-dr', '0.035');
  await page.fill('#pm-bia-usd', '5'); await page.selectOption('#pm-bia-ucorr', 'shared'); await page.fill('#pm-bia-esd', '100'); await page.fill('#pm-bia-thr', '6000000');
  await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-bia-psa')).toBeVisible(); await expect(page.locator('#pm-bia-psa-rows tr')).toHaveCount(6);   // 4 years + total + discounted total
  const got = await page.evaluate(() => { const l = window.HtaPooledModelUI.last(), q = l.bia.psa; return { draws: q.draws, per: q.perDraw, s: q.summary, n: q.n, typed: { p0: l.spec.baseline.pEvent, dBg: l.spec.baseline.dBg, dProg: l.spec.baseline.dProg, cWell: l.spec.costs.well, cProg: l.spec.costs.prog, dInt: l.spec.costs.drugInt, dComp: l.spec.costs.drugComp } }; });
  expect(got.n).toBe(300); expect(got.draws).toHaveLength(300);
  // draw by draw, against the cohort model written out again
  const totals = got.draws.map((d, i) => {
    const h = handBudget({ ...base, p0: d.pEvent ?? base.p0, dBg: d.dBg ?? base.dBg, dProg: d.dProg ?? base.dProg, cWell: d.cWell ?? base.cWell, cProg: d.cProg ?? base.cProg, dInt: d.drugInt ?? base.dInt, dComp: d.drugComp ?? base.dComp, ratio: Math.exp(d.logEffect), eligible: d.eligible, uptake: d.uptake, dr: 0.035 });
    h.rows.forEach((r, y) => expect(got.per.incremental[i][y]).toBeCloseTo(r.inc, 3));
    expect(got.per.total[i]).toBeCloseTo(h.total, 2); expect(got.per.totalDiscounted[i]).toBeCloseTo(h.totalDisc, 2); return h.total;
  });
  // the uptake draws are shared across years (same quantile of each year's Beta) and the eligible numbers are whole
  const u0 = got.draws.map(d => d.uptake[0]), u3 = got.draws.map(d => d.uptake[3]); const rank = (a) => a.map(v => a.filter(w => w < v).length); const r0 = rank(u0), r3 = rank(u3); expect(r0).toEqual(r3);
  got.draws.forEach(d => { expect(Number.isInteger(d.eligible)).toBe(true); expect(d.eligible).toBeGreaterThanOrEqual(1); });
  // the page's summary
  expect(got.s.total.mean).toBeCloseTo(totals.reduce((a, b) => a + b, 0) / 300, 2); expect(got.s.total.q025).toBeCloseTo(q7(totals, 0.025), 2); expect(got.s.total.q50).toBeCloseTo(q7(totals, 0.5), 2); expect(got.s.total.q975).toBeCloseTo(q7(totals, 0.975), 2);
  expect(got.s.pExceed).toBeCloseTo(totals.filter(v => v > 6000000).length / 300, 12); expect(got.s.total.q025).toBeLessThan(got.s.total.q975);
  const cells = await page.locator('#pm-bia-psa-rows tr').nth(4).locator('td').allTextContents(); expect(cells[0]).toContain('Total over 4'); expect(cells[3].replace(/[^0-9-]/g, '')).toBe(String(Math.round(q7(totals, 0.5))));
  // a shared-uptake run is wider than a run with the uptake fixed (same seed, same model draws): it is the uptake that adds the width
  const wide = got.s.total.q975 - got.s.total.q025;
  await page.fill('#pm-bia-usd', '0'); await page.fill('#pm-bia-esd', '0'); await run(page);
  const narrow = await page.evaluate(() => { const s = window.HtaPooledModelUI.last().bia.psa.summary; return s.total.q975 - s.total.q025; }); expect(narrow).toBeLessThan(wide);
  await expect(page.locator('#pm-bia-psa-note')).toContainText('kept as typed');
  await page.fill('#pm-bia-usd', '5'); await page.fill('#pm-bia-esd', '100'); await run(page);
  // hand-off: the existing budget fields unchanged and the probabilistic block added
  const json = JSON.parse(await page.inputValue('#pm-handoff'));
  for (const k of ['budget_impact_year1', 'budget_impact']) expect(json, k).toHaveProperty(k);
  const p = json.budget_impact_probabilistic; expect(p.draws).toBe(300); expect(p.net_by_year).toHaveLength(4); expect(p.uptake_sd).toBeCloseTo(0.05, 12); expect(p.eligible_sd).toBe(100); expect(p.uptake_correlation).toBe('shared'); expect(p.threshold).toBe(6000000); expect(p.net_total.q025).toBeLessThan(p.net_total.q975);
  expect(json.nice_reference_case_flags).toContain('budget_impact_probabilistic'); expect(json.nice_reference_case_flags).toContain('budget_impact_cohort_timing');
  // the point-estimate budget is unchanged by the uncertainty settings
  const pointHand = handBudget({ ...base, dr: 0.035 }); expect(json.budget_impact.net_total).toBeCloseTo(pointHand.total, 2); expect(json.budget_impact_year1).toBeCloseTo(pointHand.rows[0].inc, 3);
  await expect(page.locator('#pm-bia-psa-note')).toContainText('yours: it is not estimated from data'); await expect(page.locator('#pm-bia-psa-note')).toContainText('Monte Carlo');
  // no uptake typed: no budget box at all; the tree has none either
  await page.fill('#pm-bia-uptake', ''); await run(page); await expect(page.locator('#pm-bia-box')).toBeHidden(); await expect(page.locator('#pm-bia-psa')).toBeHidden(); expect(JSON.parse(await page.inputValue('#pm-handoff')).budget_impact_probabilistic).toBeUndefined();
  expect(errs).toEqual([]);
});

test('budget with uncertainty: refusals are said in words and nothing is shown (too large, negative, not a number, cannot vary)', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.fill('#pm-horizon', '10'); await page.fill('#pm-iter', '200'); await page.fill('#pm-pop', '1000');
  await page.fill('#pm-bia-years', '3'); await page.fill('#pm-bia-uptake', '20, 40, 60');
  const refused = async (re) => { await run(page); await expect(page.locator('#pm-message')).toContainText(re); await expect(page.locator('#pm-results')).toBeHidden(); await expect(page.locator('#pm-bia-psa')).toBeHidden(); };
  await page.fill('#pm-bia-usd', '45'); await refused('too large for the uptake'); await page.fill('#pm-bia-usd', '-2'); await refused('must be a number'); await page.fill('#pm-bia-usd', '60'); await refused('must be a number');
  await page.fill('#pm-bia-usd', '5'); await page.fill('#pm-bia-esd', '5000'); await refused('so small'); await page.fill('#pm-bia-esd', '-1'); await refused('at least 0');
  await page.fill('#pm-bia-esd', '0');
  await page.fill('#pm-bia-thr', ''); await page.fill('#pm-bia-usd', '0.01'); await refused('too large for the uptake');   // a shape above 100000 is refused, not drawn
  await page.fill('#pm-bia-usd', '5'); await page.fill('#pm-iter', '5200'); await run(page); await expect(page.locator('#pm-message')).toHaveText('');   // the budget is limited to 5000 draws, and says so
  await expect(page.locator('#pm-bia-psa-note')).toContainText('first 5000 draws'); expect((await page.evaluate(() => window.HtaPooledModelUI.last().bia.psa.n))).toBe(5000); await page.fill('#pm-iter', '200');
  await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-bia-psa')).toBeVisible();
  expect(errs).toEqual([]);
});
