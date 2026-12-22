// missing-outcome-ma page in the browser: the numbers on screen equal metasens::metamiss (saved R
// reference), bad input is refused with the line named, decimal commas are read, results go stale
// when inputs change, and the CSV / R script / JSON downloads carry the same numbers.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../missing-outcome-ma/validate/metamiss-reference.json', import.meta.url), 'utf8'));
const refCase = (set, sm, method, extra = {}) => ref.cases.find(c => c.set === set && c.opts.sm === sm && c.opts.method === method
  && c.opts.tau2Method === (extra.tau || 'REML') && c.opts.hk === false && c.opts.level === 0.95 && c.opts.smallValues === (extra.small || 'desirable')
  && (method !== 'IMOR' || (c.opts.imorE === extra.e && c.opts.imorC === extra.c)));
const fmt = x => { const a = Math.abs(x); const d = Math.max(0, 3 - Math.floor(Math.log10(a))); return x.toFixed(d); };

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/missing-outcome-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  return errors;
}

test('the built-in example is the saved R data set and runs on load without errors', async ({ page }) => {
  const errors = await open(page);
  const rows = (await page.locator('#f-data').inputValue()).trim().split('\n').slice(1);
  expect(rows).toEqual(ref.sets.linde2015.map(s => [s.label, s.ee, s.ne, s.me, s.ec, s.nc, s.mc].join(',')));
  await expect(page.locator('#analysis-status')).toBeVisible();
  expect(errors).toEqual([]);
});

test('IMOR 2 and 0.5: pooled risk ratio, interval and tau2 on screen equal metamiss', async ({ page }) => {
  await open(page);
  await page.locator('#f-imor-e').fill('2');
  await page.locator('#f-imor-c').fill('0.5');
  await page.locator('#btn-run').click();
  const r = refCase('linde2015', 'RR', 'IMOR', { e: 2, c: 0.5 });
  const main = page.locator('#tbl-main');
  await expect(main.locator('tbody tr').nth(0)).toContainText(`${fmt(Math.exp(r['TE.common']))} (${fmt(Math.exp(r['lower.common']))} to ${fmt(Math.exp(r['upper.common']))})`);
  await expect(main.locator('tbody tr').nth(1)).toContainText(`${fmt(Math.exp(r['TE.random']))} (${fmt(Math.exp(r['lower.random']))} to ${fmt(Math.exp(r['upper.random']))})`);
  await expect(main.locator('tbody tr').nth(2)).toContainText(`${fmt(Math.exp(r['lower.predict']))} to ${fmt(Math.exp(r['upper.predict']))}`);
  const state = await page.evaluate(() => window.__almMissingOutcome.main);
  expect(Math.abs(state.random.tau2 - r.tau2) / r.tau2).toBeLessThan(5e-4);
  state.rows.forEach((row, i) => { expect(Math.abs(row.te - r.TE[i])).toBeLessThan(1e-12); expect(Math.abs(row.se - r.seTE[i])).toBeLessThan(1e-12); });
});

test('every strategy in the side-by-side table equals metamiss (odds ratio)', async ({ page }) => {
  await open(page);
  await page.locator('#f-sm').selectOption('OR');
  await page.locator('#f-small').selectOption('desirable');
  await page.locator('#btn-run').click();
  const list = await page.evaluate(() => window.__almMissingOutcome.list.map(r => ({ method: r.method, common: r.common.te, random: r.random.te, k: r.k })));
  expect(list.map(r => r.method)).toEqual(['AC', '0', '1', 'pc', 'pe', 'p', 'b', 'w', 'GH', 'IMOR']);
  for (const row of list.filter(r => r.method !== 'IMOR')) {
    const r = refCase('linde2015', 'OR', row.method);
    expect(row.k).toBe(r.k);
    expect(Math.abs(row.common - r['TE.common'])).toBeLessThan(1e-6);
    expect(Math.abs(row.random - r['TE.random'])).toBeLessThan(5e-4);
  }
  await expect(page.locator('#tbl-sens tbody tr')).toHaveCount(10);
  await expect(page.locator('#plot svg')).toBeVisible();
  await expect(page.locator('#tbl-grid tbody tr')).toHaveCount(5);
});

test('semicolon-separated input with decimal commas in the IMOR boxes is read, and said so', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill('study;events_e;observed_e;missing_e;events_c;observed_c;missing_c\nBeasley;29;47;22;20;34;34\nSelman;17;18;11;7;11;18');
  await page.locator('#f-imor-e').fill('0,5');
  await page.locator('#f-imor-c').fill('2');
  await page.locator('#f-small').selectOption('desirable');
  await page.locator('#btn-run').click();
  const r = refCase('manual', 'RR', 'IMOR', { e: 0.5, c: 2 });
  const state = await page.evaluate(() => window.__almMissingOutcome.main);
  expect(Math.abs(state.common.te - r['TE.common'])).toBeLessThan(1e-12);
  await expect(page.locator('#result')).toContainText('IMOR 0.5000 (experimental), 2.000 (control)');
  await expect(page.locator('#result')).toContainText('Fewer than 3 trials: no prediction interval');
});

test('a row that cannot be read stops the analysis and names the line; nothing is dropped silently', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill('A,5,20,1,6,20,2\nB,7,x,0,3,21,1\nC,25,20,0,3,21,1\nD,1,5,2,3');
  await page.locator('#btn-run').click();
  const issues = page.locator('#input-issues');
  await expect(issues).toContainText('line 2: "x" is not a number (observed_e)');
  await expect(issues).toContainText('line 4: 5 fields, expected 7');
  await expect(page.locator('#tbl-main')).toHaveCount(0);
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await expect(page.locator('#analysis-status')).toBeHidden();
  // counts that are impossible are refused too
  await page.locator('#f-data').fill('A,5,20,1,6,20,2\nC,25,20,0,3,21,1');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('C: events exceed the participants with an outcome (experimental)');
  // decimal commas in a comma-separated table cannot be told from extra columns: refused with advice
  await page.locator('#f-data').fill('A,5,20,1,6,20,2,5');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('8 fields, expected 7');
});

test('a trial that cannot be estimated is listed, as R drops it; the standard correction keeps it', async ({ page }) => {
  await open(page);
  await page.locator('#f-example').selectOption('edge');
  await page.locator('#f-sm').selectOption('OR');
  await page.locator('#f-method').selectOption('pc');
  await page.locator('#f-small').selectOption('desirable');
  await page.locator('#btn-run').click();
  const r = refCase('edge', 'OR', 'pc');
  expect(r.TE[1]).toBe('NaN');
  await expect(page.locator('#result')).toContainText('Left out, not estimable: E2');
  await expect(page.locator('#result')).toContainText('3 trials pooled');
  const te = await page.evaluate(() => window.__almMissingOutcome.main.random.te);
  expect(Math.abs(te - r['TE.random'])).toBeLessThan(5e-4);
  await page.locator('#f-incr').selectOption('standard');
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText('4 trials pooled');
  await expect(page.locator('#result')).not.toContainText('Left out');
});

test('changing an input marks the result stale and disables the downloads until the next run', async ({ page }) => {
  await open(page);
  await expect(page.locator('#btn-csv')).toBeEnabled();
  await page.locator('#f-sm').selectOption('RD');
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await expect(page.locator('#analysis-status')).toBeHidden();
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-stale')).toBeHidden();
  await expect(page.locator('#btn-csv')).toBeEnabled();
  await expect(page.locator('#tbl-main caption')).toContainText('Risk difference');
});

test('downloads: CSV, R script and JSON carry the numbers on screen', async ({ page }) => {
  await open(page);
  const grab = async id => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator(id).click()]); return [d.suggestedFilename(), readFileSync(await d.path(), 'utf8')]; };
  const state = await page.evaluate(() => window.__almMissingOutcome);
  const [csvName, csv] = await grab('#btn-csv');
  expect(csvName).toBe('missing-outcome-results.csv');
  const lines = csv.trim().split('\r\n');
  expect(lines[0]).toBe('section,assumption,trial_or_model,estimate,se,lower,upper,p_value,tau2,Q,I2,k,scale');
  const pc = lines.find(l => l.startsWith('pooled,Missing have the risk of the control arm,random effects,')).split(',');
  expect(Number(pc[3])).toBe(state.list.find(r => r.method === 'pc').random.te);
  expect(lines.filter(l => l.startsWith('trial,')).length).toBe(10 * 14);
  const [rName, r] = await grab('#btn-r');
  expect(rName).toBe('missing-outcome-metasens.R');
  expect(r).toContain('library(metasens)');
  expect(r).toContain('events_e = c(20, 16, 55, 16, 183, 37, 15, 60, 35, 14, 10, 34, 32, 43)');
  expect(r).toContain('res <- metamiss(m, missing_e, missing_c, IMOR.e = 2, IMOR.c = 2)');
  expect(r).toContain('sm = "RR"');
  const [jName, json] = await grab('#btn-json');
  expect(jName).toBe('missing-outcome-results.json');
  expect(JSON.parse(json).detailed.random.te).toBe(state.main.random.te);
});

test('every control has an accessible name and the tables have captions and header cells', async ({ page }) => {
  await open(page);
  for (const name of ['Summary measure', 'Assumption shown in detail', 'IMOR, experimental arm', 'IMOR, control arm', 'An event is', 'Between-trial variance', 'Confidence level', 'Zero-cell correction', 'Example']) {
    await expect(page.getByLabel(name, { exact: true })).toHaveCount(1);
  }
  await expect(page.getByRole('checkbox', { name: 'Hartung-Knapp interval for the random-effects estimate' })).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: /One trial per line/ })).toHaveCount(1);
  for (const id of ['#tbl-main', '#tbl-sens', '#tbl-grid', '#tbl-studies']) {
    await expect(page.locator(`${id} caption`)).not.toBeEmpty();
    expect(await page.locator(`${id} tbody th[scope=row]`).count()).toBeGreaterThan(0);
  }
  await expect(page.getByRole('img', { name: /Pooled random-effects risk ratio under each assumption/ })).toBeVisible();
});
