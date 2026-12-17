import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Covariance matrix from the structure of the estimates" panel (#alm-vcalc): what a user sees equals R
// (multilevel-ma/validate/vcalc-reference.json: metafor vcalc, Matrix nearPD, rma.mv at its exact maximum, clubSandwich CR2;
// the unit test multilevel-vcalc-r.test.mjs checks the engine against all of it), nothing above changes, stale results clear,
// and bad input is refused in words.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'multilevel-ma', 'validate', 'vcalc-reference.json'), 'utf8'));
const FIELDS = ['subgroup', 'type', 'obs', 'grp1', 'grp2', 'time1', 'time2', 'w1', 'w2'];
const byId = (id) => ref.cases.find((c) => c.id === id);
const text = (c, sep = ', ') => { const cols = ['study', 'yi', 'vi'].concat(FIELDS.filter((f) => c.data[f])); return [cols.join(sep)].concat(c.data.study.map((_, i) => cols.map((k) => c.data[k][i]).join(sep))).join('\n'); };
const val = async (page, sel) => Number(await page.locator(sel).getAttribute('data-value'));
const exact = (id, model, method) => ref.fits.find((f) => f.id === id && f.model === model && f.method === method).exact;
const near = (a, b, tol) => expect(Math.abs(a - b) / Math.max(Math.abs(b), 1e-300)).toBeLessThan(tol);
test.beforeEach(async ({ page }) => { await page.goto('/multilevel-ma/index.html'); });

test('keyboard user runs the example (three-arm trials with a shared control): matrix and fit equal R; the page above is untouched', async ({ page }) => {
  const c = byId('multi-arm: shared control only');
  await expect(page.locator('#vc-src')).toHaveValue(text(c));
  await expect(page.locator('#vc-status')).toHaveText('Not calculated.');
  for (const id of ['#vc-csv-v', '#vc-csv-r', '#vc-csv']) await expect(page.locator(id)).toBeDisabled();
  const before = await page.locator('#summary').innerHTML();
  await page.locator('#vc-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#vc-status')).toHaveText('Calculated: 9 estimates in 5 studies; every correlation matrix is valid; model fitted.');
  await expect(page.locator('#vc-clusters tr')).toHaveCount(5);
  // correlation of the two contrasts of T1 = covariance from R / sqrt(v1 v2)
  const v = c.V[0]; near(await val(page, '#vc-rmat td[data-key="r.1.2"]'), v[1] / Math.sqrt(v[0] * v[3]), 1e-14);
  const x = exact(c.id, 'CHE', 'REML');
  near(await val(page, '#vc-fit td[data-key="cr2.mu"]'), x.mu, 1e-10); near(await val(page, '#vc-fit td[data-key="cr2.se"]'), x.club.se, 1e-9); near(await val(page, '#vc-fit td[data-key="cr2.df"]'), x.club.df, 1e-9);
  near(await val(page, '#vc-fit td[data-key="cr2.lower"]'), x.club.lower, 1e-8); near(await val(page, '#vc-fit td[data-key="model.se"]'), x.se, 1e-9);
  near(await val(page, '#vc-comp td[data-key="omega2"]'), x.omega2, 1e-8); expect(await val(page, '#vc-comp td[data-key="tau2"]')).toBe(0);
  await expect(page.locator('#vc-notes')).toContainText('degrees of freedom are below 4');
  await expect(page.locator('#vc-rcode')).toContainText('V <- vcalc(vi, cluster = study, grp1 = grp1, grp2 = grp2, w1 = w1, w2 = w2, data = dat)');
  await expect(page.locator('#vc-rcode')).toContainText('fit <- rma.mv(yi, V, random = ~ 1 | study/esid, data = dat, method = "REML")');
  expect(await page.locator('#summary').innerHTML()).toBe(before);
  // another study is shown on request
  await page.selectOption('#vc-show', { label: 'T2 (3)' });
  await expect(page.locator('#vc-rmat tbody tr')).toHaveCount(3);
});

test('reference cases through the page: outcomes, repeated measures over time, everything at once, tab-separated input', async ({ page }) => {
  const cases = [['kalaian1996: type, rho 0.66', { b: '0.66' }, 'CHE', 'REML'], ['ishak2007: time, phi 0.97', { phi: '0.97' }, 'CE', 'ML'], ['everything: type, obs, groups, times, sizes', { w: '0.6', b: '0.3', phi: '0.7' }, 'CHE', 'ML'],
    ['two arms over time with subgroup (early / late)', { phi: '0.8' }, 'CHE', 'REML']];
  for (const [id, o, model, method] of cases) {
    const c = byId(id);
    await page.fill('#vc-src', text(c, id.startsWith('ishak') ? '\t' : ', '));
    await page.fill('#vc-rho-w', o.w || ''); await page.fill('#vc-rho-b', o.b || ''); await page.fill('#vc-phi', o.phi || '');
    await page.selectOption('#vc-model', model); await page.selectOption('#vc-method', method);
    await page.click('#vc-run');
    await expect(page.locator('#vc-status')).toContainText('model fitted.');
    const got = await page.evaluate(() => { const l = AlmVcalc.panel.last(); return { V: l.res.V, clusters: l.res.clusters.map((x) => ({ label: x.label, idx: x.idx })) }; });
    expect(got.clusters.map((x) => x.label)).toEqual(c.clusters);
    got.clusters.forEach((cl, bi) => { const n = cl.idx.length; for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) expect(got.V[cl.idx[a]][cl.idx[b]], `${id} ${cl.label}`).toBe(c.V[bi][b * n + a]); });
    const x = exact(id, model, method);
    near(await val(page, '#vc-fit td[data-key="cr2.mu"]'), x.mu, 1e-9); near(await val(page, '#vc-fit td[data-key="cr2.se"]'), x.club.se, 1e-8); near(await val(page, '#vc-fit td[data-key="cr2.df"]'), x.club.df, 1e-8);
    near(await val(page, '#vc-comp td[data-key="logLik"]'), x.ll, 1e-9);
  }
  await expect(page.locator('#vc-status')).toContainText('study-subgroup blocks');
  await expect(page.locator('#vc-notes')).toContainText('still by study');
});

test('a correlation table that is not valid is flagged, the model is held back, and the repair option gives R\'s nearPD result', async ({ page }) => {
  const c = byId('three outcomes: inconsistent correlation table'), fixed = byId('three outcomes: inconsistent table, nearpd');
  await page.fill('#vc-src', text(c));
  await page.locator('#vc-tables summary').click();
  await page.fill('#vc-tab-b', 'a, b, c\na, 1, 0.9, 0.9\nb, 0.9, 1, -0.9\nc, 0.9, -0.9, 1');
  await page.click('#vc-run');
  await expect(page.locator('#vc-status')).toHaveText('Calculated: 15 estimates in 5 studies; 5 correlation matrices are not valid; model not fitted.');
  await expect(page.locator('#vc-notes')).toContainText('not a valid correlation matrix (a negative eigenvalue)');
  await expect(page.locator('#vc-clusters tr').first().locator('td[data-key="status"]')).toHaveText('indefinite');
  await expect(page.locator('#vc-clusters tr').first().locator('td[data-key="pdR"]')).toHaveText('warns');
  await expect(page.locator('#vc-fit tr')).toHaveCount(0);
  await page.check('#vc-nearpd');
  await expect(page.locator('#vc-status')).toHaveText('Not calculated for the current input.');
  await page.click('#vc-run');
  await expect(page.locator('#vc-status')).toHaveText('Calculated: 15 estimates in 5 studies; 5 correlation matrices are not valid as entered (repaired); model fitted.');
  await expect(page.locator('#vc-notes')).toContainText('replaced by the nearest valid correlation matrix');
  const v = fixed.V[0]; near(await val(page, '#vc-rmat td[data-key="r.1.2"]'), v[1] / Math.sqrt(v[0] * v[4]), 1e-12);
  near(await val(page, '#vc-fit td[data-key="cr2.mu"]'), exact(fixed.id, 'CHE', 'REML').mu, 1e-8);
  await expect(page.locator('#vc-rcode')).toContainText('nearpd = TRUE)');
});

test('a singular block (all pairwise contrasts of one trial) is called singular in any row order, where R warns only in some', async ({ page }) => {
  for (const id of ['multi-arm: shared control, all pairwise in T4 (singular)', 'multi-arm: all pairwise in T4, rows of T4 reordered']) {
    const c = byId(id);
    await page.fill('#vc-src', text(c)); await page.click('#vc-run');
    await expect(page.locator('#vc-status')).toHaveText('Calculated: 10 estimates in 5 studies; 1 correlation matrix is not valid; model not fitted.');
    await expect(page.locator('#vc-clusters tr[data-cluster="T4"] td[data-key="status"]')).toHaveText('singular');
    await expect(page.locator('#vc-clusters tr[data-cluster="T4"] td[data-key="pdR"]')).toHaveText('rounding decides');
  }
  expect(byId('multi-arm: all pairwise in T4, rows of T4 reordered').warnings.length).toBe(0);
});

test('the clubSandwich rule, stale results, downloads', async ({ page }) => {
  const c = ref.impute.find((x) => x.id === 'ishak: r 0.3 + ar1 0.8');
  await expect(page.locator('#vc-r-wrap')).toBeHidden(); await expect(page.locator('#vc-phi-wrap')).toBeVisible();
  await page.selectOption('#vc-fn', 'impute');
  await expect(page.locator('#vc-r-wrap')).toBeVisible(); await expect(page.locator('#vc-phi-wrap')).toBeHidden(); await expect(page.locator('#vc-tables')).toBeHidden();
  await page.fill('#vc-src', ['study, yi, vi, time1'].concat(c.data.study.map((s, i) => [s, c.data.yi[i], c.data.vi[i], c.data.time1[i]].join(', '))).join('\n'));
  await page.fill('#vc-r', '0.3'); await page.fill('#vc-ar1', '0.8'); await page.click('#vc-run');
  await expect(page.locator('#vc-status')).toContainText('every correlation matrix is valid; model fitted.');
  const got = await page.evaluate(() => { const l = AlmVcalc.panel.last(); return { V: l.res.V, clusters: l.res.clusters.map((x) => ({ label: x.label, idx: x.idx })) }; });
  got.clusters.forEach((cl) => { const bi = c.clusters.indexOf(cl.label), n = cl.idx.length; for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) near(got.V[cl.idx[a]][cl.idx[b]], c.V[bi][b * n + a], 1e-15); });
  await expect(page.locator('#vc-rcode')).toContainText('impute_covariance_matrix(dat$vi, cluster = dat$study, r = 0.3, ti = dat$time1, ar1 = 0.8, return_list = FALSE)');
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('#vc-csv-v')]); expect(d1.suggestedFilename()).toBe('covariance-matrix.csv');
  const lines = readFileSync(await d1.path(), 'utf8').trim().split('\n'); expect(lines.length).toBe(c.data.study.length + 1); expect(Number(lines[1].split(',').pop() === '0')).toBe(1);
  const [d2] = await Promise.all([page.waitForEvent('download'), page.click('#vc-csv')]); expect(readFileSync(await d2.path(), 'utf8')).toMatch(/^function,impute_covariance_matrix$/m);
  const [d3] = await Promise.all([page.waitForEvent('download'), page.click('#vc-csv-r')]); expect(d3.suggestedFilename()).toBe('correlation-matrix.csv');
  await page.fill('#vc-ar1', '0.5');
  await expect(page.locator('#vc-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#vc-out')).toBeHidden(); await expect(page.locator('#vc-csv')).toBeDisabled();
});

test('bad input is refused in words; no yi column builds the matrix only', async ({ page }) => {
  const say = async (src, msg, fill) => { await page.fill('#vc-src', src); if (fill) await fill(); await page.click('#vc-run'); await expect(page.locator('#vc-status')).toHaveText(msg); await expect(page.locator('#vc-out')).toBeHidden(); };
  await say('study, yi, vi\nA, 0.1, 0.02', 'Not calculated: At least two estimates are needed.');
  await say('study; yi; vi\nA; 0,5; 0,04\nA; 0,2; 0,03', 'Not calculated: Line 2: write "0,5" with a decimal point, not a comma.');
  await say('study, yi, vi\nA, 0,5, 0,04\nA, 0.2, 0.03', 'Not calculated: Line 2 has 5 fields, the header line has 3. Numbers must be written with a decimal point, not a comma.');
  await say('study, yi, vi, dose\nA, 0.5, 0.04, 1\nA, 0.2, 0.03, 2', 'Not calculated: Column "dose" in the header line is not known. Use study, yi, vi (or sei), subgroup, type, obs, grp1, grp2, time1, time2, w1, w2.');
  await say('study, yi, vi, type\nA, 0.5, 0.04, x\nA, 0.2, 0.03, y', 'Not calculated: A correlation between different types of outcome is needed when a type column is given.');
  await say('study, yi, vi, time1\nA, 0.5, 0.04, 1\nA, 0.2, 0.03, 2', 'Not calculated: Write the autocorrelation with a decimal point, not a comma.', () => page.fill('#vc-phi', '0,9'));
  await say('study, yi, vi, grp1, grp2\nA, 0.5, 0.04, B, A\nA, 0.2, 0.03, C, C', 'Not calculated: Row 2: the two groups and time points of the contrast are the same, so the estimate compares a group with itself. R gives no message here (and a matrix of NaN when the two sizes are equal).', () => page.fill('#vc-phi', ''));
  await say('study, yi, vi\nA, 0.5, -0.04\nA, 0.2, 0.03', 'Not calculated: Line 2: the variance must be positive.');
  await page.fill('#vc-src', 'study, sei, obs\nA, 0.2, 1\nA, 0.3, 2\nB, 0.1, 1'); await page.fill('#vc-rho-w', '0.5'); await page.click('#vc-run');
  await expect(page.locator('#vc-status')).toHaveText('Calculated: 3 estimates in 2 studies; every correlation matrix is valid.');
  await expect(page.locator('#vc-notes')).toContainText('No yi column: only the covariance matrix was built.');
  expect(await page.evaluate(() => AlmVcalc.panel.last().res.V[0][1])).toBeCloseTo(0.5 * 0.2 * 0.3, 15);
});

test('narrow screen: the panel does not widen the page; its fields are not saved with the page state', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await page.goto('/multilevel-ma/index.html');
  const w0 = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.click('#vc-run'); await expect(page.locator('#vc-status')).toContainText('model fitted.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(w0);
  await page.fill('#vc-phi', '0.4'); await page.locator('#src').focus(); await page.waitForTimeout(700);
  const saved = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).map((k) => localStorage.getItem(k))));
  expect(saved).not.toContain('grp1, grp2, w1, w2');
  await page.reload(); await expect(page.locator('#vc-phi')).toHaveValue('');
});
