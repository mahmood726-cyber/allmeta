// crossed-ma in the browser: random effects with a known correlation matrix (rma.mv R =) and the spatial
// structures SPEXP / SPGAU / SPLIN / SPRAT / SPSPH. The numbers on screen equal the saved metafor results.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const known = JSON.parse(readFileSync(new URL('../../../crossed-ma/validate/crossed-ma-known-reference.json', import.meta.url), 'utf8'));
const spatial = JSON.parse(readFileSync(new URL('../../../crossed-ma/validate/spatial-reference.json', import.meta.url), 'utf8'));
const near = (a, b, tol) => expect(Math.abs(a - b)).toBeLessThan(tol * Math.max(1, Math.abs(b)));

test('duplicate coordinate headers fail closed and leave downloads disabled', async ({ page }) => {
  await open(page);
  await page.locator('#almst-struct').selectOption('SPEXP');
  await page.locator('#almst-outer').fill('region');
  await page.locator('#almst-coords').fill('y');
  await page.locator('#almst-data').fill('region,y,y,yi,vi\na,0,0,0,.05\na,1,2,.2,.05\na,2,1,1,.05\nb,0,0,2,.05\nb,1,2,1.5,.05\nb,2,1,1,.05');
  await page.locator('#almst-run').click();
  await expect(page.locator('#almst-issues')).toContainText('duplicate header');
  await expect(page.locator('#almst-status')).not.toHaveText('Fitted for the current input.');
  await expect(page.locator('#almst-csv')).toBeDisabled();
  await expect(page.locator('#almst-r')).toBeDisabled();
});

test('unused matrix level cannot hide asymmetry or enable downloads', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill('group,yi,vi\na,0,.1\nb,.2,.1\nc,1,.1');
  await page.locator('#f-terms').fill('group');
  await page.locator('#f-profile').selectOption('no');
  await page.locator('#f-known').fill('group\n,a,b,c,unused\na,1,.8,.1,0\nb,.1,1,.2,0\nc,.1,.2,1,0\nunused,0,0,0,1e10');
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText('not symmetric');
  for (const id of ['#btn-csv', '#btn-r', '#btn-json']) await expect(page.locator(id)).toBeDisabled();
});

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/crossed-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  return errors;
}

test('known correlation matrix: the example equals metafor R = list(species = Rmat); the R script carries the matrix', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#f-example').selectOption('known');
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60000 });
  const f = await page.evaluate(() => window.__almCrossedMa.fit), c = known.cases.find(q => q.id === 'sim-species-R-REML');
  near(f.beta[0], c.exact.beta[0], 1e-9);
  f.sigma2.forEach((s, j) => near(s, c.exact.sigma2[j], 1e-9));
  near(f.logLik, c.exact.logLik, 1e-10);
  near(f.beta[0], c.metafor.beta[0], 1e-6);
  await expect(page.locator('#tbl-comp tbody tr').nth(0)).toContainText('species (known correlations)');
  await expect(page.locator('#tbl-comp tbody tr').nth(1)).not.toContainText('known correlations');
  const r = await page.evaluate(() => window.__almCrossedMaExports.rScript());
  expect(r).toContain('R = list(species = R_species)');
  expect(r).toContain('dimnames = list(c("sp1", "sp2"');
  expect(errors).toEqual([]);
});

test('known correlation matrix: a matrix that does not fit the data is refused with the reason', async ({ page }) => {
  await open(page);
  await page.locator('#f-example').selectOption('known');
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60000 });
  const text = await page.locator('#f-known').inputValue();
  const set = async (v) => { await page.locator('#f-known').fill(v); await page.locator('#btn-run').click(); };
  await set(text.replace('\nsp2,', '\nspX,'));
  await expect(page.locator('#input-issues')).toContainText('row 2 is named spX but the header names column 2 sp2');
  await set(text.split('\n').slice(0, 20).join('\n'));
  await expect(page.locator('#input-issues')).toContainText('levels in the header but');
  await set(text.replace(/^species/, 'nosuch'));
  await expect(page.locator('#input-issues')).toContainText('"nosuch" is not one of the Random effects terms');
  await set(text.replace('\nsp1,1,0.6', '\nsp1,1,abc'));
  await expect(page.locator('#input-issues')).toContainText('a value is not a number');
  await set(text.replace('sp1,1,0.6', 'sp1,1,0.9'));          // not symmetric
  await expect(page.locator('#result')).toContainText('not symmetric');
  await set('');
  await expect(page.locator('#result')).toContainText('same way');                 // the same column twice without a matrix
});

test('spatial structures: the example equals metafor SPEXP; every structure can be fitted and compared; the corner of SPLIN is named', async ({ page }) => {
  test.setTimeout(120000);   // six fits with profile intervals take about 30 s alone, longer on a loaded runner
  const errors = await open(page);
  await page.locator('#almst-example').selectOption('spatial');
  await expect(page.locator('#almst-status')).toHaveText('Fitted for the current input.', { timeout: 60000 });
  const f = await page.evaluate(() => window.__almStruct.fit), c = spatial.cases.find(q => q.id === 'plane3-SPEXP-REML-euclidean-z');
  near(f.tau2[0], c.exact.tau2, 1e-6); near(f.rho[0], c.exact.rho, 1e-6); near(f.logLik, c.exact.logLik, 1e-10); near(f.beta[0], c.metafor.beta, 1e-4);
  await expect(page.locator('#almst-params tbody tr').nth(1)).toContainText('range ρ');
  await expect(page.locator('#almst-coef')).toContainText('Common mean');
  await expect(page.locator('#almst-spatial')).toBeVisible();
  await expect(page.locator('#almst-inner')).toBeHidden();
  // SPLIN on the data of the saved ML case: the maximum sits on a corner
  const d = spatial.sets.plane3, header = 'region,lon,lat,yi,vi';
  await page.locator('#almst-data').fill([header].concat(d.yi.map((y, i) => [d.region[i], d.x[i], d.y[i], y, d.vi[i]].join(','))).join('\n'));
  await page.locator('#almst-struct').selectOption('SPLIN'); await page.locator('#almst-method').selectOption('ML'); await page.locator('#almst-compare').check();
  await page.locator('#almst-run').click();
  await expect(page.locator('#almst-status')).toHaveText('Fitted for the current input.', { timeout: 60000 });
  const g = await page.evaluate(() => window.__almStruct.fit), m = spatial.cases.find(q => q.id === 'plane3-SPLIN-ML-euclidean-z');
  expect(g.atKink).toBe(true); expect(g.logLik).toBeGreaterThan(m.metafor.logLik + 0.01);
  near(g.logLik, m.exact.logLik, 1e-6);
  await expect(page.locator('#almst-params')).toContainText('the likelihood has a corner here');
  await expect(page.locator('#almst-compare-table tbody tr')).toHaveCount(6);
  await expect(page.locator('#almst-rcode')).toContainText('struct = "SPLIN", dist = "euclidean"');
  expect(errors).toEqual([]);
});

test('spatial structures: bad location columns are refused with the column named', async ({ page }) => {
  await open(page);
  await page.locator('#almst-example').selectOption('spatial');
  await expect(page.locator('#almst-status')).toHaveText('Fitted for the current input.', { timeout: 60000 });
  await page.locator('#almst-coords').fill('lon, nosuch'); await page.locator('#almst-run').click();
  await expect(page.locator('#almst-issues')).toContainText('there is no column "nosuch"');
  await page.locator('#almst-coords').fill(''); await page.locator('#almst-run').click();
  await expect(page.locator('#almst-issues')).toContainText('Location columns: name the numeric column');
  await page.locator('#almst-coords').fill('region'); await page.locator('#almst-run').click();
  await expect(page.locator('#almst-issues')).toContainText('cannot also be a location column');
  const data = await page.locator('#almst-data').inputValue();
  await page.locator('#almst-coords').fill('lon, lat'); await page.locator('#almst-data').fill(data.replace(/\n(r1),[^,]*,/, '\n$1,abc,')); await page.locator('#almst-run').click();
  await expect(page.locator('#almst-issues')).toContainText('"abc" is not a number (location column lon)');
});

test('phone width: the known-matrix box and the spatial fields do not widen the page', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } }), page = await ctx.newPage();
  await page.goto('/crossed-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  const base = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.locator('#f-example').selectOption('known'); await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60000 });
  await page.locator('#almst-example').selectOption('spatial'); await expect(page.locator('#almst-status')).toHaveText('Fitted for the current input.', { timeout: 60000 });
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(w).toBeLessThanOrEqual(Math.max(base, 390));
  await ctx.close();
});

test('known correlation matrix: a grouping name with a hyphen or space gets a valid R object name in the R script', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#f-example').selectOption('known');
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60000 });
  for (const id of ['#f-data', '#f-terms', '#f-known']) {
    const v = await page.locator(id).inputValue();
    await page.locator(id).fill(v.replace(/\bspecies\b/g, 'species-group'));
  }
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60000 });
  const r = await page.evaluate(() => window.__almCrossedMaExports.rScript());
  expect(r).toContain('R_species.group <- matrix(');
  expect(r).toContain('`species-group` = R_species.group');
  expect(r).not.toMatch(/R_species-group/);
  expect(errors).toEqual([]);
});
