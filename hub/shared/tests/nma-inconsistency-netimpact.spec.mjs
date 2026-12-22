// nma-inconsistency: "Impact of single studies and pairwise meta-analyses" panel (netmeta netimpact / netpairwise).
// Browser check of the panel against the archived R reference (validate/netimpact-reference.json), its downloads,
// its behaviour on edits and its width on a phone. The numbers themselves are checked on all networks in
// hub/shared/tests/unit/nma-inconsistency-netimpact.test.mjs.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const root = new URL('../../../', import.meta.url), app = '/nma-inconsistency/index.html';
const ref = JSON.parse(readFileSync(new URL('nma-inconsistency/validate/netimpact-reference.json', root), 'utf8'));
const csvOf = (inp) => inp.studlab.map((s, i) => [inp.treat1[i], inp.treat2[i], inp.TE[i], inp.seTE[i], s].map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\n');
const key = (a, b) => (a < b ? a + '\u0000' + b : b + '\u0000' + a);

test('panel sits below <main> (whose pinned text is untouched) and starts empty', async ({ page }) => {
  await page.goto(app);
  const info = await page.evaluate(() => {
    const s = document.getElementById('alm-netimpact'), w = s.parentElement;
    return { prev: w.previousElementSibling.localName, inMain: !!s.closest('main'), pos: getComputedStyle(s).position, noauto: s.hasAttribute('data-alm-noautosave'), label: s.getAttribute('aria-labelledby') };
  });
  expect(info).toEqual({ prev: 'main', inMain: false, pos: 'static', noauto: true, label: 'alm-netimpact-h' });
  // the validation adapter's page text (pinned in its contract) is exactly the archived one with the panel mounted
  expect(await page.evaluate(() => JSON.stringify(AlmIncoValidationAdapter.pageText()) === JSON.stringify(AlmIncoValidationAdapter.contract.pageText))).toBe(true);
  await expect(page.locator('#ni-status')).toHaveText('Not calculated.');
  await expect(page.locator('#ni-out')).toBeHidden();
  await expect(page.locator('#ni-csv')).toBeDisabled();
});

for (const [id, model] of [['Senn2013', 'DL'], ['Senn2013', 'FE'], ['sim-6t-multi', 'DL']]) {
  test(`${id}, ${model}: impact and pairwise results equal netmeta's`, async ({ page }) => {
    const c = ref.cases.find((x) => x.id === id);
    await page.goto(app);
    await page.fill('#src', csvOf(c.input));
    await page.selectOption('#f-model', model);
    await page.click('#ni-run');
    await expect(page.locator('#ni-out')).toBeVisible();
    const s = await page.evaluate(() => { const l = AlmNetImpact.last(); return { impact: l.impact, pairwise: l.pairwise, tau2: l.tau2 }; });
    const R = c.impact, M = model === 'FE' ? R.common_lplus : R.random_lplus;   // netimpact's formula on netmeta's Lplus matrices (see the unit test)
    const col = new Map(R.comparisons.map((x, j) => { const [a, b] = x.split(c.sep_trts); return [key(a, b), j]; }));
    expect(s.impact.studies.length).toBe(c.k);
    let worst = 0;
    s.impact.studies.forEach((st, i) => s.impact.comparisons.forEach(([a, b], j) => { worst = Math.max(worst, Math.abs(s.impact.matrix[i][j] - M[R.studies.indexOf(st)][col.get(key(a, b))])); }));
    expect(worst).toBeLessThanOrEqual(1e-8);
    const P = c.pairwise.DL;
    expect(s.pairwise.comparisons.length).toBe(P.k.filter((k) => k > 0).length);
    P.comparisons.forEach((x, j) => {
      if (!(P.k[j] > 0)) return;
      const [a, b] = x.split(c.sep_trts), g = s.pairwise.comparisons.find((q) => key(q.a, q.b) === key(a, b)), sign = g.a === a ? 1 : -1;
      expect(Math.abs(sign * g.random.est - P.TE_random[j])).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(g.random.se - P.se_random[j])).toBeLessThanOrEqual(1e-9);
    });
    await expect(page.locator('#ni-top-body tr')).toHaveCount(c.k);
    await expect(page.locator('#ni-mat-body tr')).toHaveCount(c.k);
    await expect(page.locator('#ni-pw-body tr')).toHaveCount(P.k.filter((k) => k > 0).length);
    await expect(page.locator('#ni-status')).toContainText(model === 'FE' ? 'common-effect model' : 'held fixed when a study is removed');
  });
}

test('REML model: pairwise uses REML and says so; Paule-Mandel falls back to DerSimonian-Laird and says so', async ({ page }) => {
  await page.goto(app);
  await page.selectOption('#f-model', 'REML');
  await page.click('#ni-run');
  expect(await page.evaluate(() => AlmNetImpact.last().pairwise.method)).toBe('REML');
  await expect(page.locator('#ni-pw-note')).toContainText('REML');
  await page.selectOption('#f-model', 'PM');
  await expect(page.locator('#ni-status')).toHaveText('Not calculated for the current input.');
  await page.click('#ni-run');
  expect(await page.evaluate(() => AlmNetImpact.last().pairwise.method)).toBe('DL');
  await expect(page.locator('#ni-pw-note')).toContainText('DerSimonian-Laird is used here');
});

test('downloads: CSV has every impact and pairwise row, R code calls netimpact and netpairwise', async ({ page }) => {
  await page.goto(app);
  await page.click('#ni-run');
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('#ni-csv')]);
  expect(d1.suggestedFilename()).toBe('netimpact-netpairwise.csv');
  const csv = readFileSync(await d1.path(), 'utf8').trim().split('\n');
  expect(csv[0]).toBe('table,study_removed,treatment_1,treatment_2,k,impact,common,se_common,random,se_random,tau2,Q,df,p_Q,I2');
  expect(csv.length).toBe(1 + 11 * 6 + 6);
  const [d2] = await Promise.all([page.waitForEvent('download'), page.click('#ni-r')]);
  const code = readFileSync(await d2.path(), 'utf8');
  expect(code).toContain('netimpact(net)'); expect(code).toContain('netpairwise(net, method.tau = "DL"');
});

test('editing the contrasts withdraws the panel results; a refused input is explained', async ({ page }) => {
  await page.goto(app);
  await page.click('#ni-run');
  await expect(page.locator('#ni-out')).toBeVisible();
  await page.fill('#src', 'A, B, 0.2, 0.1\nC, D, 0.3, 0.1');
  await expect(page.locator('#ni-out')).toBeHidden();
  await expect(page.locator('#ni-csv')).toBeDisabled();
  await page.click('#ni-run');
  await expect(page.locator('#ni-status')).toContainText('Not calculated:');
  await expect(page.locator('#ni-out')).toBeHidden();
});

test('the page results above are unchanged by the panel', async ({ page }) => {
  await page.goto(app);
  const before = await page.evaluate(() => JSON.stringify(_almLastInco()) + document.getElementById('ns-body').innerHTML + document.getElementById('dbt').innerHTML);
  await page.click('#ni-run');
  const after = await page.evaluate(() => JSON.stringify(_almLastInco()) + document.getElementById('ns-body').innerHTML + document.getElementById('dbt').innerHTML);
  expect(after).toBe(before);
});

test('phone width (390 px): the panel is no wider than the panel above it and does not widen the page (compared with the page loaded without the panel script)', async ({ browser }) => {
  const width = async (withPanel) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const page = await ctx.newPage();
    if (!withPanel) await page.route('**/net-impact.js', (r) => r.abort());
    await page.goto(app);
    const c = ref.cases.find((x) => x.id === 'Senn2013');
    await page.fill('#src', csvOf(c.input));
    if (withPanel) { await page.click('#ni-run'); await expect(page.locator('#ni-out')).toBeVisible(); }
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    const out = withPanel ? await page.evaluate(() => [...document.querySelectorAll('#alm-netimpact, #alm-netimpact > *')].filter((e) => e.getBoundingClientRect().right > document.getElementById('alm-plus').getBoundingClientRect().right + 1).map((e) => e.id || e.tagName)) : [];
    await ctx.close();
    return { w, out };
  };
  const base = await width(false), mine = await width(true);
  expect(mine.out).toEqual([]);
  expect(mine.w).toBeLessThanOrEqual(base.w);
});
