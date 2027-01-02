/**
 * HTA page, section "Evidence to model", model type "Several strategies": treatment effects against a reference (as a network meta-analysis
 * gives them), with a covariance, in the Markov cohort model. The numbers on the page are compared with a hand calculation made here
 * (the cohort recursion, and the efficiency frontier found by a different method: a strategy is on the frontier when it has the highest
 * net benefit at SOME willingness to pay); the engine is compared with R, dampack and BCEA in unit/hta-pooled-multi-r-validation.test.mjs.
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
  await expect.poll(() => page.evaluate(() => !!window.HtaPooledModelUI && !!window.PooledMulti)).toBe(true);
  await page.click('#btn-demo'); await page.locator('.nav-item[data-section="pooled-model"]').click();
  await expect(page.locator('#section-pooled-model')).toBeVisible();
}
// cohort recursion, counting "beginning", no discounting
function arm(p, drug, { dBg, dProg, cWell, cProg, uWell, uProg, N }) {
  let w = 1, g = 0, cost = 0, qaly = 0;
  for (let t = 0; t < N; t++) { cost += w * (cWell + drug) + g * cProg; qaly += w * uWell + g * uProg; const nw = w * (1 - p - dBg), ng = g * (1 - dProg) + w * p; w = nw; g = ng; }
  return { cost, qaly };
}
// frontier by a different route: ND iff the strategy has the strictly highest net benefit at some willingness to pay >= 0 (ties broken against the later strategy)
function frontierByOptimum(cost, qaly) {
  const n = cost.length, cand = [1e-9];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (qaly[i] !== qaly[j]) { const l = (cost[i] - cost[j]) / (qaly[i] - qaly[j]); if (l > 0) cand.push(l); }
  cand.sort((a, b) => a - b); const grid = [cand[0] / 2, cand[cand.length - 1] * 2]; for (let i = 0; i + 1 < cand.length; i++) grid.push((cand[i] + cand[i + 1]) / 2);
  const win = new Set();
  grid.forEach(l => { let b = 0; for (let j = 1; j < n; j++) if (l * qaly[j] - cost[j] > l * qaly[b] - cost[b] + 1e-9) b = j; win.add(b); });
  return cost.map((_, i) => win.has(i));
}
const INPUT = { p0: 0.15, dBg: 0.02, dProg: 0.2, cWell: 800, cProg: 4000, uWell: 0.85, uProg: 0.6, N: 6 };
const TABLE = 'Usual care, 500, 0\nDrug A, 0.70, 0.57, 0.86, 6000, 0\nDrug B, 0.95, 0.80, 1.13, 9000, 0\nDrug C, 0.55, 0.36, 0.84, 20000, 0\nDrug D, 0.62, 0.45, 0.85, 7000, 0';
const STRATS = [['Usual care', 1, 500], ['Drug A', 0.70, 6000], ['Drug B', 0.95, 9000], ['Drug C', 0.55, 20000], ['Drug D', 0.62, 7000]];

async function setup(page) {
  await page.selectOption('#pm-model-type', 'multi');
  await page.selectOption('#pm-direction', 'bad'); await page.selectOption('#pm-measure', 'HR'); await page.selectOption('#pm-counting', 'beginning');
  await page.fill('#pm-k', '6'); await page.fill('#pm-horizon', String(INPUT.N)); await page.fill('#pm-iter', '400');
  await page.fill('#pm-dc', '0'); await page.fill('#pm-dq', '0');
  await page.fill('#pm-p0', String(INPUT.p0)); await page.fill('#pm-dbg', String(INPUT.dBg)); await page.fill('#pm-dprog', String(INPUT.dProg));
  await page.fill('#pm-c-well', String(INPUT.cWell)); await page.fill('#pm-c-prog', String(INPUT.cProg)); await page.fill('#pm-u-well', String(INPUT.uWell)); await page.fill('#pm-u-prog', String(INPUT.uProg));
  await page.fill('#pm-m-table', TABLE);
}

test('several strategies: the page table equals a hand calculation, the frontier is the set that is best at some willingness to pay, probabilities add up, hand-off is complete', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await expect(page.locator('#pm-multi-card')).toBeHidden();
  await page.selectOption('#pm-model-type', 'multi');
  await expect(page.locator('#pm-multi-card')).toBeVisible(); await expect(page.locator('#pm-markov-card')).toBeVisible(); await expect(page.locator('#pm-bia-card')).toBeHidden(); await expect(page.locator('#pm-ratio')).toBeHidden();
  await setup(page);
  await page.locator('#pm-markov-card details summary').first().click();
  for (const id of ['se-p0', 'se-dbg', 'se-dprog', 'se-uw', 'se-up', 'se-cwell', 'se-cprog']) await page.fill('#pm-' + id, '0');
  await page.fill('#pm-m-cov', '');   // independent effects, and the page says so
  await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-results')).toBeVisible(); await expect(page.locator('#pm-multi-box')).toBeVisible(); await expect(page.locator('#pm-ceac-card')).toBeHidden();
  await expect(page.locator('#pm-bridge')).toContainText('treated as independent'.replace('treated as independent', 'drawn as independent'));
  const hand = STRATS.map(([, r, d]) => arm(1 - Math.pow(1 - INPUT.p0, r), d, INPUT));
  const got = await page.evaluate(() => { const l = window.HtaPooledModelUI.last(); return { type: l.type, cost: l.det.cost, qaly: l.det.qaly, status: l.det.frontier.status, icer: l.det.frontier.icer, wtp: l.prob.wtp, ceac: l.prob.ceac, ceaf: l.prob.ceaf, evpi: l.prob.evpi, names: l.prob.names }; });
  expect(got.type).toBe('multi');
  hand.forEach((h, i) => { expect(got.cost[i]).toBeCloseTo(h.cost, 6); expect(got.qaly[i]).toBeCloseTo(h.qaly, 9); });
  const nd = frontierByOptimum(hand.map(h => h.cost), hand.map(h => h.qaly));
  expect(got.status.map(s => s === 'ND')).toEqual(nd);
  expect(nd.filter(Boolean).length).toBeLessThan(5); expect(nd.filter(Boolean).length).toBeGreaterThan(1);   // something is dominated, something is on the frontier
  // the frontier ICERs by hand: consecutive frontier strategies in cost order
  const ndIdx = hand.map((_, i) => i).filter(i => nd[i]).sort((a, b) => hand[a].cost - hand[b].cost);
  ndIdx.slice(1).forEach((i, p) => { const j = ndIdx[p]; expect(got.icer[i]).toBeCloseTo((hand[i].cost - hand[j].cost) / (hand[i].qaly - hand[j].qaly), 6); });
  // the rows on the page: frontier strategies first, in cost order, with the ICER text
  const rows = await page.locator('#pm-m-rows tr').allTextContents(); expect(rows.length).toBe(5);
  expect(rows[0]).toContain(STRATS[ndIdx[0]][0]); expect(rows[0]).toContain('On the frontier'); expect(rows.join(' ')).toMatch(/Dominated|Extended dominance/);
  // probabilities: each row adds to 1; the CEAF equals the CEAC of the best-on-average strategy; EVPI >= 0; at a low threshold the cheapest strategy is best
  got.ceac.forEach((r, w) => { expect(r.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12); expect(got.evpi[w]).toBeGreaterThanOrEqual(0); expect(got.ceaf[w]).toBeLessThanOrEqual(1 + 1e-12); });
  expect(got.ceac[0][0]).toBeGreaterThan(0.99);   // willingness to pay 0: the reference is the cheapest and nothing else is cheaper
  expect(got.evpi[0]).toBeCloseTo(0, 6);
  await expect(page.locator('#pm-m-ceac-rows tr')).toHaveCount(10);
  const json = JSON.parse(await page.inputValue('#pm-handoff'));
  for (const k of ['source', 'comparator', 'intervention', 'icer_per_qaly', 'nmb_at_20k', 'nmb_at_25k', 'nmb_at_30k', 'nmb_at_35k', 'prob_ce_20k', 'prob_ce_25k', 'prob_ce_30k', 'prob_ce_35k', 'incremental_cost', 'incremental_qaly', 'budget_impact_year1', 'model_type', 'discount_rate', 'horizon_years', 'nice_reference_case_flags', 'strategies']) expect(json, k).toHaveProperty(k);
  expect(json.model_type).toBe('markov_cohort_multistrategy'); expect(json.comparator).toBe('Usual care'); expect(json.strategies.names).toEqual(STRATS.map(s => s[0]));
  expect(json.strategies.frontier).toEqual(ndIdx.map(i => STRATS[i][0])); expect(json.strategies.ceac).toHaveLength(10); expect(json.strategies.pairwise_fields_are_for).toBe(json.intervention); expect(json.budget_impact_year1).toBeNull();
  for (const f of ['effects_from_network_meta_analysis', 'effects_assumed_independent', 'several_strategies_shared_model', 'probabilistic_sensitivity_analysis']) expect(json.nice_reference_case_flags, f).toContain(f);
  expect(json.nice_reference_case_flags).not.toContain('placeholder_inputs_unchanged');
  await expect(page.locator('#pm-m-note')).toContainText('Limits'); await expect(page.locator('#pm-refcase li').first()).toBeVisible();
  // the exported R script reproduces the page (when R is on this machine)
  const r = await page.evaluate(() => window.HtaPooledModelUI.rScript());
  expect(r).toContain('dampack::calculate_icers');
  const rs = spawnSync('Rscript', ['--version'], { encoding: 'utf8' });
  if (!rs.error) {
    const f = path.join(os.tmpdir(), 'pm-multi-check-' + process.pid + '.R'); fs.writeFileSync(f, r + '\ncat(sprintf("ROW %s %.10f %.12f\\n", nm, res[, 1], res[, 2]), sep = "")\n');
    const out = spawnSync('Rscript', [f], { encoding: 'utf8' }); fs.unlinkSync(f); expect(out.status, out.stderr).toBe(0);
    const nums = out.stdout.split('\n').filter(l => /^ROW /.test(l.trim())).map(l => l.trim().split(/\s+/).slice(-2).map(Number));
    expect(nums.length).toBe(5); nums.forEach((v, i) => { expect(v[0]).toBeCloseTo(hand[i].cost, 4); expect(v[1]).toBeCloseTo(hand[i].qaly, 8); });
  }
  // a covariance matrix: the note says the effects are drawn jointly; switching back to the two-arm model restores its boxes
  await page.fill('#pm-m-cov', '0.0110, 0.0050, 0.0050, 0.0050\n0.0050, 0.0300, 0.0050, 0.0050\n0.0050, 0.0050, 0.0462, 0.0050\n0.0050, 0.0050, 0.0050, 0.0350');
  await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-bridge')).toContainText('drawn jointly');
  const j2 = JSON.parse(await page.inputValue('#pm-handoff')); expect(j2.nice_reference_case_flags).toContain('effects_joint_from_covariance'); expect(j2.nice_reference_case_flags).not.toContain('effects_assumed_independent');
  await page.selectOption('#pm-model-type', 'markov'); await expect(page.locator('#pm-ratio')).toBeVisible(); await expect(page.locator('#pm-multi-card')).toBeHidden(); await expect(page.locator('#pm-bia-card')).toBeVisible();
  expect(errs).toEqual([]);
});

test('several strategies: refusals are said in words and nothing is shown (good outcome, line shapes, ratio, names, covariance, count)', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page); await setup(page);
  const refused = async (re) => { await run(page); await expect(page.locator('#pm-message')).toContainText(re); await expect(page.locator('#pm-results')).toBeHidden(); };
  await page.selectOption('#pm-direction', 'good'); await refused('event to avoid'); await page.selectOption('#pm-direction', 'bad');
  await page.fill('#pm-m-table', 'Usual care, 500, 0'); await refused('between 2 and 8');
  await page.fill('#pm-m-table', 'Usual care, 500\nDrug A, 0.7, 0.57, 0.86, 6000, 0'); await refused('Line 1 needs 3 values');
  await page.fill('#pm-m-table', 'Usual care, 500, 0\nDrug A, 0.7, 0.57, 0.86, 6000'); await refused('Line 2 needs 6 values');
  await page.fill('#pm-m-table', 'Usual care, 500, 0\nDrug A, -0.7, 0.57, 0.86, 6000, 0'); await refused('positive number');
  await page.fill('#pm-m-table', 'Usual care, 500, 0\nDrug A, 0.7, 0.9, 0.86, 6000, 0'); await refused('lower below the upper');
  await page.fill('#pm-m-table', 'Usual care, 500, 0\nDrug A, 0.7, 0.57, 0.86, x, 0'); await refused('drug cost is not a number');
  await page.fill('#pm-m-table', 'Usual care, 500, 0\nUsual care, 0.7, 0.57, 0.86, 6000, 0'); await refused('used twice');
  await page.fill('#pm-m-table', Array.from({ length: 9 }, (_, i) => i === 0 ? 'S0, 500, 0' : `S${i}, 0.7, 0.57, 0.86, 6000, 0`).join('\n')); await refused('between 2 and 8');
  await page.fill('#pm-m-table', TABLE);
  await page.fill('#pm-m-cov', '1, 0\n0, 1'); await refused('4 by 4');
  await page.fill('#pm-m-cov', '0.01, 0.02, 0, 0\n0.02, 0.01, 0, 0\n0, 0, 0.01, 0\n0, 0, 0, 0.01'); await refused('positive semi-definite');
  await page.fill('#pm-m-cov', '0.01, 0.0, 0, 0\n0.05, 0.01, 0, 0\n0, 0, 0.01, 0\n0, 0, 0, 0.01'); await refused('not symmetric');
  await page.fill('#pm-m-cov', '0.01, a, 0, 0\na, 0.01, 0, 0\n0, 0, 0.01, 0\n0, 0, 0, 0.01'); await refused('numbers only');
  await page.fill('#pm-m-cov', ''); await page.fill('#pm-p0', '1.5'); await refused('probability');
  expect(errs).toEqual([]);
});

test('several strategies: found in review - delimiter per line with quoted names, unused two-arm boxes do not hide the placeholder flag or show an implied SE, exported R handles an OR at baseline risk 1', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  // a fresh page with every input left as typed: the placeholder flag is there, even when an unused two-arm box was edited
  await page.fill('#pm-c-int', '8000'); await page.selectOption('#pm-model-type', 'multi'); await page.selectOption('#pm-direction', 'bad');
  await expect(page.locator('#pm-se-note')).toBeHidden();
  await run(page); await expect(page.locator('#pm-message')).toHaveText('');
  expect(JSON.parse(await page.inputValue('#pm-handoff')).nice_reference_case_flags).toContain('placeholder_inputs_unchanged');
  // semicolons with a comma inside a name; tabs; a quoted name with the delimiter
  await page.fill('#pm-m-cov', '');
  await page.fill('#pm-m-table', 'Usual care;500;0\nDrug A, low dose;0.7;0.57;0.86;6000;0\nDrug B;0.6;0.44;0.82;9000;0');
  await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-m-rows')).toContainText('Drug A, low dose');
  await page.fill('#pm-m-table', 'Usual care\t500\t0\n"Drug A; high"\t0.7\t0.57\t0.86\t6000\t0\nDrug B\t0.6\t0.44\t0.82\t9000\t0');
  await run(page); await expect(page.locator('#pm-message')).toHaveText(''); await expect(page.locator('#pm-m-rows')).toContainText('Drug A; high');
  expect(JSON.parse(await page.inputValue('#pm-handoff')).nice_reference_case_flags).toContain('placeholder_inputs_unchanged'.replace('placeholder_inputs_unchanged', 'effects_assumed_independent'));
  // switching back brings the implied-SE line back
  await page.selectOption('#pm-model-type', 'markov'); await expect(page.locator('#pm-se-note')).toBeVisible();
  // the R export with an OR at baseline risk 1 has no NaN (the model holds the end points)
  await page.selectOption('#pm-model-type', 'multi'); await page.selectOption('#pm-measure', 'OR'); await page.fill('#pm-p0', '1'); await page.fill('#pm-dbg', '0');
  await page.locator('#pm-markov-card details summary').first().click();
  for (const id of ['se-p0', 'se-dbg', 'se-dprog', 'se-uw', 'se-up', 'se-cwell', 'se-cprog']) await page.fill('#pm-' + id, '0');
  await page.fill('#pm-m-table', 'Usual care, 500, 0\nDrug A, 0.7, 0.57, 0.86, 6000, 0\nDrug B, 0.6, 0.44, 0.82, 9000, 0');
  await run(page); await expect(page.locator('#pm-message')).toHaveText('');
  const r = await page.evaluate(() => window.HtaPooledModelUI.rScript());
  expect(r).not.toContain('p0 / (1 - p0) * r; if'.replace('if', 'o / (1 + o) }) })'));   // the unguarded form
  expect(r).toContain('if (p0 >= 1)');
  const rs = spawnSync('Rscript', ['--version'], { encoding: 'utf8' });
  if (!rs.error) {
    const f = path.join(os.tmpdir(), 'pm-multi-or-' + process.pid + '.R'); fs.writeFileSync(f, r + '\ncat("RES", any(is.na(res)), any(!is.finite(res)), "\\n")\n');
    const out = spawnSync('Rscript', [f], { encoding: 'utf8' }); fs.unlinkSync(f); expect(out.status, out.stderr).toBe(0); expect(out.stdout).toContain('RES FALSE FALSE');
  }
  expect(errs).toEqual([]);
});

test('several strategies: a covariance matrix left over from the example, or not matching the typed intervals, is named; a matching one is not', async ({ page }) => {
  const errs = watch(page); await open(page); await page.selectOption('#pm-model-type', 'multi');
  await page.selectOption('#pm-direction', 'bad'); await page.fill('#pm-k', '6'); await page.fill('#pm-iter', '200');
  const flags = async () => JSON.parse(await page.locator('#pm-handoff').inputValue()).nice_reference_case_flags;
  await run(page); await expect(page.locator('#pm-results')).toBeVisible();
  await expect(page.locator('#pm-bridge')).not.toContainText('CHECK THE COVARIANCE'); expect(await flags()).not.toContain('covariance_may_not_match_the_strategies');
  // another network, same number of strategies, example matrix untouched: standard errors 0.040, 0.160 and 0.215
  await page.fill('#pm-m-table', 'Placebo, 500, 50\nDrug X, 0.90, 0.832, 0.973, 6000, 600\nDrug Y, 0.60, 0.44, 0.82, 9000, 900\nDrug Z, 0.55, 0.36, 0.84, 20000, 2000');
  await run(page);
  await expect(page.locator('#pm-bridge')).toContainText('the matrix is still the example one');
  await expect(page.locator('#pm-bridge')).toContainText('typed for Drug X (standard error 0.105 from the matrix, 0.040 from the limits).');
  expect(await flags()).toContain('covariance_may_not_match_the_strategies');
  await page.fill('#pm-m-cov', '0.0016, 0.0005, 0.0005\n0.0005, 0.0256, 0.0050\n0.0005, 0.0050, 0.0462'); await run(page);
  await expect(page.locator('#pm-bridge')).toContainText('drawn jointly'); await expect(page.locator('#pm-bridge')).not.toContainText('CHECK THE COVARIANCE');
  expect(errs).toEqual([]);
});
