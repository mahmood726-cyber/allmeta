// crossed-ma page in the browser: the numbers on screen equal metafor::rma.mv (saved R reference),
// bad input is refused with the line or column named, decimal commas are read, results go stale
// when inputs change, and the CSV / R script / JSON downloads carry the same numbers.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../crossed-ma/validate/crossed-ma-reference.json', import.meta.url), 'utf8'));
const refCase = id => ref.cases.find(c => c.id === id);
const state = page => page.evaluate(() => window.__almCrossedMa.fit);
const near = (a, b, tol) => expect(Math.abs(a - b)).toBeLessThan(tol * Math.max(1, Math.abs(b)));

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/crossed-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  return errors;
}
async function run(page) { await page.locator('#btn-run').click(); await expect(page.locator('#analysis-status')).toBeVisible(); }
async function example(page, name) { await page.locator('#f-example').selectOption(name); await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60000 }); }

test('the built-in example is the saved R data set and equals metafor (schools within districts)', async ({ page }) => {
  const errors = await open(page);
  const d = ref.sets.konstantopoulos2011;
  const rows = (await page.locator('#f-data').inputValue()).trim().split('\n');
  expect(rows[0]).toBe('district,school,study,year,yi,vi');
  expect(rows.length).toBe(57);
  expect(rows[1]).toBe([d.district[0], d.school[0], d.study[0], d.year[0], d.yi[0], d.vi[0]].join(','));
  const f = await state(page), c = refCase('k11-nested-REML'), m = c.metafor;
  near(f.beta[0], m.beta[0], 1e-6); near(f.se[0], m.se[0], 1e-6);
  f.sigma2.forEach((s, j) => { near(s, m.sigma2[j], 1e-6); near(s, c.exact.sigma2[j], 1e-10); });
  await expect(page.locator('#tbl-main tbody tr').nth(0)).toContainText(m.beta[0].toFixed(4));
  await expect(page.locator('#tbl-comp tbody tr').nth(0)).toContainText(['district', '11', m.sigma2[0].toFixed(5)].join(''));
  await expect(page.locator('#tbl-comp tbody tr').nth(1)).toContainText('district/school');
  await expect(page.locator('#pred')).toContainText(`${m['pi.lb'].toFixed(4)} to ${m['pi.ub'].toFixed(4)}`);
  await expect(page.locator('#plot svg')).toBeVisible();
  expect(errors).toEqual([]);
});

test('profile intervals of the variances equal metafor confint; they can be switched off', async ({ page }) => {
  await open(page);
  const f = await state(page), c = refCase('k11-nested-REML');
  f.terms.forEach((t, j) => { near(t.lower, c.confint[j].lower, 1e-4); near(t.upper, c.confint[j].upper, 1e-4); });
  await expect(page.locator('#tbl-comp thead')).toContainText('95% CI for σ² (profile)');
  await page.locator('#f-profile').selectOption('no');
  await run(page);
  await expect(page.locator('#tbl-comp thead')).not.toContainText('profile');
});

test('crossed groupings: studies and species (White 2020), REML and ML', async ({ page }) => {
  await open(page);
  await page.locator('#f-profile').selectOption('no');
  await example(page, 'white');
  let f = await state(page), m = refCase('white-crossed-REML').metafor;
  expect(f.terms.map(t => t.levels)).toEqual(m.nlvls);
  f.sigma2.forEach((s, j) => near(s, m.sigma2[j], 1e-6));
  near(f.logLik, m.logLik, 1e-7);
  await page.locator('#f-method').selectOption('ML');
  await run(page);
  f = await state(page); const c = refCase('white-crossed-ML');
  f.sigma2.forEach((s, j) => near(s, c.exact.sigma2[j], 1e-10));
  near(f.beta[0], c.metafor.beta[0], 1e-6);
});

test('a moderator, the t distribution and a variance on the boundary', async ({ page }) => {
  await open(page);
  await example(page, 'crossed');
  await page.locator('#f-test').selectOption('t');
  await run(page);
  let f = await state(page), m = refCase('crossed-mod-t').metafor;
  near(f.beta[1], m.beta[1], 1e-6); near(f.pval[1], m.pval[1], 1e-6); near(f.QM.statistic, m.QM, 1e-6);
  await expect(page.locator('#tbl-tests')).toContainText('Moderators (F)');
  await expect(page.locator('#result')).toContainText('t distribution with 28 df');
  await expect(page.locator('#pred')).toHaveCount(0);
  await page.locator('#f-mods').fill('');
  await page.locator('#f-test').selectOption('z');
  await page.locator('#f-terms').fill('rater, site, rater:site');
  await run(page);
  f = await state(page); m = refCase('crossed-interaction-REML').metafor;
  expect(f.sigma2[2]).toBe(0);
  near(f.sigma2[0], m.sigma2[0], 1e-6);
  await expect(page.locator('#tbl-comp tbody tr').nth(2)).toContainText('0 (boundary)');
  await expect(page.locator('#components')).toContainText('estimated as exactly zero');
});

test('semicolons, decimal commas and a standard-error column are read, and said so', async ({ page }) => {
  await open(page);
  const d = ref.sets.crossed, dc = x => String(x).replace('.', ',');
  await page.locator('#f-data').fill('rater;site;yi;se\n' + d.yi.map((y, i) => [d.rater[i], d.site[i], dc(y), dc(Math.sqrt(d.vi[i]))].join(';')).join('\n'));
  await page.locator('#f-terms').fill('rater, site');
  await run(page);
  const f = await state(page), m = refCase('crossed-REML').metafor;
  near(f.beta[0], m.beta[0], 1e-6); near(f.sigma2[0], m.sigma2[0], 1e-6); near(f.sigma2[1], m.sigma2[1], 1e-6);
  await expect(page.locator('#result')).toContainText(/decimal comma/i);
});

test('input that cannot be read or a model that cannot be fitted is refused with the reason', async ({ page }) => {
  await open(page);
  const issues = page.locator('#input-issues');
  const tryData = async (data, terms, mods = '') => { await page.locator('#f-data').fill(data); await page.locator('#f-terms').fill(terms); await page.locator('#f-mods').fill(mods); await page.locator('#btn-run').click(); };
  await tryData('A,0.2,0.04\nB,0.3,0.05', 'study');
  await expect(issues).toContainText('a header row naming the columns is needed');
  await expect(page.locator('#tbl-main')).toHaveCount(0);
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await expect(page.locator('#analysis-status')).toBeHidden();
  await tryData('study,lab,x,yi,vi\nA,L1,1,0.2,0.04\nB,L1,2,0.3,oops\nC,L2,3,0.1\nD,L2,4,0.1,0.02', 'study');
  await expect(issues).toContainText('line 3: "oops" is not a number (vi)');
  await expect(issues).toContainText('line 4: 4 fields, expected 5');
  await tryData('study,lab,x,yi,vi\nA,L1,1,0.2,0.04\nB,L1,two,0.3,0.05\nC,,3,0.1,0\nD,L2,4,0.1,0.02', 'lab, species', 'x');
  await expect(issues).toContainText('there is no column "species" (columns: study, lab, x)');
  await expect(issues).toContainText('line 4: column "lab" is empty');
  await expect(issues).toContainText('line 4: the sampling variance must be greater than 0');
  await expect(issues).toContainText('line 3: "two" is not a number (moderator x)');
  await tryData('study,yi,vi,se\nA,0.2,0.04,0.2\nB,0.3,0.05,0.2', 'study');
  await expect(issues).toContainText('both "vi" and "sei"');
  await tryData('study,lab,yi,vi\nA,L1,0.2,0.04\nB,L1,0.3,0.05\nC,L1,0.1,0.03', 'lab');
  await expect(page.locator('#result')).toContainText('"lab" has one level only');
  await tryData('study,lab,yi,vi\nA,L1,0.2,0.04\nB,L2,0.3,0.05\nC,L3,0.1,0.03', 'study, lab');
  await expect(page.locator('#result')).toContainText('group the rows in the same way');
  await tryData('study,lab,yi,vi\nA,L1,0.2,0.04\nB,L2,0.3,0.05\nC,L3,0.1,0.03', '');
  await expect(issues).toContainText('Random effects: name at least one column');
});

test('changing an input marks the result stale and disables the downloads until the next run', async ({ page }) => {
  await open(page);
  await expect(page.locator('#btn-csv')).toBeEnabled();
  await page.locator('#f-terms').fill('district');
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await expect(page.locator('#analysis-status')).toBeHidden();
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await run(page);
  await expect(page.locator('#analysis-stale')).toBeHidden();
  await expect(page.locator('#btn-csv')).toBeEnabled();
  const f = await state(page);
  near(f.sigma2[0], refCase('k11-district-REML').exact.sigma2[0], 1e-10);
});

test('downloads: CSV, R script and JSON carry the numbers on screen', async ({ page }) => {
  await open(page);
  const grab = async id => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator(id).click()]); return [d.suggestedFilename(), readFileSync(await d.path(), 'utf8')]; };
  const f = await state(page);
  const [csvName, csv] = await grab('#btn-csv');
  expect(csvName).toBe('crossed-ma-results.csv');
  const lines = csv.trim().split('\r\n');
  expect(lines[0]).toBe('section,name,estimate,se,statistic,p_value,lower,upper,levels,share_percent');
  const co = lines.find(l => l.startsWith('coefficient,intercept,')).split(',');
  expect(Number(co[2])).toBe(f.beta[0]);
  const vc = lines.find(l => l.startsWith('variance component,district/school,')).split(',');
  expect(Number(vc[2])).toBe(f.sigma2[1]);
  expect(Number(vc[6])).toBe(f.terms[1].lower);
  const [rName, r] = await grab('#btn-r');
  expect(rName).toBe('crossed-ma-metafor.R');
  expect(r).toContain('library(metafor)');
  expect(r).toContain('random = list(~ 1 | district/school)');
  expect(r).toContain('method = "REML", test = "z", level = 95');
  expect(r).toContain('district = c("11", "11", "11", "11", "12"');
  expect(r).toContain('confint(res)');
  const [jName, json] = await grab('#btn-json');
  expect(jName).toBe('crossed-ma-results.json');
  expect(JSON.parse(json).result.sigma2).toEqual(f.sigma2);
});

test('every control has an accessible name and the plot has a text alternative', async ({ page }) => {
  await open(page);
  const unnamed = await page.evaluate(() => [...document.querySelectorAll('input, select, textarea, button')].filter(el => {
    const lab = el.labels && el.labels.length ? el.labels[0].textContent.trim() : '';
    return !(lab || el.getAttribute('aria-label') || el.textContent.trim());
  }).map(el => el.id || el.outerHTML.slice(0, 60)));
  expect(unnamed).toEqual([]);
  await expect(page.locator('#plot svg title')).toHaveText(/Share of the total variance/);
  await expect(page.locator('#plot svg desc')).toContainText('sampling error');
});
