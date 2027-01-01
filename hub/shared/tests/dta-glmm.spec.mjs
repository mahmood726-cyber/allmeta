// dta-glmm page in the browser: the numbers on screen equal lme4::glmer (saved R reference),
// bad input is refused with the line named, decimal-comma tables are read, results go stale when
// inputs change, and the CSV / R script / JSON downloads carry the same numbers.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../dta-glmm/validate/dta-glmm-reference.json', import.meta.url), 'utf8'));
const refCase = id => ref.cases.find(c => c.id === id);
const state = page => page.evaluate(() => window.__almDtaGlmm.fit);
const expit = x => 1 / (1 + Math.exp(-x));

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/dta-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  return errors;
}
async function example(page, name) { await page.locator('#f-example').selectOption(name); await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60000 }); }

test('the built-in example is the saved R data set (AUDIT-C) and equals glmer', async ({ page }) => {
  const errors = await open(page);
  const d = ref.sets.AuditC;
  const rows = (await page.locator('#f-data').inputValue()).trim().split('\n').slice(1);
  expect(rows).toEqual(d.study.map((s, i) => [s, d.TP[i], d.FN[i], d.FP[i], d.TN[i]].join(',')));
  const f = await state(page), c = refCase('AuditC'), g = c.glmer;
  expect(Math.abs(f.logitSens.estimate - g.fixef[0])).toBeLessThan(2e-3);
  expect(Math.abs(f.logitSpec.estimate - g.fixef[1])).toBeLessThan(2e-3);
  expect(Math.abs(f.logitSens.estimate - c.independent.optimum1.par[3])).toBeLessThan(1e-6);
  expect(Math.abs(f.logitSpec.estimate - c.independent.optimum1.par[4])).toBeLessThan(1e-6);
  await expect(page.locator('#tbl-main tbody tr').nth(0)).toContainText((100 * expit(g.fixef[0])).toFixed(1) + '%');
  await expect(page.locator('#tbl-main tbody tr').nth(1)).toContainText((100 * expit(g.fixef[1])).toFixed(1) + '%');
  await expect(page.locator('#result')).toContainText('Laplace approximation (1 quadrature point, as R glmer)');
  await expect(page.locator('#plot svg')).toBeVisible();
  await expect(page.locator('#tbl-studies tbody tr')).toHaveCount(14);
  await expect(page.locator('#analysis-status')).toBeVisible();
  expect(errors).toEqual([]);
});

test('32 studies with counts (Kearon 1998) and the sparse set with zero cells equal glmer', async ({ page }) => {
  await open(page);
  for (const id of ['kearon1998', 'sparse']) {
    await example(page, id);
    const f = await state(page), g = refCase(id).glmer;
    expect(f.k).toBe(refCase(id).k);
    expect(f.converged).toBe(true);
    expect(Math.abs(f.logitSens.estimate - g.fixef[0])).toBeLessThan(5e-3);
    expect(Math.abs(f.logitSpec.estimate - g.fixef[1])).toBeLessThan(5e-3);
    expect(f.logLik).toBeGreaterThan(g.logLik - 1e-6);
  }
  // Kearon 1998 has two studies with one group only: said on the page and handled in the R script
  await example(page, 'kearon1998');
  await expect(page.locator('#one-group')).toContainText('2 studies report one group only');
  expect(await page.evaluate(() => window.__almDtaGlmmExports.rScript())).toMatch(/glmerControl\(check\.nobs\.vs\.nRE = "ignore", tolPwrss = 1e-10\)\)/);
  await example(page, 'sparse');
  await expect(page.locator('#boundary')).toContainText('on the boundary');
  await expect(page.locator('#result')).toContainText('zero cell');
  await expect(page.locator('#result')).toContainText('without a continuity correction');
});

test('quadrature (5 × 5) equals the independent R optimum, which glmer cannot compute', async ({ page }) => {
  await open(page);
  await page.locator('#f-nagq').selectOption('5');
  await page.locator('#btn-run').click();
  const f = await state(page), o = refCase('AuditC').independent.optimum5;
  expect(f.nAGQ).toBe(5);
  expect(Math.abs(f.logitSens.estimate - o.par[3])).toBeLessThan(1e-6);
  expect(Math.abs(f.logitSpec.estimate - o.par[4])).toBeLessThan(1e-6);
  expect(Math.abs(f.logLik - o.logLik)).toBeLessThan(1e-8);
  await expect(page.locator('#result')).toContainText('5 × 5 quadrature points');
});

test('semicolon-separated input with a header in another order is read', async ({ page }) => {
  await open(page);
  const d = ref.sets.AuditC;
  await page.locator('#f-data').fill('TN;FP;FN;TP;study\n' + d.study.map((s, i) => [d.TN[i], d.FP[i], d.FN[i], d.TP[i], s].join(';')).join('\n'));
  await page.locator('#btn-run').click();
  const f = await state(page);
  expect(Math.abs(f.logitSens.estimate - refCase('AuditC').independent.optimum1.par[3])).toBeLessThan(1e-6);
});

test('a row that cannot be read stops the analysis and names the line; nothing is dropped silently', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill('A,20,5,3,40\nB,7,x,3,21\nC,12,2,1');
  await page.locator('#btn-run').click();
  const issues = page.locator('#input-issues');
  await expect(issues).toContainText('line 2: "x" is not a number (FN)');
  await expect(issues).toContainText('line 3: 4 fields, expected 5');
  await expect(page.locator('#tbl-main')).toHaveCount(0);
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await expect(page.locator('#analysis-status')).toBeHidden();
  await page.locator('#f-data').fill('A,20,5,3,40\nB,7.5,2,3,21\nC,0,0,0,0\nA,5,1,2,30');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('line 2: TP must be a whole number of 0 or more');
  await expect(issues).toContainText('line 3: all four cells are 0');
  await expect(issues).toContainText('line 4: the label "A" is used twice (line 1)');
  await page.locator('#f-data').fill('A,20,5,3,40');
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText('At least two studies');
});

test('changing an input marks the result stale and disables the downloads until the next run', async ({ page }) => {
  await open(page);
  await expect(page.locator('#btn-csv')).toBeEnabled();
  await page.locator('#f-level').selectOption('0.9');
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await expect(page.locator('#analysis-status')).toBeHidden();
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-stale')).toBeHidden();
  await expect(page.locator('#btn-csv')).toBeEnabled();
  await expect(page.locator('#tbl-main caption')).toContainText('90% confidence interval');
});

test('downloads: CSV, R script and JSON carry the numbers on screen', async ({ page }) => {
  await open(page);
  const grab = async id => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator(id).click()]); return [d.suggestedFilename(), readFileSync(await d.path(), 'utf8')]; };
  const f = await state(page);
  const [csvName, csv] = await grab('#btn-csv');
  expect(csvName).toBe('dta-glmm-results.csv');
  const lines = csv.trim().split('\r\n');
  expect(lines[0]).toBe('section,name,estimate,lower,upper,scale_estimate,scale_se,scale');
  const se = lines.find(l => l.startsWith('summary,sensitivity,')).split(',');
  expect(Number(se[2])).toBe(f.sens.estimate);
  expect(Number(se[5])).toBe(f.logitSens.estimate);
  expect(lines.filter(l => l.startsWith('study sensitivity,')).length).toBe(14);
  const [rName, r] = await grab('#btn-r');
  expect(rName).toBe('dta-glmm-lme4.R');
  expect(r).toContain('library(lme4)');
  expect(r).toContain('TP = c(' + ref.sets.AuditC.TP.join(', ') + ')');
  expect(r).toContain('glmer(cbind(true, n - true) ~ 0 + sens + spec + (0 + sens + spec | study), data = long, family = binomial,\n  control = glmerControl(tolPwrss = 1e-10))');
  const [jName, json] = await grab('#btn-json');
  expect(jName).toBe('dta-glmm-results.json');
  expect(JSON.parse(json).result.logitSens.estimate).toBe(f.logitSens.estimate);
});

test('every control has an accessible name and the plot has a text alternative', async ({ page }) => {
  await open(page);
  const unnamed = await page.evaluate(() => [...document.querySelectorAll('input, select, textarea, button')].filter(el => {
    const lab = el.labels && el.labels.length ? el.labels[0].textContent.trim() : '';
    return !(lab || el.getAttribute('aria-label') || el.textContent.trim());
  }).map(el => el.id || el.outerHTML.slice(0, 60)));
  expect(unnamed).toEqual([]);
  await expect(page.locator('#plot svg > title')).toHaveText(/ROC space/);
  await expect(page.locator('#plot svg > desc')).toContainText('14 studies');
});
