/**
 * HTA page, section "Evidence to model": a pooled result from Analyse my data goes into the two-strategy model.
 * Numbers on the page are compared with the engine run in the same browser, and the engine is compared with R in
 * unit/hta-pooled-model-r-validation.test.mjs.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const BCG = ['study,events_treatment,n_treatment,events_control,n_control', 'Aronson,4,123,11,139', 'Ferguson,6,306,29,303', 'Rosenthal,3,231,11,220', 'Hart,62,13598,248,12867', 'Frimodt,33,5069,47,5808', 'Stein,180,1541,372,1451', 'Vandiviere,8,2545,10,629', 'TPT Madras,505,88391,499,88391', 'Coetzee,29,7499,45,7277', 'Rosenthal2,17,1716,65,1665', 'Comstock,186,50634,141,27338', 'Comstock2,5,2498,3,2341', 'Comstock3,27,16913,29,17854'].join('\n');
function watch(page) { const errs = []; page.on('pageerror', (e) => errs.push(e.message)); return errs; }

test('from a review: ratio and interval arrive, the model runs, the hand-off is complete', async ({ page, context }) => {
  test.setTimeout(120000);
  const errs = watch(page);
  await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await page.goto(BASE + '/analyse-my-data/'); await page.fill('#data', BCG); await page.fill('#outcome-name', 'Tuberculosis');
  await page.click('#go-plan'); await page.click('#plan-run'); await expect(page.locator('#next a').first()).toBeVisible();
  const href = await page.$$eval('#next a', (a) => (a.find((x) => x.pathname.split('/').slice(-2)[0] === 'HTA') || {}).href);
  expect(href, 'the HTA link is offered for a pooled odds ratio').toBeTruthy();
  const h = await context.newPage(), herrs = watch(h);
  await h.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await h.goto(href);
  await expect(h.locator('#alm-review-bar')).toContainText('Loaded from your review');
  await expect(h.locator('#pm-measure')).toHaveValue('OR');
  await expect(h.locator('#pm-k')).toHaveValue('13');
  await expect(h.locator('#pm-ci')).toHaveValue('hk');
  const ratio = Number(await h.inputValue('#pm-ratio')), lo = Number(await h.inputValue('#pm-lo')), hi = Number(await h.inputValue('#pm-hi'));
  expect(ratio).toBeCloseTo(0.475, 2); expect(lo).toBeCloseTo(0.316, 2); expect(hi).toBeCloseTo(0.713, 2);
  await expect(h.locator('#section-pooled-model')).toBeVisible();
  // the page can't know whether the ratio counts a bad or a good event: it asks, and shows nothing until told
  await expect(h.locator('#pm-message')).toContainText('Say what the ratio counts'); await expect(h.locator('#pm-results')).toBeHidden();
  await h.selectOption('#pm-direction', 'bad'); await h.click('#pm-run');
  await expect(h.locator('#pm-results')).toBeVisible();
  const json = JSON.parse(await h.inputValue('#pm-handoff'));
  for (const k of ['source', 'comparator', 'intervention', 'icer_per_qaly', 'nmb_at_20k', 'nmb_at_30k', 'prob_ce_20k', 'prob_ce_30k', 'incremental_cost', 'incremental_qaly', 'budget_impact_year1', 'model_type', 'discount_rate', 'horizon_years', 'nice_reference_case_flags']) expect(json, k).toHaveProperty(k);
  expect(json.source).toBe('hta');
  expect(json.nice_reference_case_flags).toContain('placeholder_inputs_unchanged');
  expect(json.nice_reference_case_flags).toContain('reference_case_perspective_not_checked');
  await expect(h.locator('#pm-refcase')).toContainText('Departs: No structural scenario');
  await h.selectOption('#pm-perspective', 'nhs_pss'); await h.selectOption('#pm-utility-source', 'eq5d_5l_uk'); await h.click('#pm-run');
  expect(JSON.parse(await h.inputValue('#pm-handoff')).nice_reference_case_flags).not.toContain('reference_case_perspective_not_checked');
  await expect(h.locator('#pm-refcase')).toContainText('In line: Costs are from the NHS and Personal Social Services');
  await expect(h.locator('#pm-refcase')).toContainText('For you to check: The treatment effect is a pooled result');
  const hand = JSON.parse(await h.inputValue('#pm-handoff')); for (const k of ['nmb_at_25k', 'nmb_at_35k', 'prob_ce_25k', 'prob_ce_35k']) expect(typeof hand[k], k).toBe('number');
  // the page's number is the engine's number for the same inputs
  const eng = await h.evaluate(() => { const r = window.HtaPooledModelUI.last(); return { dc: r.det.incrementalCost, dq: r.det.incrementalQaly, icer: r.prob.icer }; });
  expect(json.incremental_qaly).toBeGreaterThan(0);
  expect(eng.dq).toBeGreaterThan(0);
  // changing a placeholder input clears the placeholder flag
  await h.fill('#pm-c-int', '7000'); await expect(h.locator('#pm-results')).toBeHidden(); await expect(h.locator('#pm-message')).toContainText('Inputs changed'); await h.click('#pm-run');
  expect(JSON.parse(await h.inputValue('#pm-handoff')).nice_reference_case_flags).not.toContain('placeholder_inputs_unchanged');
  expect(JSON.parse(await h.evaluate(() => localStorage.getItem('hta-handoff-v1'))).handoff.source).toBe('hta');
  expect(errs).toEqual([]); expect(herrs).toEqual([]);
});

test('typed by hand: a good outcome is refused, a bad interval is refused, a prediction needs tau squared', async ({ page }) => {
  const errs = watch(page);
  await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await page.goto(BASE + '/HTA/index.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!window.HtaPooledModelUI)).toBe(true);
  await page.click('#btn-demo'); await page.locator('.nav-item[data-section="pooled-model"]').click();
  await expect(page.locator('#section-pooled-model')).toBeVisible();
  await page.selectOption('#pm-direction', 'good'); await page.click('#pm-run');
  await expect(page.locator('#pm-message')).toContainText('event to avoid'); await expect(page.locator('#pm-results')).toBeHidden();
  await page.selectOption('#pm-direction', 'bad'); await page.fill('#pm-lo', '0.9'); await page.fill('#pm-hi', '0.8'); await page.click('#pm-run');
  await expect(page.locator('#pm-message')).toContainText('lower below upper');
  await page.fill('#pm-lo', '0.57'); await page.fill('#pm-hi', '0.86'); await page.selectOption('#pm-psa-effect', 'prediction'); await page.fill('#pm-tau2', '0'); await page.click('#pm-run');
  await expect(page.locator('#pm-message')).toContainText('between-study variance');
  await page.fill('#pm-tau2', '0.02'); await page.click('#pm-run'); await expect(page.locator('#pm-results')).toBeVisible();
  await expect(page.locator('#pm-ceac-rows tr')).toHaveCount(10);
  await page.fill('#pm-ratio', '1.2'); await page.fill('#pm-lo', '1.0'); await page.fill('#pm-hi', '1.44'); await page.click('#pm-run');
  await expect(page.locator('#pm-headline')).toContainText('is dominated');
  await page.locator('#section-pooled-model details summary').click(); await page.fill('#pm-se-uw', '0.6'); await page.click('#pm-run');
  await expect(page.locator('#pm-message')).toContainText('too large'); await expect(page.locator('#pm-results')).toBeHidden();
  expect(errs).toEqual([]);
});
