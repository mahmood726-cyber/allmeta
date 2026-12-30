// heterogeneity end-to-end workflow suite: every control a user can touch, driven only by real user events
// (typing, clicks, keyboard, selects, file choosers) in the served page, with every download read back and
// compared with the displayed results or a separately rasterized copy of the live SVG (PNG/TIFF/PDF plot pixels,
// excluding the export-only TruthCert footer). SVG checks cover study labels/count and analysis metadata.
// No validation hook (__almHetCompute, __almResults, ...) produces a result here.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs.
//
// R reference values were produced on 2026-12-15 with the repo's bundled webR: R 4.5.1, metafor 4.8-0, meta 8.3-0.
// Each constant names the R call that made it. "ctl" is control = list(maxiter = 10000, threshold = 1e-12, tol = 1e-12).
import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertPlotContent } from './plot-export-reader.mjs';

// ---------------------------------------------------------------------------------------------- data
const EX = { // the page's built-in example
  y: [-0.20, -0.35, 0.05, -0.50, 0.12, -0.28, -0.10, -0.45], s: [0.10, 0.12, 0.18, 0.15, 0.11, 0.09, 0.14, 0.20],
  labels: ['Trial A', 'Trial B', 'Trial C', 'Trial D', 'Trial E', 'Trial F', 'Trial G', 'Trial H'],
};
const T10 = { y: [0.12, 0.45, -0.08, 0.33, 0.71, 0.05, 0.26, 0.52, -0.15, 0.38], s: [0.11, 0.16, 0.09, 0.21, 0.25, 0.08, 0.13, 0.19, 0.12, 0.15] };
const SMALL = { y: [0.0010, 0.0035, 0.0002, 0.0051], s: [0.0004, 0.0005, 0.0003, 0.0006] };
const rowsOf = (d, name = i => 'S' + (i + 1)) => d.y.map((y, i) => `${name(i)}, ${y}, ${d.s[i]}`).join('\n');

// BCG as the "Try with" menu loads it (13 trials, log RR and SE to 4 dp).
// r <- rma(yi, sei = sei, method = M, test = "z", ctl); ra <- rma(..., test = "adhoc"); p <- predict(rma(..., test = "t"))
// columns: tau2 = r$tau2, mu = r$beta, z = r$ci.lb/ci.ub, hk = ra$ci.lb/ci.ub, pi = p$pi.lb/pi.ub
const R_BCG = {
  pm:   { tau2: 0.3180919123, mu: -0.7149771531, z: [-1.069527337, -0.3604269687], hk: [-1.109116278, -0.3208380278], pi: [-2.005480791, 0.5755264845] },
  reml: { tau2: 0.3132645361, mu: -0.7145414049, z: [-1.066913796, -0.3621690139], hk: [-1.108461604, -0.3206212061], pi: [-1.995392865, 0.5663100554] },
  ml:   { tau2: 0.2800475669, mu: -0.7112100224, z: [-1.048128336, -0.3742917086], hk: [-1.103497266, -0.318922779],  pi: [-1.923533406, 0.5011133609] },
  eb:   { tau2: 0.3180919123, mu: -0.7149771531, z: [-1.069527337, -0.3604269687], hk: [-1.109116278, -0.3208380278], pi: [-2.005480791, 0.5755264845] },
  sj:   { tau2: 0.3455351572, mu: -0.7172559356, z: [-1.083891602, -0.3506202694], hk: [-1.124830003, -0.3096818681], pi: [-2.0612983, 0.6267864286] },
  he:   { tau2: 0.3285858921, mu: -0.7158869249, z: [-1.075116305, -0.3566575443], hk: [-1.115227724, -0.3165461261], pi: [-2.027124641, 0.5953507915] },
  hs:   { tau2: 0.2285426539, mu: -0.7045747532, z: [-1.015619774, -0.3935297319], hk: [-1.093781727, -0.315367779],  pi: [-1.802074026, 0.3929245198] },
  dl:   { tau2: 0.3085473212, mu: -0.7141045794, z: [-1.064332969, -0.3638761899], hk: [-1.107806633, -0.3204025255], pi: [-1.985452376, 0.557243217] },
};
// BCG: r$QE, r$QEp; 100*(QE-(k-1))/QE from rma(method = "FE"); confint(rma(method = "PM"), type = "QP", control = list(tol = 1e-12))
const R_BCG_COMMON = { Q: 151.8867501, pQ: 2.347679126e-26, I2Q: 92.09937668, tau2CI: [0.1197294128, 1.111530695], I2CI: [81.8955308442, 97.674134709] };

// Built-in example, method = "PM" (same calls as above).
const R_EX = {
  tau2: 0.02935937309, mu: -0.2067529461, z: [-0.3573447261, -0.0561611661], hk: [-0.3884363739, -0.0250695183],
  pi: [-0.6507915385, 0.2372856463], Q: 18.81643852, pQ: 0.008782232088, I2Q: 62.79848606, I2model: 65.12172973,
  tau2CI: [0.002792130657, 0.1872185802], I2CI: [15.079073908271, 92.2517857156],
  tau2REML: 0.02788931827,
  // l <- leave1out(rma(yi, sei = sei, method = "PM", test = "z", ctl)): l$estimate, l$tau2, l$ci.lb, l$ci.ub
  // (with metafor's default PM tolerance the 4th decimal of these differs: the tight control is needed to compare)
  looMu: [-0.2088916169, -0.1849805002, -0.23345938, -0.1690101003, -0.2610278693, -0.1943511016, -0.2222411112, -0.1840918138],
  looTau2: [0.03754233766, 0.03317054563, 0.02796925093, 0.02239138547, 0.0109344749, 0.03624235319, 0.03535240097, 0.02988778463],
  looLo: [-0.3858643876, -0.3534715367, -0.3893024549, -0.3159424903, -0.3862084004, -0.3698855761, -0.3931239924, -0.3424727744],
  looHi: [-0.03191884618, -0.01648946367, -0.07761630503, -0.02207771041, -0.1358473381, -0.01881662705, -0.05135823013, -0.02571085317],
  // Q-based I2 of each reduced set: fe <- rma(yi[-i], sei = sei[-i], method = "FE"); max(0, 100 * (fe$QE - 6) / fe$QE)
  looI2Q: [68.11270568, 64.79803233, 64.17547548, 58.56841945, 31.0834846, 66.31914187, 67.10224686, 65.09866014],
  // b <- baujat(rma(yi, sei = sei, method = "PM", ctl)): b$x, b$y
  baujatX: [0.001158612994, 0.4689216733, 1.067401951, 1.658211997, 2.575231602, 0.1432253255, 0.2327683298, 0.853080508],
  baujatY: [0.0005610107204, 0.06414414483, 0.1128113937, 0.2534722276, 0.7221393936, 0.01917537655, 0.03155723962, 0.07864180104],
  // confint(rma(yi, sei = sei, weights = 1/sei^2, method = "GENQ")) [BJ]; weights = 1/sei [J];
  // confint(rma(method = "REML" | "ML", ctl), type = "PL", control = list(tol = 1e-12))
  bj: [0.002724127794, 0.1730678351], j: [0.002243942313, 0.1766766051], plReml: [0.001367781618, 0.1498250891], plMl: [0, 0.1134586333],
};
// T10: leave1out(rma(yi, sei = sei, method = "DL", ctl))$tau2 and the same with method = "PM". Every leave-one-out fit has 9 studies.
const R_T10 = {
  dl: { tau2: 0.03866137626, mu: 0.2078685901, z: [0.05637293069, 0.3593642496] },
  looTau2DL: [0.04784392726, 0.03523644354, 0.03640547432, 0.0405677626, 0.03128101185, 0.05099267253, 0.04329388477, 0.03417934295, 0.03419627928, 0.0382012498],
  looTau2PM: [0.05519272345, 0.04927064695, 0.04086567583, 0.05542519616, 0.03624028496, 0.05161934274, 0.05652727719, 0.04578272861, 0.03559273875, 0.05299511322],
};
// SMALL (effects of order 0.001), method = "PM" with ctl; confint(type = "QP", control = list(tol = 1e-12)).
const R_SMALL = { tau2: 4.862464616e-06, mu: 0.002411656834, tau2CI: [1.403423403e-06, 7.061908974e-05], I2model: 96.37942692 };
// K2: yi = c(-0.20, 0.35), sei = c(0.10, 0.12), method = "PM".
const R_K2 = { tau2: 0.13905, mu: 0.071, z: [-0.4679330756, 0.6099330756], hk: [-3.422836648, 3.564836648], pi: [-5.815950713, 5.957950713], tau2Lo: 0.01790617565 };

// ---------------------------------------------------------------------------------------------- helpers
// Keep historical R constants; apply the current PI convention to R-derived quantities.
const modifiedHKPI = r => {
  const se = (r.z[1]-r.z[0])/(2*1.959963984540054);
  const t = (r.pi[1]-r.pi[0])/(2*Math.sqrt(r.tau2+se*se));
  const hkSE = (r.hk[1]-r.hk[0])/(2*t);
  const half = t*Math.sqrt(r.tau2+hkSE*hkSE);
  return [r.mu-half,r.mu+half];
};
const f = (x, d) => x.toFixed(d);
const ci = (a, d) => `[${f(a[0], d)}, ${f(a[1], d)}]`;
// Mixed tolerance: absolute tol below |reference|=1, relative tol above it.
const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

async function open(page, hash = '') {
  await page.goto('/heterogeneity/index.html' + hash);
  await expect(page.locator('#stats-wrap .stat').first()).toBeVisible();
  await expect(page.locator('#alm-export-mount button[data-action=json]')).toBeVisible();
  await expect(page.locator('#t2ci-run')).toBeVisible();
}
async function enter(page, text) {
  await page.locator('#f-data').fill(text);
}
async function cards(page) {
  return page.locator('#stats-wrap .stat').evaluateAll(els => Object.fromEntries(els.map(s => [s.querySelector('.k').textContent, s.querySelector('.v').textContent])));
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), buf: readFileSync(await d.path()) };
}
const banner = page => page.locator('#warn-banner');
const resultsBar = page => page.locator('#alm-export-mount');
const resultsJson = async page => JSON.parse((await download(page, resultsBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
function tmpFile(name, content) {
  const p = join(mkdtempSync(join(tmpdir(), 'het-e2e-')), name);
  writeFileSync(p, content);
  return p;
}

test.describe.configure({ timeout: 120_000 });

// ---------------------------------------------------------------------------------------------- numbers against R
test('built-in example: every card equals metafor (PM), and the results JSON holds the same numbers at full precision', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').click();
  const c = await cards(page);
  expect(c.k).toBe('8');
  expect(c['Q (df=7)']).toBe(`${f(R_EX.Q, 2)}  p=${f(R_EX.pQ, 3)}`);
  expect(c['I² (Q-based)']).toBe(f(R_EX.I2Q, 1) + '%');
  expect(c['I² (model-based)']).toBe(`${f(R_EX.I2model, 1)}% ${ci(R_EX.I2CI, 1)} (Q-profile)`);
  expect(c['τ² 95% CI (Q-profile)']).toBe(ci(R_EX.tau2CI, 4));
  expect(c['τ² (PM)']).toBe(f(R_EX.tau2, 4));
  expect(c['τ² (REML)']).toBe(f(R_EX.tau2REML, 4));
  expect(c['τ² (DL)']).toBe('k<10 (skipped)');
  expect(c['τ² used']).toBe(f(R_EX.tau2, 4) + ' (PM)');
  expect(c['RE pooled (z)']).toBe(`${f(R_EX.mu, 3)} ${ci(R_EX.z, 3)}`);
  expect(c['RE pooled (modified HK + t)']).toBe(`${f(R_EX.mu, 3)} ${ci(R_EX.hk, 3)}`);
  expect(c['95% PI (modified HK SE + t)']).toBe(ci(modifiedHKPI(R_EX), 3));

  const j = await resultsJson(page);
  expect(j.k).toBe(8);
  expect(j.studies.map(s => s.label)).toEqual(EX.labels);
  expect(j.tau2_estimator).toBe('pm');
  for (const [got, want] of [[j.tau2, R_EX.tau2], [j.mu, R_EX.mu], [j.ci_lb, R_EX.z[0]], [j.ci_ub, R_EX.z[1]], [j.ci_lb_hksj, R_EX.hk[0]],
    [j.ci_ub_hksj, R_EX.hk[1]], [j.pi_lb, R_EX.pi[0]], [j.pi_ub, R_EX.pi[1]], [j.Q, R_EX.Q], [j.Q_p, R_EX.pQ], [j.I2, R_EX.I2Q],
    [j.I2_model, R_EX.I2model], [j.tau2_ci_lb, R_EX.tau2CI[0]], [j.tau2_ci_ub, R_EX.tau2CI[1]], [j.I2_ci_lb, R_EX.I2CI[0]], [j.I2_ci_ub, R_EX.I2CI[1]]])
    expect(close(got, want), `${got} vs R ${want}`).toBe(true);
});

test('estimator menu: each of the eight options gives the metafor numbers on BCG, on screen and in the export', async ({ page }) => {
  await open(page);
  await page.getByLabel('Load a benchmark dataset').selectOption('bcg');
  await expect(page.locator('#f-data')).toHaveValue(/^Aronson 1948, -0\.8893, 0\.5706\n/);
  const NAME = { pm: 'PM', reml: 'REML', ml: 'ML', eb: 'EB', sj: 'SJ', he: 'HE', hs: 'HS', dl: 'DL' };
  for (const [key, r] of Object.entries(R_BCG)) {
    await page.locator('#f-tau2').selectOption(key);
    const c = await cards(page);
    expect(c.k, key).toBe('13');
    expect(c['τ² used'], key).toBe(`${f(r.tau2, 4)} (${NAME[key]})`);
    expect(c['RE pooled (z)'], key).toBe(`${f(r.mu, 3)} ${ci(r.z, 3)}`);
    expect(c['RE pooled (modified HK + t)'], key).toBe(`${f(r.mu, 3)} ${ci(r.hk, 3)}`);
    expect(c['95% PI (modified HK SE + t)'], key).toBe(ci(modifiedHKPI(r), 3));
    // estimator-independent cards do not move
    expect(c['Q (df=12)'], key).toBe(`${f(R_BCG_COMMON.Q, 2)}  p<0.001`);
    expect(c['I² (Q-based)'], key).toBe(f(R_BCG_COMMON.I2Q, 1) + '%');
    expect(c['τ² 95% CI (Q-profile)'], key).toBe(ci(R_BCG_COMMON.tau2CI, 4));
    expect(c['τ² (DL)'], key).toBe(f(R_BCG.dl.tau2, 4));
    await expect(page.locator('#svg-host svg desc')).toContainText('Estimator ' + key + '.');
  }
  // the export follows the selection (last one: DL)
  const j = await resultsJson(page);
  expect(j.tau2_estimator).toBe('dl');
  expect(close(j.tau2, R_BCG.dl.tau2)).toBe(true);
  expect(close(j.pi_lb, R_BCG.dl.pi[0]) && close(j.pi_ub, R_BCG.dl.pi[1])).toBe(true);
  expect(Math.abs(j.Q_p / R_BCG_COMMON.pQ - 1)).toBeLessThan(1e-6);
});

test('leave-one-out table and Baujat coordinates equal metafor leave1out() and baujat(); one row and one point per study', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').click();
  const rows = page.locator('#loo-table tr');
  await expect(rows).toHaveCount(9);
  const cells = await rows.evaluateAll(trs => trs.slice(1).map(tr => [...tr.cells].map(td => td.textContent)));
  cells.forEach((r, i) => {
    expect(r[0]).toBe(EX.labels[i]);
    expect(r[1]).toBe('7');
    expect(r[2]).toBe(f(R_EX.looMu[i], 3));
    expect(r[3]).toBe(ci([R_EX.looLo[i], R_EX.looHi[i]], 3));
    expect(r[4]).toBe(f(R_EX.looI2Q[i], 1) + '%');
    expect(r[5]).toBe(f(R_EX.looTau2[i], 4));
  });
  // The I² column is the Q-based I² of each reduced set (metafor's leave1out prints the model-based one): the header says so.
  await expect(page.locator('#loo-table th').nth(4)).toHaveText('I² (Q-based)');
  await expect(page.locator('#svg-host svg circle')).toHaveCount(8);
  await expect(page.locator('#svg-host svg title').first()).toHaveText('Baujat plot for 8 studies');
  const j = await resultsJson(page);
  expect(j.loo).toHaveLength(8);
  expect(j.baujat).toHaveLength(8);
  j.baujat.forEach((b, i) => {
    expect(b.label).toBe(EX.labels[i]);
    expect(close(b.x, R_EX.baujatX[i], 1e-6), `x[${i}] ${b.x}`).toBe(true);
    expect(close(b.y, R_EX.baujatY[i], 1e-6), `y[${i}] ${b.y}`).toBe(true);
  });
  j.loo.forEach((l, i) => expect(close(l.tau2, R_EX.looTau2[i]) && close(l.mu, R_EX.looMu[i])).toBe(true));
});

test('DerSimonian-Laird with exactly 10 studies: the page says that the 9-study leave-one-out fits use Paule-Mandel', async ({ page }) => {
  await open(page);
  await enter(page, rowsOf(T10));
  await page.locator('#f-tau2').selectOption('dl');
  const c = await cards(page);
  expect(c['τ² used']).toBe(f(R_T10.dl.tau2, 4) + ' (DL)');
  expect(c['RE pooled (z)']).toBe(`${f(R_T10.dl.mu, 3)} ${ci(R_T10.dl.z, 3)}`);
  // what the table shows is metafor's PM leave-one-out, not its DL leave-one-out
  const tau2 = await page.locator('#loo-table tr').evaluateAll(trs => trs.slice(1).map(tr => tr.cells[5].textContent));
  expect(tau2).toEqual(R_T10.looTau2PM.map(v => f(v, 4)));
  expect(tau2).not.toEqual(R_T10.looTau2DL.map(v => f(v, 4)));
  const j = await resultsJson(page);
  expect(j.loo.every(l => l.estimator === 'pm')).toBe(true);
  // ... so the page has to say so next to the table and in the notes
  await expect(page.locator('#loo-table')).toContainText('Paule-Mandel');
  await expect(banner(page)).toContainText('leave-one-out');
  // with REML nothing is substituted and nothing is said
  await page.locator('#f-tau2').selectOption('reml');
  await expect(page.locator('#loo-table')).not.toContainText('Paule-Mandel');
  await expect(banner(page)).toBeHidden();
});

test('small-scale effects: a non-zero τ² is never shown as a bare 0.0000', async ({ page }) => {
  await open(page);
  await enter(page, rowsOf(SMALL));
  const c = await cards(page);
  expect(c['I² (model-based)'].startsWith(f(R_SMALL.I2model, 1) + '%')).toBe(true);
  // 4 decimals alone read "0.0000" for τ² = 4.86e-6 while I² is 96%
  expect(c['τ² used']).toBe('0.0000 (= 4.86e-6) (PM)');
  expect(c['τ² (PM)']).toBe('0.0000 (= 4.86e-6)');
  expect(c['τ² 95% CI (Q-profile)']).toBe('[0.0000, 0.0001] (= 1.40e-6 to 7.06e-5)');
  const j = await resultsJson(page);
  expect(Math.abs(j.tau2 / R_SMALL.tau2 - 1)).toBeLessThan(1e-6);
  expect(Math.abs(j.tau2_ci_lb / R_SMALL.tau2CI[0] - 1)).toBeLessThan(1e-6);
  expect(Math.abs(j.tau2_ci_ub / R_SMALL.tau2CI[1] - 1)).toBeLessThan(1e-6);
  // leave-one-out τ² column too
  const first = await page.locator('#loo-table tr').nth(1).locator('td').nth(5).textContent();
  expect(first).toMatch(/^0\.000\d \(= \d\.\d\de-\d\)$/);
  // a true zero stays a plain zero
  await enter(page, 'A, 0.2, 0.1\nB, 0.2, 0.1\nC, 0.2, 0.1');
  expect((await cards(page))['τ² used']).toBe('0.0000 (PM)');
});

// ---------------------------------------------------------------------------------------------- exports
test('result exports (JSON, CSV, Markdown, both reports) carry the numbers, estimator and study count on screen', async ({ page }) => {
  await open(page);
  await page.getByLabel('Load a benchmark dataset').selectOption('bcg');
  await page.locator('#f-tau2').selectOption('sj');
  const c = await cards(page);
  const j = await resultsJson(page);
  expect(j._schema).toBe('heterogeneity-results-v1');
  expect(String(j.k)).toBe(c.k);
  expect(j.studies).toHaveLength(13);
  expect(j.tau2_estimator).toBe('sj');
  expect(c['τ² used']).toBe(f(j.tau2, 4) + ' (SJ)');
  expect(c['RE pooled (z)']).toBe(`${f(j.mu, 3)} ${ci([j.ci_lb, j.ci_ub], 3)}`);
  expect(c['RE pooled (modified HK + t)']).toBe(`${f(j.mu, 3)} ${ci([j.ci_lb_hksj, j.ci_ub_hksj], 3)}`);
  expect(c['95% PI (modified HK SE + t)']).toBe(ci([j.pi_lb, j.pi_ub], 3));
  expect(c['I² (Q-based)']).toBe(f(j.I2, 1) + '%');
  expect(c['I² (model-based)']).toBe(`${f(j.I2_model, 1)}% ${ci([j.I2_ci_lb, j.I2_ci_ub], 1)} (Q-profile)`);
  expect(c['τ² 95% CI (Q-profile)']).toBe(ci([j.tau2_ci_lb, j.tau2_ci_ub], 4));
  expect(c['τ² (PM)']).toBe(f(j.tau2_pm, 4));
  expect(c['τ² (REML)']).toBe(f(j.tau2_reml, 4));
  expect(c['τ² (DL)']).toBe(f(j.tau2_dl, 4));

  const csv = (await download(page, resultsBar(page).locator('button[data-action=csv]'))).buf.toString('utf8');
  const kv = Object.fromEntries(csv.split('\r\n').slice(1).map(l => [l.slice(0, l.indexOf(',')), l.slice(l.indexOf(',') + 1)]));
  expect(kv.k).toBe('13');
  expect(kv.tau2_estimator).toBe('sj');
  for (const key of ['mu', 'tau2', 'ci_lb', 'ci_ub', 'ci_lb_hksj', 'ci_ub_hksj', 'pi_lb', 'pi_ub', 'Q', 'I2', 'I2_model', 'tau2_ci_lb', 'tau2_ci_ub'])
    expect(kv[key], key).toBe(String(j[key]));
  expect(JSON.parse(kv.studies.slice(1, -1).replace(/""/g, '"'))).toHaveLength(13);

  const md = (await download(page, resultsBar(page).locator('button[data-action=md]'))).buf.toString('utf8');
  expect(md).toContain('| tau2_estimator');
  expect(md).toContain(String(j.mu));
  for (const action of ['report-md', 'report-txt']) {
    const rep = (await download(page, resultsBar(page).locator(`button[data-action=${action}]`))).buf.toString('utf8');
    expect(rep).toContain('Heterogeneity Explorer');
    expect(rep).toMatch(/Release: v\d+\.\d+\.\d+/);
    expect(rep).toContain(String(j.mu));
    expect(rep).toContain(String(j.pi_ub));
    expect(rep).toMatch(/tau2_estimator[:| ]+sj/);
    // the subscript of t(k-1) must survive the conversion to plain text ("tk-1" reads as a product)
    expect(rep).not.toContain('tk-1');
    expect(rep).toContain('t(k-1)');
  }
});

test('Baujat plot downloads (SVG, PNG, TIFF, PDF; 300 and 600 dpi, 85 and 170 mm): pixels match the live plot', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').click();
  const bar = page.locator('#alm-plot-mount');
  await bar.locator('select').nth(0).selectOption('svg');
  const svg = await download(page, bar.getByRole('button', { name: 'Download Baujat plot' }));
  expect(svg.name).toBe('heterogeneity-baujat.svg');
  const s = svg.buf.toString('utf8');
  expect((s.match(/<circle/g) || []).length).toBe(8);
  for (const label of EX.labels) expect(s).toContain('>' + label + '</title>');
  expect(s).toContain('Baujat plot for 8 studies');
  expect(s).toContain('Estimator pm.');
  await expect(bar.locator('[role=status]')).toHaveText('Downloaded 1 file(s)');

  await bar.locator('select').nth(0).selectOption('png');
  const png = (await download(page, bar.getByRole('button', { name: 'Download Baujat plot' }))).buf;
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  // pixel width = printed width x resolution, and the file's pHYs chunk states the resolution
  const dims = b => ({ w: b.readUInt32BE(16), ppm: b.readUInt32BE(b.indexOf('pHYs') + 4) });
  expect(dims(png)).toEqual({ w: Math.round(170 / 25.4 * 300), ppm: Math.round(300 / 0.0254) });
  await assertPlotContent(page, png, 'png', Math.round(170 / 25.4 * 300));
  await bar.locator('select').nth(1).selectOption('600');
  await bar.getByRole('button', { name: 'Select all' }).click();
  const big = (await download(page, bar.getByRole('button', { name: 'Download selected' }))).buf;
  expect(dims(big)).toEqual({ w: Math.round(170 / 25.4 * 600), ppm: Math.round(600 / 0.0254) });
  await assertPlotContent(page, big, 'png', Math.round(170 / 25.4 * 600));
  await bar.locator('select').nth(1).selectOption('300');
  await bar.locator('select').nth(2).selectOption('85');
  const small = (await download(page, bar.getByRole('button', { name: 'Download selected' }))).buf;
  expect(dims(small)).toEqual({ w: Math.round(85 / 25.4 * 300), ppm: Math.round(300 / 0.0254) });
  await assertPlotContent(page, small, 'png', Math.round(85 / 25.4 * 300), 85);
  await bar.locator('select').nth(0).selectOption('tiff');
  const tiff = (await download(page, bar.getByRole('button', { name: 'Download Baujat plot' }))).buf;
  expect(['II*', 'MM\u0000']).toContain(tiff.subarray(0, 3).toString('latin1'));
  await assertPlotContent(page, tiff, 'tiff', Math.round(85 / 25.4 * 300), 85);
  await bar.locator('select').nth(0).selectOption('pdf');
  const pdf = (await download(page, bar.getByRole('button', { name: 'Download Baujat plot' }))).buf;
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await assertPlotContent(page, pdf, 'pdf', Math.round(85 / 25.4 * 300), 85);
  await bar.getByRole('button', { name: 'Select none' }).click();
  await bar.getByRole('button', { name: 'Download selected' }).click();
  await expect(bar.locator('[role=status]')).toHaveText('Select at least one plot.');
});

// ---------------------------------------------------------------------------------------------- plot
test('Baujat plot: automatic axes fit the data, typed limits crop with a count, unlabelled points are counted', async ({ page }) => {
  await open(page);
  await page.getByLabel('Load a benchmark dataset').selectOption('bcg');
  // Frame of the plot: x 78..658, y 54..382. BCG's largest influence is 0.20 (metafor baujat(): Hart 1977, y = 0.2028).
  // The automatic upper limit was never below 1, so all 13 points sat in the bottom fifth of the frame.
  const pts = await page.locator('#svg-host svg circle').evaluateAll(cs => cs.map(c => [+c.getAttribute('cx'), +c.getAttribute('cy')]));
  expect(pts).toHaveLength(13);
  expect(Math.max(...pts.map(p => p[0]))).toBeGreaterThan(78 + 290);
  expect(Math.min(...pts.map(p => p[1]))).toBeLessThan(54 + 164);
  const yTicks = await page.locator('#svg-host svg text[text-anchor=end]').evaluateAll(ts => ts.map(t => +t.textContent).filter(Number.isFinite));
  expect(Math.max(...yTicks)).toBeLessThan(0.3);

  await page.locator('#btn-example').click();
  const before = await cards(page);
  const xMax = page.getByLabel('Baujat X axis maximum'), xMin = page.getByLabel('Baujat X axis minimum');
  await xMax.fill('1'); await xMax.press('Tab');
  await expect(page.locator('#svg-host svg circle')).toHaveCount(5);
  await expect(page.locator('#baujat-range-note')).toContainText('3 study point(s) outside the selected axis range');
  await expect(page.locator('#svg-host svg desc')).toContainText('3 points outside the selected view');
  expect(await cards(page)).toEqual(before);                 // cropping the view never changes the analysis
  expect((await resultsJson(page)).baujat).toHaveLength(8);  // nor the export
  await xMin.fill('-1'); await xMin.press('Tab');
  await expect(page.locator('#alm-axis-mount [data-error]')).toHaveText('Baujat axis limits must be finite and nonnegative.');
  await xMin.fill('2'); await xMin.press('Tab');
  await expect(page.locator('#alm-axis-mount [data-error]')).toHaveText('Baujat X min must be < max');
  await xMin.fill(''); await xMin.press('Tab');
  await xMax.fill(''); await xMax.press('Tab');
  await expect(page.locator('#svg-host svg circle')).toHaveCount(8);
  await expect(page.locator('#baujat-range-note')).toHaveText('');
  const yMax = page.getByLabel('Baujat Y axis maximum');
  await yMax.fill('0.1'); await yMax.press('Tab');
  await expect(page.locator('#baujat-range-note')).toContainText('3 study point(s) outside');
  await yMax.fill(''); await yMax.press('Tab');
  await expect(page.locator('#alm-axis-mount input[data-edge=log]').first()).toBeDisabled();

  // Labels that would overprint are left out; the plot and the page say how many, so a static figure is not silently partial.
  const many = Array.from({ length: 30 }, (_, i) => `Study number ${i + 1}, ${(0.1 + 0.01 * (i % 5)).toFixed(2)}, 0.1`).join('\n');
  await enter(page, many);
  await expect(page.locator('#svg-host svg circle')).toHaveCount(30);
  const labelled = await page.locator('#svg-host svg text').evaluateAll(ts => ts.filter(t => /^Study number/.test(t.textContent)).length);
  expect(labelled).toBeLessThan(30);
  await expect(page.locator('#baujat-label-note')).toContainText(`${30 - labelled} of 30 points are not labelled`);
  await expect(page.locator('#svg-host svg')).toContainText(`${30 - labelled} of 30 points not labelled`);
});

// ---------------------------------------------------------------------------------------------- input parsing
test('decimal commas, thousands separators and extra numeric columns are flagged, never pooled silently', async ({ page }) => {
  await open(page);
  // comma-separated with decimal commas: the last two fields are 0 and 10, so the page pooled estimate 0, SE 10 without a word
  await enter(page, 'Trial A, -0,20, 0,10\nTrial B, -0,35, 0,12\nTrial C, 0,05, 0,18');
  await expect(banner(page)).toBeVisible();
  await expect(banner(page)).toContainText('Line 1: read as label "Trial A, -0, 20", estimate 0, SE 10');
  await expect(banner(page)).toContainText('decimal comma');
  expect((await cards(page)).k).toBe('3'); // ambiguous: the reading is kept, the rows are flagged
  // Tabs identify columns, not numeric locale: refuse comma-bearing numbers without guessing.
  await enter(page, 'Trial A\t-0,20\t0,10\nTrial B\t-0,35\t0,12\nTrial C\t0,05\t0,18');
  await expect(banner(page)).toContainText('Analysis blocked');
  await expect(banner(page)).toContainText('Line 1 (Trial A): ambiguous numeric commas');
  await expect(banner(page)).toContainText('thousands separators');
  await expect(page.locator('#stats-wrap')).toBeEmpty();
  // thousands separator
  await enter(page, 'Big, 1,200, 0.10\nB, -0.35, 0.12\nC, 0.05, 0.18');
  await expect(banner(page)).toContainText('Line 1: read as label "Big, 1", estimate 200, SE 0.1');
  // label, estimate, CI lower, CI upper
  await enter(page, 'A, 0.5, 0.1, 0.9\nB, 0.4, 0.2, 0.6\nC, 0.7, 0.3, 1.1');
  await expect(banner(page)).toContainText('Line 1: read as label "A, 0.5", estimate 0.1, SE 0.9');
  await expect(banner(page)).toContainText('extra columns');
  // "Author, year" labels are a documented format: no note
  await enter(page, 'Smith, 2020, -0.20, 0.10\nJones, 2021, -0.35, 0.12\n"Lee, K", 0.05, 0.18');
  expect((await cards(page)).k).toBe('3');
  await expect(banner(page)).toBeHidden();
  // semicolons and the Unicode minus are refused with a message that names the cause
  await enter(page, 'Trial A;-0.20;0.10\nTrial B;-0.35;0.12');
  await expect(banner(page)).toContainText('semicolons are not field separators');
  await expect(page.locator('#stats-wrap')).toBeEmpty();
  await enter(page, 'A, −0.20, 0.10\nB, -0.35, 0.12\nC, 0.05, 0.18');
  await expect(banner(page)).toContainText('Line 1 (A): estimate must be a complete finite number');
  await expect(banner(page)).toContainText('Unicode minus');
  await expect(page.locator('#stats-wrap')).toBeEmpty();
});

test('spreadsheet artefacts that do not change the numbers are accepted: BOM, CRLF, non-breaking spaces, header, tabs, comments, blank lines', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').click();
  const want = await cards(page);
  const body = EX.y.map((y, i) => `${EX.labels[i]}\t ${y.toFixed(2)}\t${EX.s[i].toFixed(2)} `);
  await enter(page, '﻿label, estimate, SE\r\n# comment\r\n\r\n' + body.join('\r\n') + '\r\n\r\n');
  expect(await cards(page)).toEqual(want);
  await expect(banner(page)).toBeHidden();
  await expect(page.locator('#loo-table tr')).toHaveCount(9);
});

test('identical studies and tiny heterogeneity do not freeze the page (Baujat axis ticks)', async ({ page }) => {
  // With an automatic axis that follows the data, influence values at rounding-error level (identical studies)
  // asked for billions of axis ticks: the page froze for about 15 s in Chromium and the WebKit CI runner was lost.
  await open(page);
  for (const rows of ['A, 0.2, 0.1\nB, 0.2, 0.1\nC, 0.2, 0.1', 'A, 0.2, 0.1\nB, 0.2000000001, 0.1\nC, 0.2, 0.1', rowsOf(SMALL)]) {
    const t0 = Date.now();
    await enter(page, rows);
    await expect(page.locator('#stats-wrap .stat').first()).toBeVisible();
    await page.evaluate(() => 1);   // returns only when the page's script is idle again
    expect(Date.now() - t0, 'time to analyse and draw 3 or 4 studies').toBeLessThan(3000);
    expect(await page.locator('#svg-host svg text').count()).toBeLessThan(120);
  }
});

test('edge cases: k = 1, k = 2, zero or negative SE, trailing separator, repeated labels, identical studies', async ({ page }) => {
  await open(page);
  await enter(page, 'A, -0.20, 0.10');
  await expect(banner(page)).toContainText('Need ≥2 study rows');
  await expect(page.locator('#stats-wrap')).toBeEmpty();
  await expect(page.locator('#svg-host svg')).toContainText('No fitted analysis');
  await expect(page.locator('#f-data')).toHaveAttribute('aria-invalid', 'true');

  await enter(page, 'A, -0.20, 0.10\nB, 0.35, 0.12');
  let c = await cards(page);
  expect(c.k).toBe('2');
  expect(c['τ² used']).toBe(f(R_K2.tau2, 4) + ' (PM)');
  expect(c['RE pooled (z)']).toBe(`${f(R_K2.mu, 3)} ${ci(R_K2.z, 3)}`);
  expect(c['RE pooled (modified HK + t)']).toBe(`${f(R_K2.mu, 3)} ${ci(R_K2.hk, 3)}`);
  expect(c['95% PI (modified HK SE + t)']).toBe(ci(modifiedHKPI(R_K2), 3));
  expect(c['τ² 95% CI (Q-profile)'].startsWith('[' + f(R_K2.tau2Lo, 4) + ',')).toBe(true);
  await expect(page.locator('#loo-table tr')).toHaveCount(3);

  for (const bad of ['A, -0.20, 0\nB, 0.35, 0.12', 'A, -0.20, -0.1\nB, 0.35, 0.12']) {
    await enter(page, bad);
    await expect(banner(page)).toContainText('Line 1 (A): positive, numerically representable SE required');
    await expect(page.locator('#stats-wrap')).toBeEmpty();
  }
  await enter(page, 'A, -0.20, 0.10,\nB, -0.35, 0.12,');
  await expect(banner(page)).toContainText('Analysis blocked');
  await expect(page.locator('#stats-wrap')).toBeEmpty();

  // the same label on several rows is analysed as separate studies, and said
  await enter(page, 'A, -0.20, 0.10\nA, -0.35, 0.12\nA, 0.05, 0.18\nB, 0.1, 0.2');
  expect((await cards(page)).k).toBe('4');
  await expect(banner(page)).toContainText('The label "A" is used by 3 rows (lines 1, 2, 3)');

  await enter(page, 'A, 0.2, 0.1\nB, 0.2, 0.1\nC, 0.2, 0.1');
  c = await cards(page);
  expect(c['Q (df=2)']).toBe('0.00  p=1.000');
  expect(c['I² (Q-based)']).toBe('0.0%');
  expect(c['RE pooled (z)']).toBe('0.200 [0.087, 0.313]');
  await expect(banner(page)).toBeHidden();
});

// ---------------------------------------------------------------------------------------------- files and state
test('CSV upload, CSV paste and the sample file: studies and SE = sqrt(vi) arrive intact; a semicolon file is refused; Undo restores', async ({ page }) => {
  await open(page);
  const mount = page.locator('#alm-csv-mount');
  const sample = await download(page, mount.locator('button[data-action=sample]'));
  expect(sample.buf.toString('utf8')).toBe('study,yi,vi\nSmith 2024,0.21,0.04');

  await mount.locator('input[type=file]').setInputFiles(tmpFile('up.csv', '﻿study,yi,vi\r\n"Smith, 2001",0.1,0.01\r\nB,0.3,0.02\r\nC,-0.2,0.0225\r\n'));
  await expect(page.locator('#f-data')).toHaveValue('Smith, 2001, 0.1, 0.1\nB, 0.3, 0.1414213562373095\nC, -0.2, 0.15');
  expect((await cards(page)).k).toBe('3');
  await expect(banner(page)).toBeHidden();
  const j = await resultsJson(page);
  expect(j.studies.map(s => s.label)).toEqual(['Smith, 2001', 'B', 'C']);
  expect(close(j.studies[1].v, 0.02, 1e-12)).toBe(true);

  await mount.locator('textarea').fill('study,yi,vi\nJones 2003,-0.10,0.09\nLee 2005,0.35,0.0225');
  await mount.locator('button[data-action=parse-paste]').click();
  await expect(page.locator('#f-data')).toHaveValue('Jones 2003, -0.1, 0.3\nLee 2005, 0.35, 0.15');
  expect((await cards(page)).k).toBe('2');

  await mount.locator('textarea').fill('study;yi;vi\nSmith;0,21;0,04\nJones;-0,10;0,09');
  await mount.locator('button[data-action=parse-paste]').click();
  await expect(banner(page)).toContainText('CSV rejected');
  await expect(banner(page)).toContainText('"." as the decimal point');
  await expect(page.locator('#stats-wrap')).toBeEmpty();
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#f-data')).toHaveValue('Jones 2003, -0.1, 0.3\nLee 2005, 0.35, 0.15');
  expect((await cards(page)).k).toBe('2');
});

test('Download JSON then Import JSON restores data and estimator; a results export or a malformed state file is refused, not half-applied', async ({ page }) => {
  await open(page);
  await page.getByLabel('Load a benchmark dataset').selectOption('bcg');
  await page.locator('#f-tau2').selectOption('reml');
  const want = await cards(page);
  const state = await download(page, page.locator('#btn-json'));
  expect(state.name).toBe('heterogeneity-state.json');
  const st = JSON.parse(state.buf.toString('utf8'));
  expect(st._schema).toBe('heterogeneity-v1');
  expect(st.tau2).toBe('reml');
  expect(st.data).toBe(await page.locator('#f-data').inputValue());
  expect(st.truthcert.studies).toHaveLength(13);
  const results = await download(page, resultsBar(page).locator('button[data-action=json]'));

  await enter(page, 'A, 0.1, 0.1\nB, 0.5, 0.1');
  await page.locator('#f-tau2').selectOption('pm');
  await page.locator('#file-import').setInputFiles(tmpFile(state.name, state.buf));
  await expect(page.locator('#f-tau2')).toHaveValue('reml');
  await expect.poll(() => cards(page)).toEqual(want);

  // The page has two "JSON" buttons. Importing the results file used to blank the estimator menu and switch the
  // analysis from REML to Paule-Mandel without a message.
  await page.locator('#file-import').setInputFiles(tmpFile(results.name, results.buf));
  await expect(banner(page)).toContainText('Import rejected');
  await expect(banner(page)).toContainText('results export');
  await expect(page.locator('#f-tau2')).toHaveValue('reml');
  expect(await cards(page)).toEqual(want);
  for (const bad of ['{"data": 5, "tau2": "DL"}', '{"data": "A, 0.1, 0.1\\nB, 0.2, 0.1", "tau2": "DL"}', '[1, 2]']) {
    await page.locator('#btn-run').click(); // clears the earlier note
    await expect(banner(page)).toBeHidden();
    await page.locator('#file-import').setInputFiles(tmpFile('bad.json', bad));
    await expect(banner(page)).toContainText('Import rejected');
    await expect(page.locator('#f-tau2')).toHaveValue('reml');
    expect(await cards(page)).toEqual(want);
  }
  // an accepted import can be undone
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#f-data')).toHaveValue('A, 0.1, 0.1\nB, 0.5, 0.1');
});

test('rejected import preserves computed CI rows and CSV export', async ({ page }) => {
  await open(page);
  await page.locator('#t2ci-run').click();
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(5);
  const before = await page.locator('#t2ci-out').innerHTML();
  await page.locator('#file-import').setInputFiles({ name: 'results.json', mimeType: 'application/json', buffer: Buffer.from('{"_schema":"heterogeneity-results-v1"}') });
  await expect(banner(page)).toContainText('Nothing was changed');
  expect(await page.locator('#t2ci-out').innerHTML()).toBe(before);
  await expect(page.locator('#t2ci-csv')).toBeEnabled();
});

test('share link: the URL reproduces data and estimator in a fresh browser; data too long for a link are kept on reload', async ({ page, browser, baseURL }) => {
  await open(page);
  await page.getByLabel('Load a benchmark dataset').selectOption('bcg');
  await page.locator('#f-tau2').selectOption('sj');
  const want = await cards(page);
  const hash = new URL(page.url()).hash;
  expect(hash.length).toBeGreaterThan(100);
  const other = await browser.newContext({ baseURL });
  const p2 = await other.newPage();
  await open(p2, hash);
  await expect(p2.locator('#f-tau2')).toHaveValue('sj');
  expect(await cards(p2)).toEqual(want);
  await other.close();

  // Data that do not fit in a link (24 studies with long registry-style labels; the limit is on bytes, not on k).
  // The link used to keep the PREVIOUS data, so a reload replaced the pasted studies with the 13 BCG trials.
  // (Kept to 24 studies on purpose: 150 short rows also exceed the limit, but the WebKit CI runner was lost for
  // 47 minutes on the first version of this spec, and this was its heaviest step.)
  const longLabel = (i) => `Study ${i + 1} ` + Array.from({ length: 30 }, (_, j) => ((i + 3) * (j + 7) * 2654435761 >>> 0).toString(36)).join(' ');
  const big = Array.from({ length: 24 }, (_, i) => `${longLabel(i)}, ${(Math.sin(i) * 0.5).toFixed(4)}, ${(0.1 + 0.001 * i).toFixed(4)}`).join('\n');
  await enter(page, big);
  expect((await cards(page)).k).toBe('24');
  await expect(banner(page)).toContainText('too long for a share link');
  expect(new URL(page.url()).hash).toBe('');
  const bigCards = await cards(page);
  await page.reload();
  await expect(page.locator('#stats-wrap .stat').first()).toBeVisible();
  await expect(page.locator('#f-data')).toHaveValue(big);
  expect(await cards(page)).toEqual(bigCards);
});

test('Clear all, Undo, shared-studies save and load, and the GRADE hand-off carry the numbers on screen', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').click();
  const want = await cards(page);
  const text = await page.locator('#f-data').inputValue();
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=cancel]').click();
  expect(await cards(page)).toEqual(want);
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
  await expect(page.locator('#f-data')).toHaveValue('');
  await expect(page.locator('#stats-wrap')).toBeEmpty();
  await expect(page.locator('#loo-table')).toBeEmpty();
  await expect(page.locator('#svg-host svg circle')).toHaveCount(0);
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#f-data')).toHaveValue(text);
  expect(await cards(page)).toEqual(want);

  await page.locator('#btn-bus-save').click();
  await enter(page, 'X, 1, 1\nY, 2, 1');
  await page.locator('#btn-bus-load').click();
  await expect(page.locator('#f-data')).toHaveValue(EX.labels.map((l, i) => `${l}, ${EX.y[i]}, ${EX.s[i]}`).join('\n'));
  expect(await cards(page)).toEqual(want);

  // GRADE: the modified-HK interval "exactly as shown", exponentiated when "ratio" is chosen
  await page.locator('#f-grade-outcome').fill('All-cause mortality');
  await page.locator('#f-grade-scale').selectOption('ratio');
  await page.locator('#btn-push-grade').click();
  const pooled = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-pooled-v1')).results.pop());
  expect(pooled).toMatchObject({ label: 'All-cause mortality', scale: 'ratio', k: 8, model: 'random' });
  expect(close(pooled.pointEstimate, Math.exp(R_EX.mu)) && close(pooled.ciLo, Math.exp(R_EX.hk[0])) && close(pooled.ciHi, Math.exp(R_EX.hk[1]))).toBe(true);
  await page.locator('#f-grade-scale').selectOption('linear');
  await page.locator('#btn-push-grade').click();
  const linear = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-pooled-v1')).results.pop());
  expect(close(linear.pointEstimate, R_EX.mu) && close(linear.ciLo, R_EX.hk[0]) && close(linear.ciHi, R_EX.hk[1])).toBe(true);
});

// ---------------------------------------------------------------------------------------------- tau^2 CI panel
test('τ² CI panel: QP, BJ, J and PL rows equal metafor confint(); the CSV and the R call say the same; method boxes and estimator are honoured', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').click();
  await page.locator('#t2ci-estimator').selectOption('PM');
  await page.locator('#t2ci-run').click();
  const row = m => page.locator(`#t2ci-out tr[data-method="${m}"] td.t2ci-tau2`);
  await expect(row('QP')).toHaveText(ci(R_EX.tau2CI, 4));
  await expect(row('BJ')).toHaveText(ci(R_EX.bj, 4));
  await expect(row('J')).toHaveText(ci(R_EX.j, 4));
  await expect(row('PL-REML')).toHaveText(ci(R_EX.plReml, 4));
  await expect(row('PL-ML')).toHaveText(ci(R_EX.plMl, 4));
  expect(await row('QP').textContent()).toBe((await cards(page))['τ² 95% CI (Q-profile)']);
  await expect(page.locator('#t2ci-out caption')).toContainText('k = 8; point τ² = 0.0294 by PM');
  await expect(page.locator('#t2ci-status')).toHaveText('τ² CIs computed for 8 studies.');

  const csv = (await download(page, page.locator('#t2ci-csv'))).buf.toString('utf8').trim().split('\n').map(l => l.split(','));
  const col = name => csv[0].indexOf(name);
  expect(csv.slice(1).map(r => r[0])).toEqual(['QP', 'BJ', 'J', 'PL-REML', 'PL-ML']);
  const want = { QP: R_EX.tau2CI, BJ: R_EX.bj, J: R_EX.j, 'PL-REML': R_EX.plReml, 'PL-ML': R_EX.plMl };
  for (const r of csv.slice(1)) {
    // metafor does not pass tol to uniroot() for GENQ (BJ, J): its limits are good to about 1e-4 only
    const tol = r[0] === 'BJ' || r[0] === 'J' ? 2e-4 : 1e-6;
    expect(Math.abs(+r[col('tau2_lb')] - want[r[0]][0]), r[0]).toBeLessThan(tol);
    expect(Math.abs(+r[col('tau2_ub')] - want[r[0]][1]), r[0]).toBeLessThan(tol);
    expect(r[col('estimator')]).toBe(r[0] === 'PL-ML' ? 'ML' : r[0] === 'PL-REML' ? 'REML' : 'PM');
  }
  await page.locator('#t2ci-out summary').click();
  const rcall = await page.locator('#t2ci-rcall').textContent();
  expect(rcall).toContain('TE <- c(-0.2, -0.35, 0.05, -0.5, 0.12, -0.28, -0.1, -0.45)');
  expect(rcall).toContain('seTE <- c(0.1, 0.12, 0.18, 0.15, 0.11, 0.09, 0.14, 0.2)');
  expect(rcall).toContain('meta::metagen(TE, seTE, method.tau = "PM", method.tau.ci = "BJ")');
  expect(rcall).toContain('method = "PM", control = list(threshold = tol, maxiter = 10000)), type = "QP"');

  // unticking methods and changing the estimator clears the table until it is computed again
  await page.locator('.t2ci-method[value="BJ"]').uncheck();
  await expect(page.locator('#t2ci-out')).toBeEmpty();
  await expect(page.locator('#t2ci-csv')).toBeDisabled();
  await page.locator('#t2ci-estimator').selectOption('DL');
  await page.locator('#t2ci-run').click();
  await expect(page.locator('#t2ci-status')).toContainText('not offered for fewer than 10 studies');
  await page.locator('#t2ci-estimator').selectOption('REML');
  await page.locator('#t2ci-run').click();
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(4);
  await expect(page.locator('#t2ci-out caption')).toContainText('by REML');

  // small-scale data: limits are not shown as a bare 0.0000
  await enter(page, rowsOf(SMALL));
  await expect(page.locator('#t2ci-out')).toBeEmpty();
  await page.locator('#t2ci-run').click();
  await expect(row('QP')).toHaveText('[0.0000 (= 1.40e-6), 0.0001 (= 7.06e-5)]');
});

test('typing the GRADE outcome name or scale does not mark the analysis out of date or wipe the τ² CI panel', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').click();
  await page.locator('#t2ci-run').click();
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(5);
  await page.locator('#f-grade-outcome').fill('Mortality');
  await page.locator('#f-grade-scale').selectOption('ratio');
  await expect(page.locator('#analysis-stale')).toBeHidden();
  await expect(page.locator('#analysis-status')).toBeVisible();
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(5);
  await page.locator('#t2ci-run').click();
  await expect(page.locator('#t2ci-status')).toHaveText('τ² CIs computed for 8 studies.');
  // an edit of the data still clears the panel
  await enter(page, rowsOf(T10));
  await expect(page.locator('#t2ci-out')).toBeEmpty();
});

// ---------------------------------------------------------------------------------------------- R in the page, keyboard, errors
test('"Validate this analysis in R" re-fits the studies on screen with metafor in the browser and every quantity passes', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'webR start-up is exercised in Chromium only (about 30 s)');
  test.setTimeout(300_000);
  await open(page);
  await enter(page, rowsOf(T10));
  await page.locator('#f-tau2').selectOption('reml');
  const panel = page.locator('#alm-validate');
  await panel.getByRole('button', { name: 'Validate this analysis in R' }).click();
  await expect(panel.locator('[role=status]').first()).toContainText('live R quantities passed', { timeout: 240_000 });
  await expect(panel.locator('[role=status]').first()).toHaveText('18/18 live R quantities passed.');
  await expect(panel).toContainText('metafor 4.8-0');
  const rows = await panel.locator('table tr').evaluateAll(trs => trs.slice(1).map(tr => [...tr.cells].map(td => td.textContent)));
  const k = rows.find(r => r[0] === 'k');
  expect(k[1]).toBe('10'); expect(k[2]).toBe('10');
  const tau2 = rows.find(r => r[0] === 'tau2');
  expect((+tau2[1]).toFixed(4) + ' (REML)').toBe((await cards(page))['τ² used']);
  expect(rows.every(r => r[5] === 'PASS')).toBe(true);
});

test('keyboard only: Tab from the study box reaches Run, the estimator menu, the axis limits and the exports', async ({ page, browserName }) => {
  await open(page);
  await page.locator('#f-data').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#analysis-status')).toBeVisible();
  const seen = [];
  for (let i = 0; i < 36; i++) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate(() => { const e = document.activeElement; return e.id || e.getAttribute('aria-label') || e.dataset.action || e.textContent.trim(); }));
  }
  for (const stop of ['Load a benchmark dataset', 'f-tau2', 'Baujat X axis minimum', 'Baujat Y axis maximum', 'report-md', 'json', 'csv', 'Download Baujat plot', 'btn-json', 'btn-import'])
    expect(seen, stop).toContain(stop);
  // change the estimator from the keyboard (WebKit opens a native menu on ArrowDown instead of changing the value)
  if (browserName === 'webkit') return;
  await page.locator('#f-tau2').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#f-tau2')).toHaveValue('reml');
  await expect.poll(async () => (await cards(page))['τ² used']).toBe(f(R_EX.tau2REML, 4) + ' (REML)');
});

test('no page errors, uncaught exceptions or native dialogs while every control is used', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await open(page);
  await page.getByLabel('Load a benchmark dataset').selectOption('bcg');
  for (const m of ['reml', 'ml', 'eb', 'sj', 'he', 'hs', 'dl', 'pm']) await page.locator('#f-tau2').selectOption(m);
  await enter(page, '<b>x</b>, -0.2, 0.1\n<img src=x onerror=alert(1)>, 0.3, 0.1\n"q, \'r\'", 0.1, 0.2');
  await expect(page.locator('#loo-table td').first()).toHaveText('<b>x</b>');
  await expect(page.locator('#loo-table img')).toHaveCount(0);
  await enter(page, 'A, 1e150, 1e-10\nB, -1e150, 1e-10\nC, 3, 1e3');
  await expect(banner(page)).toContainText('Analysis blocked');
  await enter(page, 'bad row\nA, x, 0.1');
  for (const a of ['report-md', 'report-txt', 'json', 'csv', 'md']) await resultsBar(page).locator(`button[data-action=${a}]`).click();
  await expect(banner(page)).toContainText('No valid results to export');
  await page.locator('#btn-json').click();
  await page.locator('#alm-plot-mount').getByRole('button', { name: 'Download Baujat plot' }).click();
  await page.locator('#btn-bus-save').click();
  await page.locator('#btn-push-grade').click();
  await page.locator('#t2ci-run').click();
  await expect(page.locator('#t2ci-status')).toContainText('Run the analysis first');
  await page.locator('#btn-example').click();
  await page.locator('#btn-run').click();
  for (const box of await page.locator('.t2ci-method').all()) { await box.uncheck(); await box.check(); }
  for (const e of ['ML', 'PM', 'EB', 'HE', 'SJ', 'HS', 'REML']) { await page.locator('#t2ci-estimator').selectOption(e); await page.locator('#t2ci-run').click(); await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(5); }
  await page.locator('#btn-truthcert-key').click();
  await expect(page.locator('#truthcert-overlay')).toBeVisible();
  await page.locator('#truthcert-overlay').getByRole('button', { name: 'Close' }).click();
  await page.locator('#alm-cite-btn').click();
  await expect(page.locator('#alm-cite-overlay')).toContainText('Cite as');
  await page.locator('#alm-cite-close').click();
  await expect(page.locator('#alm-cite-overlay')).toHaveCount(0);
  await page.locator('#alm-csv-mount summary').click();
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#stats-wrap .stat')).toHaveCount(12);
  expect(errors).toEqual([]);
});
