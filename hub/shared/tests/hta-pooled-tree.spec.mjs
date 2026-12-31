/**
 * HTA page, section "Evidence to model", model type "Decision tree": the pooled effect drives a two-arm tree rolled back by the
 * page's DecisionTreeEngine. The numbers on the page are compared with a hand calculation made here, and the engine is compared
 * with R in unit/hta-pooled-tree-r-validation.test.mjs.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
function watch(page) { const errs = []; page.on('pageerror', (e) => errs.push(e.message)); return errs; }
// the Run button sits in the section header and can scroll out of view; dispatching the click is what a keyboard user's Enter does
const run = (page) => page.locator('#pm-run').dispatchEvent('click');
async function open(page) {
  await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await page.goto(BASE + '/HTA/index.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!window.HtaPooledModelUI && !!window.PooledTree)).toBe(true);
  await page.click('#btn-demo'); await page.locator('.nav-item[data-section="pooled-model"]').click();
  await expect(page.locator('#section-pooled-model')).toBeVisible();
}

test('decision tree: the page shows the tree numbers, they equal a hand roll-back, and the hand-off says what it is', async ({ page }) => {
  test.setTimeout(120000);
  const errs = watch(page); await open(page);
  await expect(page.locator('#pm-tree-card')).toBeHidden(); await expect(page.locator('#pm-markov-card')).toBeVisible();
  await page.selectOption('#pm-model-type', 'tree');
  await expect(page.locator('#pm-tree-card')).toBeVisible(); await expect(page.locator('#pm-markov-card')).toBeHidden();
  await page.selectOption('#pm-direction', 'bad'); await page.selectOption('#pm-measure', 'HR');
  await page.fill('#pm-ratio', '0.7'); await page.fill('#pm-lo', '0.57'); await page.fill('#pm-hi', '0.86'); await page.fill('#pm-iter', '500'); await page.fill('#pm-pop', '1000');
  await run(page); await expect(page.locator('#pm-results')).toBeVisible();
  await expect(page.locator('#pm-arms tr')).toHaveCount(2); await expect(page.locator('#pm-ceac-rows tr')).toHaveCount(10);
  await expect(page.locator('#pm-headline')).toContainText('Event risk over the time frame');
  await expect(page.locator('#pm-refcase')).toContainText('no discounting'); await expect(page.locator('#pm-refcase')).not.toContainText('still alive');
  expect(JSON.parse(await page.inputValue('#pm-handoff')).discount_rate).toBeNull();
  // hand roll-back for the placeholder inputs: p0 0.2, HR 0.7 on a probability, T 1, utility 0.8, loss 0.3, costs 1500 / 200 / 8000 / 100
  const p0 = 0.2, p1 = 1 - Math.pow(1 - p0, 0.7), u = 0.8, T = 1, loss = 0.3;
  const costInt = p1 * (1500 + 8000) + (1 - p1) * (1500 + 100), costComp = p0 * (200 + 8000) + (1 - p0) * (200 + 100);
  const qInt = u * T - p1 * loss, qComp = u * T - p0 * loss;
  const det = await page.evaluate(() => { const r = window.HtaPooledModelUI.last(); return { type: r.type, ci: r.det.intervention.cost, cc: r.det.comparator.cost, qi: r.det.intervention.qaly, qc: r.det.comparator.qaly, p1: r.det.pEventIntervention, nmb: r.det.nmb[30000] }; });
  expect(det.type).toBe('tree');
  expect(det.p1).toBeCloseTo(p1, 12); expect(det.ci).toBeCloseTo(costInt, 8); expect(det.cc).toBeCloseTo(costComp, 8); expect(det.qi).toBeCloseTo(qInt, 12); expect(det.qc).toBeCloseTo(qComp, 12);
  expect(det.nmb).toBeCloseTo(30000 * (qInt - qComp) - (costInt - costComp), 6);
  const json = JSON.parse(await page.inputValue('#pm-handoff'));
  for (const k of ['source', 'comparator', 'intervention', 'icer_per_qaly', 'nmb_at_20k', 'nmb_at_30k', 'prob_ce_20k', 'prob_ce_30k', 'incremental_cost', 'incremental_qaly', 'budget_impact_year1', 'model_type', 'discount_rate', 'horizon_years', 'nice_reference_case_flags']) expect(json, k).toHaveProperty(k);
  expect(json.model_type).toBe('decision_tree_2arm'); expect(json.discount_rate).toBeNull(); expect(json.horizon_years).toBe(1);
  expect(json.budget_impact_year1).toBeCloseTo(1000 * (costInt - costComp), 5);
  expect(json.nice_reference_case_flags).toEqual(expect.arrayContaining(['placeholder_inputs_unchanged', 'decision_tree_not_discounted', 'single_effect_on_event_risk_only']));
  expect(json.nice_reference_case_flags).not.toContain('discount_3.5pc_costs_and_qalys');
  expect(json.incremental_qaly).toBeGreaterThan(0);
  // the downloadable R check is the tree, not the Markov model
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#pm-rscript').dispatchEvent('click')]);
  const fs = await import('node:fs'); const txt = fs.readFileSync(await dl.path(), 'utf8');
  expect(txt).toContain('qalyLoss'); expect(txt).not.toContain('Markov'); expect(txt).toContain('p1 <-');
  // a changed placeholder clears the flag; a change of model type clears the results
  await page.fill('#pm-t-c-int', '1600'); await expect(page.locator('#pm-results')).toBeHidden(); await run(page);
  expect(JSON.parse(await page.inputValue('#pm-handoff')).nice_reference_case_flags).not.toContain('placeholder_inputs_unchanged');
  await page.selectOption('#pm-model-type', 'markov'); await expect(page.locator('#pm-results')).toBeHidden(); await expect(page.locator('#pm-markov-card')).toBeVisible();
  await run(page); await expect(page.locator('#pm-results')).toBeVisible();
  expect(JSON.parse(await page.inputValue('#pm-handoff')).model_type).toBe('markov_cohort_3state');
  expect(errs).toEqual([]);
});

test('decision tree: refusals (good outcome, time frame, standard error that no Beta can have), a long time frame has no first-year budget', async ({ page }) => {
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-model-type', 'tree'); await page.fill('#pm-iter', '200');
  await page.selectOption('#pm-direction', 'good'); await run(page);
  await expect(page.locator('#pm-message')).toContainText('event to avoid'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.selectOption('#pm-direction', 'bad');
  await page.fill('#pm-t-frame', '6'); await run(page); await expect(page.locator('#pm-message')).toContainText('time frame'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.fill('#pm-t-frame', '2'); await page.locator('#pm-tree-card details summary').click(); await page.fill('#pm-t-se-p0', '0.5'); await run(page); await expect(page.locator('#pm-message')).toContainText('too large'); await expect(page.locator('#pm-results')).toBeHidden();
  // a negative standard error is refused, not turned into 0 (Codex review)
  await page.fill('#pm-t-se-p0', '0.03'); await page.fill('#pm-t-se-cevent', '-5'); await run(page); await expect(page.locator('#pm-message')).toContainText('standard error'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.fill('#pm-t-se-cevent', '1500');
  await page.fill('#pm-t-se-p0', '0.03'); await page.fill('#pm-pop', '1000'); await run(page); await expect(page.locator('#pm-results')).toBeVisible();
  const json = JSON.parse(await page.inputValue('#pm-handoff'));
  expect(json.budget_impact_year1).toBeNull(); expect(json.nice_reference_case_flags).toContain('decision_tree_time_frame_over_1_year');
  await expect(page.locator('#pm-bridge')).toContainText('discounted at 3.5% a year'); await expect(page.locator('#pm-bridge')).toContainText('No first-year budget impact');
  await expect(page.locator('#pm-bridge')).not.toContainText('QALY loss of the event is larger');
  await page.fill('#pm-t-frame', '1'); await page.fill('#pm-t-loss', '4'); await run(page); await expect(page.locator('#pm-bridge')).toContainText('QALY loss of the event is larger'); await expect(page.locator('#pm-bridge')).not.toContainText('NICE asks');
  await expect(page.locator('#pm-refcase')).toContainText('part of it falls later'); await expect(page.locator('#pm-refcase')).not.toContainText('progression');
  await page.fill('#pm-t-loss', '0.3');
  // a harmful ratio on the tree: the new treatment is dominated, in words
  await page.fill('#pm-ratio', '1.3'); await page.fill('#pm-lo', '1.1'); await page.fill('#pm-hi', '1.5'); await run(page);
  await expect(page.locator('#pm-headline')).toContainText('is dominated');
  expect(errs).toEqual([]);
});
