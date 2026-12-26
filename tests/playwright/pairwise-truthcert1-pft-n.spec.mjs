import { test, expect } from '@playwright/test';

// Requirements (TruthCert Pairwise Pro, Freeman-Tukey proportions and excluded rows; review of #926):
// 1. A study is back-transformed at its own n, a pooled value at the harmonic mean n of the studies pooled: the
//    leave-one-out rows at the n of the studies left in. Three studies of 10% (1/10, 100/1000, 30/300) showed
//    12.1%, 8.7% and 8.8% (all at the pooled n of 28.8).
//    R 4.6.0 / metafor 5.2.1: r <- rma(measure="PFT", xi=c(1,100,30), ni=c(10,1000,300)); l <- leave1out(r);
//    transf.ipft.hm(c(r$b, r$ci.lb, r$ci.ub), targs=list(ni=ni)) = 0.087618 (0.071502, 0.104974);
//    transf.ipft.hm(<l row i>, targs=list(ni=ni[-i])): 0.099749 (0.083967, 0.116713), 0.083162 (0.051077, 0.120682),
//    0.081894 (0.063542, 0.101919); transf.ipft(r$yi, ni) = 0.1, 0.1, 0.1. (DL and REML agree: tau2 = 0.)
// 2. A saved result reopens with the n it was run with: (1,12), (3,30), (0,9), (2,15) pooled 7.9% (R: 0.0791769319)
//    showed NaN in a fresh session and 10.5% after another analysis (the n was a global of the last run).
// 2b. A subgroup is back-transformed at the harmonic mean n of its studies. R: rma(measure="PFT", xi=c(1,100),
//    ni=c(10,1000)) -> transf.ipft.hm(.., targs=list(ni=c(10,1000))) = 0.081894 (0.063542, 0.101919); xi=c(30,3),
//    ni=c(300,30) -> 0.095210 (0.064459, 0.130689) (REML and DL agree). At the n of all four: 8.8% and 8.9%.
// 3. Rows that the effect-size conversion leaves out are listed: OR with no continuity correction, a row with a
//    zero cell was dropped and not reported.
const PATH = '/Truthcert1/TruthCert-PairwisePro-v1.0-production.html';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => d.dismiss());
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  await page.goto(PATH, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof loadDemoDataset === 'function' && typeof runAnalysis === 'function');
  return errors;
}
// load rows of one data type and run as the Run button does
const runRows = (page, dataType, measure, studies, cc = 'constant') => page.evaluate(async ([dataType, measure, studies, cc]) => {
  DEMO_DATASETS.__T = { name: 't', dataType, category: dataType, measure, studies };
  loadDemoDataset('__T'); AppState.settings.effectMeasure = measure; AppState.settings.continuityCorrection = cc;
  await new Promise(r => setTimeout(r, 400));
  const prev = AppState.results; runAnalysis();
  for (let i = 0; i < 300 && (!AppState.results || AppState.results === prev); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 300));
}, [dataType, measure, studies, cc]);
const prop = (xs) => xs.map(([events, n], i) => ({ name: `S${i + 1} ${2000 + i}`, events, n }));
const rows = (id) => (document.getElementById(id) || document.body).innerText;

test('Freeman-Tukey: studies at their own n, leave-one-out at the n of the studies left in', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await open(page);
  await runRows(page, 'proportion', 'PFT', prop([[1, 10], [100, 1000], [30, 300]]));
  const got = await page.evaluate(async () => {
    document.querySelector('[data-tab="analysis"]').click(); await new Promise(r => setTimeout(r, 300));
    const a = document.getElementById('panel-analysis').innerText;
    if (typeof runFullAnalysis === 'function') runFullAnalysis();
    for (let i = 0; i < 300 && !(AppState.results.loo && AppState.results.loo.loo_results); i++) await new Promise(r => setTimeout(r, 100));
    document.querySelector('[data-tab="bias"]').click(); await new Promise(r => setTimeout(r, 500));
    return { a, b: document.getElementById('panel-bias').innerText };
  });
  for (const s of ['S1 2000', 'S2 2001', 'S3 2002']) expect(got.a).toMatch(new RegExp(`${s}\\s+10\\.0%`));
  expect(got.a).toMatch(/8\.8%/);
  expect(got.a).not.toMatch(/12\.1%|8\.7%/);
  expect(got.b).toMatch(/S1 2000\s+10\.0%\s+8\.4%\s*.\s*11\.7%/);
  expect(got.b).toMatch(/S2 2001\s+8\.3%\s+5\.1%\s*.\s*12\.1%/);
  expect(got.b).toMatch(/S3 2002\s+8\.2%\s+6\.4%\s*.\s*10\.2%/);
  expect(got.b).toMatch(/each study removed:\s*8\.2%\s*.\s*10\.0%/);
  expect(errors).toEqual([]);
});

test('Freeman-Tukey: a saved result reopens with its own n, in this session and a fresh one', async ({ page, browser }) => {
  test.setTimeout(120000);
  await open(page);
  const pooled = () => page.evaluate(() => pooledScale('PFT', AppState.results.pooled.theta));
  await runRows(page, 'proportion', 'PFT', prop([[1, 12], [3, 30], [0, 9], [2, 15]]));
  expect(await pooled()).toBe('7.9%');
  const saved = await page.evaluate(() => JSON.stringify(saveProject()));
  await runRows(page, 'proportion', 'PFT', prop([[100, 1000], [120, 1000], [90, 1000]]));
  await page.evaluate(s => loadProject(s), saved);
  await page.waitForTimeout(300);
  expect(await pooled()).toBe('7.9%');
  expect(await page.evaluate(() => document.getElementById('panel-analysis').innerText)).toContain('7.9%');
  // a project saved before the n was stored with the result
  const old = JSON.parse(saved); delete old.results.pftN;
  const fresh = await browser.newPage();
  fresh.on('dialog', d => d.dismiss());
  await fresh.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  await fresh.goto(PATH, { waitUntil: 'load' });
  await fresh.waitForFunction(() => typeof loadProject === 'function');
  for (const s of [saved, JSON.stringify(old)]) {
    await fresh.evaluate(s => loadProject(s), s);
    await fresh.waitForTimeout(300);
    expect(await fresh.evaluate(() => pooledScale('PFT', AppState.results.pooled.theta))).toBe('7.9%');
  }
  await fresh.close();
});

test('rows the effect-size conversion leaves out are listed', async ({ page }) => {
  test.setTimeout(90000);
  const errors = await open(page);
  const bin = [[0, 100, 5, 100], [10, 100, 20, 100], [20, 100, 30, 100]].map(([a, n1, c, n2], i) => ({ name: `T${i + 1}`, events_t: a, n_t: n1, events_c: c, n_c: n2 }));
  await runRows(page, 'binary', 'OR', bin, 'none');
  const got = await page.evaluate(() => ({ k: AppState.results.k, dropped: AppState.results.droppedRows, text: document.getElementById('panel-analysis').innerText }));
  expect(got.k).toBe(2);
  expect(got.dropped).toEqual(['T1']);
  expect(got.text).toMatch(/1 of 3 rows left out:\s*T1/);
  expect(errors).toEqual([]);
});

test('Freeman-Tukey: a subgroup at the n of its own studies', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await open(page);
  const st = [[1, 10, 'G1'], [100, 1000, 'G1'], [30, 300, 'G2'], [3, 30, 'G2']].map(([events, n, subgroup], i) => ({ name: `S${i + 1} ${2000 + i}`, events, n, subgroup }));
  await runRows(page, 'proportion', 'PFT', st);
  const got = await page.evaluate(async () => {
    const s = AppState.results.subgroups;
    if (typeof runFullAnalysis === 'function') runFullAnalysis();
    await new Promise(r => setTimeout(r, 1500));
    const b = document.querySelector('[data-tab="heterogeneity"]'); if (b) { b.click(); await new Promise(r => setTimeout(r, 600)); }
    const r = AppState.results;
    return { k: r.subgroups && r.subgroups.subgroups.map(g => [g.name, g.included]),
      vals: r.subgroups && r.subgroups.subgroups.map(g => [g.theta, g.ci_lower, g.ci_upper].map(x => formatEffect(x, 'PFT', pwSetN(r, g.included)))),
      text: [...document.querySelectorAll('[id^="panel-"]')].map(p => p.innerText).join('\n') };
  });
  expect(got.k).toEqual([['G1', [0, 1]], ['G2', [2, 3]]]);
  expect(got.vals).toEqual([['8.2%', '6.4%', '10.2%'], ['9.5%', '6.4%', '13.1%']]);
  expect(got.text).toMatch(/G1\s+2\s+8\.2%\s+6\.4%\s*.\s*10\.2%/);
  expect(got.text).toMatch(/G2\s+2\s+9\.5%\s+6\.4%\s*.\s*13\.1%/);
  expect(errors).toEqual([]);
});
