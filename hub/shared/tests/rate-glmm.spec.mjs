// rate-glmm page in the browser: the numbers on screen equal metafor::rma.glmm (saved R reference),
// bad input is refused with the line named, decimal commas are read, results go stale when inputs
// change, and the CSV / R script / JSON downloads carry the same numbers.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { cases as cmelCases } from './fixtures/cmel-likelihood-cases.mjs';

const ref = JSON.parse(readFileSync(new URL('../../../rate-glmm/validate/rate-glmm-reference.json', import.meta.url), 'utf8'));
const refCase = (set, model, nAGQ, group) => ref.cases.find(c => c.set === set && c.model === model && c.nAGQ === nAGQ && (group == null || c.group === group));
const state = page => page.evaluate(() => window.__almRateGlmm.fit);

for (const [name, rows] of Object.entries(cmelCases).filter(([name]) => name !== 'single')) {
  test(`CM.EL accuracy guard and result state: ${name}`, async ({ page }) => {
    await open(page);
    await expect(page.locator('#btn-json')).toBeEnabled();
    await page.selectOption('#f-model', 'CM.EL');
    await page.fill('#f-data', 'study,events_1,time_1,events_2,time_2\n' + rows.map((r,i)=>[`S${i}`,...r].join(',')).join('\n'));
    await page.click('#btn-run');
    if (['ratio 1.2','eight varying ratios'].includes(name)) {
      const f=await state(page);
      expect(f.likelihoodCheck.difference).toBeLessThanOrEqual(.05);
      await expect(page.locator('#btn-json')).toBeEnabled();
      return;
    }
    await expect(page.locator('#result')).toContainText(/CM\.EL.*(?:not identifiable|likelihood accuracy)/);
    for (const selector of ['#tbl-main','#tbl-studies','#tbl-het','#plot svg']) await expect(page.locator(selector)).toHaveCount(0);
    for (const id of ['btn-csv','btn-json','btn-r']) await expect(page.locator('#'+id)).toBeDisabled();
    await expect(page.locator('#analysis-status')).toBeHidden();
    expect(await page.evaluate(()=>window.__almRateGlmm)).toBeNull();
  });
}

test('accepted CM.EL reports the independent final likelihood in JSON', async ({page}) => {
  await open(page);
  await page.selectOption('#f-model','CM.EL');
  await page.fill('#f-data','study,events_1,time_1,events_2,time_2\nS1,1,1,3,1');
  await page.click('#btn-run');
  const f=await state(page);
  expect(Math.abs(f.likelihoodCheck.logLik-Math.log(27/64))).toBeLessThan(1e-6);
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#btn-json')]);
  const exported=JSON.parse(readFileSync(await download.path(),'utf8')).result;
  expect(exported.likelihoodCheck).toEqual(f.likelihoodCheck);
});

test('H008: nonidentifiable CM.EL clears the prior result and disables all exports', async ({ page }) => {
  await open(page);
  await expect(page.locator('#btn-json')).toBeEnabled();
  await page.selectOption('#f-kind', 'ratio');
  await page.selectOption('#f-model', 'CM.EL');
  await page.fill('#f-data', 'study,events_1,time_1,events_2,time_2\ns0,0,1,1,1\ns1,1,1,0,1\ns2,1,2,0,2');
  await page.click('#btn-run');
  await expect(page.locator('#result')).toContainText(/CM\.EL.*not identifiable/);
  await expect(page.locator('#tbl-main')).toHaveCount(0);
  await expect(page.locator('#tbl-studies')).toHaveCount(0);
  await expect(page.locator('#plot svg')).toHaveCount(0);
  await expect(page.locator('#analysis-status')).toBeHidden();
  for (const id of ['btn-csv', 'btn-r', 'btn-json']) await expect(page.locator('#' + id)).toBeDisabled();
  expect(await page.evaluate(() => window.__almRateGlmm)).toBeNull();
});

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/rate-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  return errors;
}

test('the built-in example is the saved R data set (Hart 1999) and runs on load without errors', async ({ page }) => {
  const errors = await open(page);
  const d = ref.sets.hart1999;
  const rows = (await page.locator('#f-data').inputValue()).trim().split('\n').slice(1);
  expect(rows).toEqual(d.study.map((s, i) => [s, d.x1[i], d.t1[i], d.x2[i], d.t2[i]].join(',')));
  await expect(page.locator('#analysis-status')).toBeVisible();
  const f = await state(page), m = refCase('hart1999', 'UM.FS', 7).metafor;
  expect(Math.abs(f.estimate - m.beta)).toBeLessThan(1e-4);
  expect(Math.abs(f.se - m.se)).toBeLessThan(1e-4);
  await expect(page.locator('#tbl-main tbody tr').nth(0)).toContainText(`${Math.exp(m.beta).toFixed(4)} (${Math.exp(m['ci.lb']).toFixed(4)} to ${Math.exp(m['ci.ub']).toFixed(4)})`);
  expect(errors).toEqual([]);
});

test('all three rate-ratio models equal metafor on the catheter data (Niel-Weise 2008)', async ({ page }) => {
  await open(page);
  await page.locator('#f-example').selectOption('niel');
  for (const [model, nq] of [['UM.FS', 7], ['CM.EL', 7], ['UM.RS', 1]]) {
    await page.locator('#f-model').selectOption(model);
    await page.locator('#btn-run').click();
    const f = await state(page), m = refCase('nielweise2008', model, nq).metafor;
    expect(f.model).toBe(model);
    expect(f.nAGQ).toBe(nq);
    expect(Math.abs(f.estimate - m.beta)).toBeLessThan(model === 'UM.RS' ? 2e-3 : 1e-4);
    expect(Math.abs(f.tau2 - m.tau2)).toBeLessThan(model === 'UM.RS' ? 2e-3 : 1e-4);
    expect(Math.abs(f.QE.LRT - m['QE.LRT'])).toBeLessThan(1e-4);
    await expect(page.locator('#tbl-het tbody tr').nth(0)).toContainText(m['QE.LRT'].toFixed(2));
  }
  await expect(page.locator('#het')).toContainText('variance of the study baseline rates');
  await expect(page.locator('#plot svg')).toBeVisible();
  await expect(page.locator('#tbl-studies tbody tr')).toHaveCount(9);
});

test('single rates: pooled rate per 1,000 and Laplace option equal metafor (IRLN)', async ({ page }) => {
  await open(page);
  await page.locator('#f-example').selectOption('hart1');
  let f = await state(page), m = refCase('hart1999', 'IRLN', 7, 1).metafor;
  expect(Math.abs(f.estimate - m.beta)).toBeLessThan(1e-4);
  expect(Math.abs(f.tau2 - m.tau2)).toBeLessThan(1e-4);
  await expect(page.locator('#tbl-main caption')).toContainText('Rate per 1,000 units of person-time');
  await expect(page.locator('#tbl-main tbody tr').nth(0)).toContainText((1000 * Math.exp(m.beta)).toFixed(2));
  await expect(page.locator('#row-model')).toBeHidden();
  await page.locator('#f-nagq').selectOption('1');
  await page.locator('#btn-run').click();
  f = await state(page); m = refCase('hart1999', 'IRLN', 1, 1).metafor;
  expect(f.nAGQ).toBe(1);
  expect(Math.abs(f.estimate - m.beta)).toBeLessThan(2e-3);
  await expect(page.locator('#result')).toContainText('Laplace approximation');
});

test('a study with no events in either group is named as left out; Wald test withheld with a zero count', async ({ page }) => {
  await open(page);
  await page.locator('#f-example').selectOption('sparse');
  const f = await state(page), m = refCase('sparse', 'UM.FS', 7).metafor;
  expect(f.k).toBe(m.k);
  expect(Math.abs(f.estimate - m.beta)).toBeLessThan(1e-4);
  await expect(page.locator('#result')).toContainText('Left out: S4');
  await expect(page.locator('#tbl-het')).toContainText('not available (a zero count)');
  await expect(page.locator('#het')).toContainText('τ² = 0 ');
});

test('semicolon-separated input with decimal commas is read, and said so', async ({ page }) => {
  await open(page);
  const d = ref.sets.sparse;
  const txt = d.study.map((s, i) => [s, d.x1[i], String(d.t1[i]).replace('.', ','), d.x2[i], String(d.t2[i]).replace('.', ',')].join(';')).join('\n');
  await page.locator('#f-data').fill('study;events_1;time_1;events_2;time_2\n' + txt);
  await page.locator('#btn-run').click();
  const f = await state(page), m = refCase('sparse', 'UM.FS', 7).metafor;
  expect(Math.abs(f.estimate - m.beta)).toBeLessThan(1e-4);
  await expect(page.locator('#result')).toContainText(/decimal comma/i);
});

test('a row that cannot be read stops the analysis and names the line; nothing is dropped silently', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill('A,5,200,6,210\nB,7,x,3,215\nC,2,100,3');
  await page.locator('#btn-run').click();
  const issues = page.locator('#input-issues');
  await expect(issues).toContainText('line 2: "x" is not a number (time_1)');
  await expect(issues).toContainText('line 3: 4 fields, expected 5');
  await expect(page.locator('#tbl-main')).toHaveCount(0);
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await expect(page.locator('#analysis-status')).toBeHidden();
  await page.locator('#f-data').fill('A,5,200,6,210\nB,2.5,100,3,215\nC,2,0,3,100\nA,1,10,1,10');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('line 2: events_1 must be a whole number of 0 or more');
  await expect(issues).toContainText('line 3: time_1 must be greater than 0');
  await expect(issues).toContainText('line 4: the label "A" is used twice (line 1)');
  // a ratio that cannot be estimated is refused with the reason
  await page.locator('#f-data').fill('A,0,200,6,210\nB,0,100,3,215');
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText('one group has no events in any study');
});

test('changing an input marks the result stale and disables the downloads until the next run', async ({ page }) => {
  await open(page);
  await expect(page.locator('#btn-csv')).toBeEnabled();
  await page.locator('#f-level').selectOption('0.9');
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await expect(page.locator('#analysis-status')).toBeHidden();
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await page.locator('#f-test').selectOption('t');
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
  expect(csvName).toBe('rate-glmm-results.csv');
  const lines = csv.trim().split('\r\n');
  expect(lines[0]).toBe('section,name,estimate,se,lower,upper,p_value,scale');
  const re = lines.find(l => l.startsWith('pooled,random effects,')).split(',');
  expect(Number(re[2])).toBe(f.estimate);
  expect(Number(re[3])).toBe(f.se);
  expect(lines.filter(l => l.startsWith('study,')).length).toBe(6);
  const [rName, r] = await grab('#btn-r');
  expect(rName).toBe('rate-glmm-metafor.R');
  expect(r).toContain('library(metafor)');
  expect(r).toContain('x1 = c(9, 8, 3, 6, 7, 20)');
  expect(r).toContain('rma.glmm(measure = "IRR", x1i = x1, t1i = t1, x2i = x2, t2i = t2');
  expect(r).toContain('model = "UM.FS", nAGQ = 7, level = 95, test = "z"');
  expect(r).toContain('metainc(x1, t1, x2, t2');
  const [jName, json] = await grab('#btn-json');
  expect(jName).toBe('rate-glmm-results.json');
  expect(JSON.parse(json).result.estimate).toBe(f.estimate);
});

// A single rate has no null value: z = log(rate) / SE tests "rate = 1 per unit of person-time", which changes with the
// unit the person-time was entered in (R package meta, register rows 17-18, reports such p-values for single-group
// GLMMs when no null value was given). The table leaves the cell empty; the downloads must not carry the p-value either.
test('single rates: no p-value against an unstated null in the table, the CSV or the JSON', async ({ page }) => {
  await open(page);
  const grab = async id => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator(id).click()]); return [d.suggestedFilename(), readFileSync(await d.path(), 'utf8')]; };
  const fitAs = async (text) => {
    await page.locator('#f-kind').selectOption('single');
    await page.locator('#f-data').fill(text);
    await page.locator('#btn-run').click();
    await expect(page.locator('#tbl-main')).toContainText('Rate per');
    const csv = (await grab('#btn-csv'))[1].trim().split('\r\n'), json = JSON.parse((await grab('#btn-json'))[1]);
    return { csv, json, main: await page.locator('#tbl-main tbody tr').nth(0).locator('td').allTextContents() };
  };
  const years = await fitAs('study,events,person_time\nS1,4,110\nS2,0,95\nS3,12,300\nS4,7,210\nS5,30,500');
  const months = await fitAs('study,events,person_time\nS1,4,1320\nS2,0,1140\nS3,12,3600\nS4,7,2520\nS5,30,6000');   // the same follow-up in months
  for (const r of [years, months]) {
    expect(r.main[r.main.length - 1]).toBe('');                                           // table: empty p-value cell
    for (const name of ['random effects', 'common effect']) {
      const cells = r.csv.find(l => l.startsWith('pooled,' + name + ',')).split(',');
      expect(Number.isFinite(Number(cells[2]))).toBe(true);
      expect(cells[6]).toBe('');                                                          // CSV: no p-value
    }
    expect(r.json.result.p).toBeNull(); expect(r.json.result.statistic).toBeNull();
    expect(r.json.result.common.p).toBeNull();
    expect(r.json.note).toContain('no p-value');
  }
  // the pooled rate is the same once the unit is allowed for; only the unit-dependent test differed
  const yr = Number(years.csv.find(l => l.startsWith('pooled,random effects,')).split(',')[2]), mo = Number(months.csv.find(l => l.startsWith('pooled,random effects,')).split(',')[2]);
  expect(Math.abs(yr - (mo + Math.log(12)))).toBeLessThan(1e-6);
  // rate ratios keep their p-value (null value: ratio 1)
  await page.locator('#f-kind').selectOption('ratio');
  await page.locator('#f-data').fill('study,events_1,time_1,events_2,time_2\nA,4,110,9,115\nB,12,300,15,290\nC,30,500,41,480');
  await page.locator('#btn-run').click();
  await expect(page.locator('#tbl-main')).toContainText('Incidence rate ratio');
  const f = await state(page), cells = (await grab('#btn-csv'))[1].trim().split('\r\n').find(l => l.startsWith('pooled,random effects,')).split(',');
  expect(Number(cells[6])).toBe(f.p);
  expect(JSON.parse((await grab('#btn-json'))[1]).result.p).toBe(f.p);
});

test('every control has an accessible name and the plot has a text alternative', async ({ page }) => {
  await open(page);
  const unnamed = await page.evaluate(() => [...document.querySelectorAll('input, select, textarea, button')].filter(el => {
    const lab = el.labels && el.labels.length ? el.labels[0].textContent.trim() : '';
    return !(lab || el.getAttribute('aria-label') || el.textContent.trim());
  }).map(el => el.id || el.outerHTML.slice(0, 60)));
  expect(unnamed).toEqual([]);
  await expect(page.locator('#plot svg title')).toHaveText(/Forest plot/);
  await expect(page.locator('#plot svg desc')).toContainText('6 studies');
});
