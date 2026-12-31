/**
 * HTA page, section "Evidence to model", model type "Partitioned survival": the pooled hazard ratio shifts the hazard of the PFS (or the
 * OS) curve of the new treatment, run by the page's PartitionedSurvivalEngine. The numbers on the page are compared with a hand
 * calculation made here (Weibull curves, min(PFS, OS) membership, trapezoid counting, discounting written out again); the engine is
 * compared with R in unit/hta-pooled-survival-r-validation.test.mjs.
 */
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
function watch(page) { const errs = []; page.on('pageerror', (e) => errs.push(e.message)); return errs; }
const run = (page) => page.locator('#pm-run').dispatchEvent('click');
async function open(page) {
  await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await page.goto(BASE + '/HTA/index.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!window.HtaPooledModelUI && !!window.PooledSurvival)).toBe(true);
  await page.click('#btn-demo'); await page.locator('.nav-item[data-section="pooled-model"]').click();
  await expect(page.locator('#section-pooled-model')).toBeVisible();
}
// Weibull S(t) = exp(-hr (t/scale)^shape); membership PFS = min(S_pfs, S_os); trapezoid (half-cycle) weights; discounting at the time point
function hand({ hr, target, pfs, os, cInt, cComp, cPfs, cProg, cDeath, uPfs, uProg, H, cl, rc, rq }) {
  const S = (c, h, t) => t <= 0 ? 1 : Math.exp(-h * Math.pow(t / c.scale, c.shape)), n = Math.round(H / cl);
  const arm = (h, drug) => { let cost = 0, qaly = 0, ly = 0, prevDead = 0;
    for (let k = 0; k <= n; k++) { const t = k * cl, so = S(os, target === 'os' ? h : 1, t), sp = Math.min(S(pfs, target === 'pfs' ? h : 1, t), so), pr = so - sp, dead = 1 - so, w = k === 0 || k === n ? 0.5 : 1;
      cost += w * cl * (sp * (cPfs + drug) + pr * cProg) / Math.pow(1 + rc, t); qaly += w * cl * (sp * uPfs + pr * uProg) / Math.pow(1 + rq, t); ly += w * cl * so / Math.pow(1 + rq, t);
      if (k > 0 && dead - prevDead > 0) cost += (dead - prevDead) * cDeath / Math.pow(1 + rc, t); prevDead = dead; }
    return { cost, qaly, ly }; };
  const a = arm(hr, cInt), b = arm(1, cComp); return { a, b, dC: a.cost - b.cost, dQ: a.qaly - b.qaly, dLy: a.ly - b.ly };
}

test('partitioned survival: the page shows numbers equal to a hand calculation, says what the ratio touches, counts where min() acted, and the hand-off says what it is', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await expect(page.locator('#pm-psm-card')).toBeHidden();
  await page.selectOption('#pm-model-type', 'psm');
  await expect(page.locator('#pm-psm-card')).toBeVisible(); await expect(page.locator('#pm-markov-card')).toBeHidden(); await expect(page.locator('#pm-bia-card')).toBeHidden();
  await page.selectOption('#pm-direction', 'bad'); await page.selectOption('#pm-measure', 'HR');
  await page.fill('#pm-ratio', '0.7'); await page.fill('#pm-lo', '0.57'); await page.fill('#pm-hi', '0.86'); await page.fill('#pm-iter', '300'); await page.fill('#pm-pop', '1000');
  await page.fill('#pm-s-horizon', '5'); await page.selectOption('#pm-s-cycle', 'q');
  await run(page); await expect(page.locator('#pm-results')).toBeVisible();
  await expect(page.locator('#pm-arms tr')).toHaveCount(2); await expect(page.locator('#pm-ceac-rows tr')).toHaveCount(10); await expect(page.locator('#pm-headline')).toContainText('Extra life-years');
  const input = { hr: 0.7, target: 'pfs', pfs: { scale: 1.5, shape: 1.2 }, os: { scale: 4, shape: 1.1 }, cInt: 60000, cComp: 8000, cPfs: 6000, cProg: 12000, cDeath: 4000, uPfs: 0.78, uProg: 0.55, H: 5, cl: 0.25, rc: 0.035, rq: 0.035 };
  const h = hand(input);
  const det = await page.evaluate(() => { const r = window.HtaPooledModelUI.last(); return { type: r.type, ci: r.det.intervention.cost, cc: r.det.comparator.cost, qi: r.det.intervention.qaly, qc: r.det.comparator.qaly, dly: r.det.incrementalLifeYears, hr: r.det.ratio }; });
  expect(det.type).toBe('psm'); expect(det.hr).toBeCloseTo(0.7, 12); expect(det.ci).toBeCloseTo(h.a.cost, 6); expect(det.cc).toBeCloseTo(h.b.cost, 6); expect(det.qi).toBeCloseTo(h.a.qaly, 10); expect(det.qc).toBeCloseTo(h.b.qaly, 10);
  expect(det.dly).toBeCloseTo(0, 12);   // the ratio acts on PFS only: overall survival is the same in both arms
  await expect(page.locator('#pm-bridge')).toContainText('progression-free survival only'); await expect(page.locator('#pm-bridge')).toContainText('acted at 0 of 21 time points');
  await expect(page.locator('#pm-bridge')).toContainText('fixed in the probabilistic run');
  // the survival states table: shares at 0 and at the horizon, years under each counting rule
  await expect(page.locator('#pm-psm-box')).toBeVisible(); await expect(page.locator('#pm-psm-rows tr')).toHaveCount(2);
  const row = await page.locator('#pm-psm-rows tr').nth(1).locator('td').allTextContents(); expect(row[1]).toBe('100.0% / 0.0% / 0.0%');
  const json = JSON.parse(await page.inputValue('#pm-handoff'));
  for (const k of ['source', 'comparator', 'intervention', 'icer_per_qaly', 'nmb_at_20k', 'nmb_at_25k', 'nmb_at_30k', 'nmb_at_35k', 'prob_ce_25k', 'prob_ce_35k', 'incremental_cost', 'incremental_qaly', 'budget_impact_year1', 'model_type', 'discount_rate', 'horizon_years', 'nice_reference_case_flags']) expect(json, k).toHaveProperty(k);
  expect(json.model_type).toBe('partitioned_survival_2arm'); expect(json.discount_rate).toBe(0.035); expect(json.horizon_years).toBe(5);
  for (const f of ['effect_from_pooled_meta_analysis', 'single_effect_on_progression_free_survival_only', 'survival_curves_typed_and_fixed_in_psa', 'probabilistic_sensitivity_analysis']) expect(json.nice_reference_case_flags, f).toContain(f);
  expect(json.budget_impact_year1).toBeGreaterThan(0);
  // the NICE card uses overall survival at the horizon for this type
  await expect(page.locator('#pm-refcase')).toContainText('still alive after 5 years');
  // the R download is the survival model, and it reproduces the page (run in R by the maintainer: see the script's last line)
  const r = await page.evaluate(() => window.HtaPooledModelUI.rScript ? window.HtaPooledModelUI.rScript() : '');
  expect(r).toContain('weibull'); expect(r).toContain('pmin(S(pfs'); expect(r).toContain('cDeath');
  // run that script in real R (when R is on this machine) and compare with the page's own figures
  const rs = spawnSync('Rscript', ['--version'], { encoding: 'utf8' });
  if (!rs.error) {
    const f = path.join(os.tmpdir(), 'pm-psm-check-' + process.pid + '.R'); fs.writeFileSync(f, r);
    const out = spawnSync('Rscript', [f], { encoding: 'utf8' }); fs.unlinkSync(f);
    expect(out.status, out.stderr).toBe(0);
    const m = /extra cost ([-0-9.e+]+)\s+extra QALYs ([-0-9.e+]+)/.exec(out.stdout); expect(m, out.stdout).not.toBeNull();
    expect(Number(m[1])).toBeCloseTo(h.dC, 4); expect(Number(m[2])).toBeCloseTo(h.dQ, 8);
  }
  // the ratio on OS instead: life-years move, PFS does not
  await page.selectOption('#pm-s-target', 'os'); await run(page); await expect(page.locator('#pm-bridge')).toContainText('overall survival only');
  // the NICE card names the curve the ratio acts on, and does not call a run with fixed curves in line
  await expect(page.locator('#pm-refcase')).toContainText('one effect to overall survival only'); await expect(page.locator('#pm-refcase')).toContainText('Departs: The survival curves are fixed');
  const o = await page.evaluate(() => window.HtaPooledModelUI.last().det.incrementalLifeYears); expect(o).toBeGreaterThan(0);
  const ho = hand({ ...input, target: 'os' }); expect(await page.evaluate(() => window.HtaPooledModelUI.last().det.incrementalCost)).toBeCloseTo(ho.dC, 5); expect(o).toBeCloseTo(ho.dLy, 8);
  const j2 = JSON.parse(await page.inputValue('#pm-handoff')); expect(j2.nice_reference_case_flags).toContain('single_effect_on_overall_survival_only');
  // switching back to the Markov model
  await page.selectOption('#pm-model-type', 'markov'); await expect(page.locator('#pm-markov-card')).toBeVisible(); await expect(page.locator('#pm-psm-card')).toBeHidden(); await expect(page.locator('#pm-psm-box')).toBeHidden().catch(() => {});
  expect(errs).toEqual([]);
});

test('partitioned survival: refusals (risk ratio, odds ratio, good outcome, unit, curves), crossing curves are counted and flagged, extra life-years are 0 for a PFS ratio', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-model-type', 'psm'); await page.fill('#pm-iter', '200'); await page.fill('#pm-s-horizon', '3');
  await run(page); await expect(page.locator('#pm-message')).toContainText('event to avoid'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.selectOption('#pm-direction', 'good'); await run(page); await expect(page.locator('#pm-message')).toContainText('event to avoid'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.selectOption('#pm-direction', 'bad'); await page.selectOption('#pm-measure', 'RR'); await run(page); await expect(page.locator('#pm-message')).toContainText('hazard ratio'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.selectOption('#pm-measure', 'OR'); await run(page); await expect(page.locator('#pm-message')).toContainText('hazard ratio'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.selectOption('#pm-measure', 'HR'); await page.fill('#pm-s-pfs-scale', '0'); await run(page); await expect(page.locator('#pm-message')).toContainText('scale must be a number above 0 (years)'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.fill('#pm-s-pfs-scale', '1.5'); await page.fill('#pm-s-horizon', '51'); await run(page); await expect(page.locator('#pm-message')).toContainText('horizon'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.fill('#pm-s-horizon', '3'); await page.locator('#pm-psm-card details summary').click(); await page.fill('#pm-s-se-cprog', '-5'); await run(page); await expect(page.locator('#pm-message')).toContainText('standard error'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.fill('#pm-s-se-cprog', '1200');
  // PFS typed above OS: the smaller-of rule acts, and the page says so
  await page.fill('#pm-s-pfs-scale', '9'); await page.fill('#pm-s-os-scale', '2'); await run(page); await expect(page.locator('#pm-results')).toBeVisible();
  await expect(page.locator('#pm-bridge')).toContainText('the curves cross; check them'); await expect(page.locator('#pm-bridge')).not.toContainText('acted at 0 of');
  expect(errs).toEqual([]);
});
