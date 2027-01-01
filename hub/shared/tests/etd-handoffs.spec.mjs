// Evidence to Decision page: results handed over by other pages, the evidence watch and the panel record, in the real page.
import { test, expect } from '@playwright/test';
const BASE = process.env.ALM_BASE_URL || 'http://localhost:8088';
const P = (o) => ({ pointEstimate: 0.7834567, ciLo: 0.6512345, ciHi: 0.9423456, scale: 'ratio', measure: 'RR', k: 7, label: 'Death', ...o });
async function open(page) { const errs = []; page.on('pageerror', (e) => errs.push(e.message)); await page.goto(BASE + '/etd/'); await expect(page.locator('#t-cr tbody tr').first()).toBeVisible(); return errs; }
const lend = (page, list) => page.evaluate((l) => window.MaPooled.write(l), list);

test('pooled results: rows, evidence text, and a second load that keeps the panel entries', async ({ page }) => {
  const errs = await open(page), rows = page.locator('#t-out tbody tr'), msg = page.locator('#in-msg');
  await page.click('#btn-load-pooled'); await expect(msg).toContainText('No pooled result is waiting');
  await lend(page, [P(), P({ scale: 'linear', measure: 'MD', pointEstimate: -1.23456, ciLo: -2, ciHi: -0.5, label: 'Pain' }), P({ measure: 'RD', scale: 'linear', pointEstimate: -0.02, ciLo: -0.04, ciHi: 0.01, label: 'Stroke' }), P({ measure: undefined, label: 'Unnamed' })]);
  await page.click('#btn-load-pooled'); await expect(msg).toContainText('Loaded 1 new outcome row(s) and wrote 3 result(s)');
  await expect(rows).toHaveCount(1); await expect(page.locator('#e-desirable')).toHaveValue(/Pain: MD -1\.235[\s\S]*Stroke: RD -0\.02[\s\S]*Unnamed: ratio, type not stated, 0\.7835/);
  await rows.first().getByLabel('Event is').selectOption('harm'); await rows.first().getByLabel('Baseline per 1000').fill('100');
  await expect(page.locator('#o-res-0')).toContainText('21.7 fewer');
  await lend(page, [P({ pointEstimate: 0.7, ciLo: 0.6, ciHi: 0.8 })]); await page.click('#btn-load-pooled');
  await expect(msg).toContainText('updated 1'); await expect(rows).toHaveCount(1); await expect(rows.first().getByLabel('Baseline per 1000')).toHaveValue('100'); await expect(page.locator('#o-res-0')).toContainText('30 fewer');
  await page.reload(); await expect(page.locator('#o-res-0')).toContainText('30 fewer');
  expect(errs).toEqual([]);
});

test('HTA hand-off: empty fields, discount rates either way, and the HTA page findings stay after a reload', async ({ page }) => {
  const errs = await open(page), checks = page.locator('#checks');
  await page.click('#btn-hta-load'); await expect(page.locator('#in-msg')).toContainText('No saved result from the HTA');
  const give = async (h) => { await page.evaluate((x) => localStorage.setItem('hta-handoff-v1', JSON.stringify({ _schema: 'hta-handoff-v1', handoff: x })), h); await page.click('#btn-hta-load'); };
  await give({ incremental_cost: 1200, incremental_qaly: 0.05, icer_per_qaly: 24000, nmb_at_25k: 50, nmb_at_35k: 550, prob_ce_25k: 0.51, prob_ce_35k: 0.8, budget_impact_year1: null, discount_rate: 0.035, horizon_years: 40, model_type: 'markov', nice_reference_case_flags: ['placeholder_inputs_unchanged'] });
  await expect(page.locator('#e-costeff')).toHaveValue(/net monetary benefit 50 at 25,000[\s\S]*80% at 35,000/); await expect(page.locator('#e-resources')).toHaveValue('');
  await expect(checks).toContainText('example inputs, unchanged'); await expect(checks).not.toContainText('NICE reference case:');
  await page.reload(); await expect(checks).toContainText('example inputs, unchanged');
  await give({ incremental_cost: 1, incremental_qaly: 1, discount_rate: 3.5, prob_ce_30k: 0.5, nmb_at_30k: 3 });
  await expect(checks).toContainText('20,000 or 30,000 per QALY only'); await expect(checks).not.toContainText('not 3.5% a year'); await expect(checks).not.toContainText('example inputs');
  expect(errs).toEqual([]);
});

test('evidence watch and panel record: loaded, kept after a reload, cleared; nothing wider than a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); const errs = await open(page), checks = page.locator('#checks');
  const file = (o) => ({ name: 'r.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o)) });
  await page.setInputFiles('#in-eos', file({ schema: 'x' })); await expect(page.locator('#in-msg')).toContainText('not an EvidenceOS report');
  await page.setInputFiles('#in-eos', file({ schema: 'evidenceos.report.v0.1', generated_at: '2026-05-14', topic: { name: 'T' }, summary: { new_publications_since_anchor: 1, new_trial_updates_since_anchor: 69 } }));
  await expect(checks).toContainText('1 new publication candidate(s) and 69 new trial record update(s)');
  await page.fill('#coi-name', 'Ann'); await page.click('#btn-coi'); await page.getByLabel('Declaration for Ann').selectOption('has'); await expect(checks).toContainText('no note on how they were managed');
  await page.fill('#log-text', '<b>why</b>'); await page.click('#btn-log'); await expect(page.locator('#t-log')).toContainText('<b>why</b>');
  await page.reload(); await expect(checks).toContainText('69 new trial record'); await expect(page.locator('#t-log')).toContainText('<b>why</b>');
  await page.click('#btn-eos-clear'); await expect(checks).not.toContainText('Evidence watch');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); expect(errs).toEqual([]);
});

test('MAGICapp guideline: a large file is read, one PICO comes in, another PICO is not put under its question unasked', async ({ page }) => {
  const errs = await open(page), msg = page.locator('#in-msg'), rows = page.locator('#t-out tbody tr');
  const d = (e) => ({ outcome: 'Death', importanceLevel: 'LEVEL_9', qualityOfEvidenceLevel: 'LOW', relativeEffectType: 'RR', relativeEffect: e, relativeEffectConfidenceLow: 0.5, relativeEffectConfidenceHigh: 0.95, comparatorEffect: 10, comparatorEffectType: 'HUNDRED' });
  const pico = (i, e) => ({ population: 'Adults', intervention: i, comparator: 'Placebo', outcomes: { dichotomousOutcomes: e.map(d) } });
  const g = { pad: 'x'.repeat(2500000), sections: [{ picos: [pico('Drug A', [0.8, 0.7]), pico('Drug B', [0.6])] }] };
  await page.setInputFiles('#in-magic', { name: 'g.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(g)) }); await expect(msg).toContainText('Found 2 PICO(s)');
  await page.click('#btn-magic'); await expect(msg).toContainText('Imported 2 new outcome row(s)'); await expect(rows).toHaveCount(2); await expect(page.locator('#f-intervention')).toHaveValue('Drug A');
  await page.selectOption('#magic-pico', '1'); await page.click('#btn-magic'); await expect(msg).toContainText('Nothing imported yet: the intervention'); await expect(rows.first().getByLabel('Effect')).toHaveValue('0.8');
  await page.click('#btn-magic'); await expect(msg).toContainText('updated 1'); await expect(page.locator('#f-intervention')).toHaveValue('Drug A');
  await page.setViewportSize({ width: 390, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); expect(errs).toEqual([]);
});
