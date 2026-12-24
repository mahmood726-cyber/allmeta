// metaSEM 2.0 fault register, at PAGE level:
//   M3 (rows 5, 120): effects x c and variances x c^2 must leave I2, Q, p, H2 unchanged and scale tau2 by c^2.
//       metaSEM meta(): Hox02 x 30000 gives tau2 ~ 0, I2 ~ 0, "converged"; Hox02 / 1e5 leaves tau2 at 1e-10.
//   M1 (rows 6, 57, 103): a study removed by a check box, by leave-one-out, by a missing cell in a wide table or by
//       an import must leave exactly the numbers of the analysis without it.
// These tests pin that the pages do NOT show the faults on the tested inputs; they pass on unmodified main.
//
// Data for M3: a fresh Hox02-like set (k = 20, v about 0.1, tau2 about 0.1). Reference values at scale 1, computed
// independently of the page engine (closed forms and Fisher scoring in node, see
// unit/rbug-msem-a-ma-core-units-bounds.test.mjs where that code is kept):
//   Q = 37.98330266 (19 df), DL tau2 = 0.09814404, PM tau2 = 0.10196321, REML tau2 = 0.09885819,
//   I2 (REML, tau2/(tau2 + typical v)) = 50.1593%, Q-profile tau2 CI 0.01576876 to 0.33570181.
import { test, expect } from '@playwright/test';

const Y = [0.19, 1.22, 0.16, 0.81, 0.46, 0.33, 0.55, 0.53, 0.2, 1.13, 0.01, 1.41, 0.02, 0.49, 0.69, 0.05, 0.91, -0.34, 0.76, 0.17];
const V = [0.116, 0.117, 0.124, 0.073, 0.061, 0.087, 0.132, 0.1, 0.094, 0.135, 0.119, 0.09, 0.075, 0.078, 0.104, 0.105, 0.099, 0.111, 0.13, 0.099];
const REF = { Q: 37.98330265664503, DL: 0.09814403790889861, PM: 0.10196320855670193, REML: 0.0988581885608805, I2REML: 50.1592748693041,
  qp: [0.01576876476626344, 0.3357018121314159] };
const SCALES = [30000, 1e-5];
const L = (i) => 'S' + (i + 1);
const lys = (y, s, v, i) => `${L(i)}, ${y}, ${s}`, ysl = (y, s, v, i) => `${y}, ${s}, ${L(i)}`;
const call = (n) => `(() => { const f = window.${n}; return typeof f === 'function' ? f() : f; })()`;

function input(cfg, c) {
  return (cfg.head ? cfg.head + '\n' : '') + Y.map((y, i) =>
    cfg.row(+(y * c).toPrecision(12), +(Math.sqrt(V[i]) * c).toPrecision(15), +(V[i] * c * c).toPrecision(12), i)).join('\n');
}
async function hook(page, name, cfg, c) {
  await page.goto(`/${name}/index.html`);
  await page.fill(cfg.box, input(cfg, c));
  await page.dispatchEvent(cfg.box, 'input');
  if (cfg.run) await page.click(cfg.run);
  await page.waitForTimeout(cfg.wait || 1200);
  return page.evaluate(`JSON.parse(JSON.stringify(${cfg.hook}, (k, v) => typeof v === 'number' && !isFinite(v) ? String(v) : v) || null)`);
}
function leaves(o, p, out) {
  if (typeof o === 'number') out[p] = o;
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) leaves(o[k], p + '.' + k, out);
  return out;
}
// every number the page keeps for its result is unit-free or scales by a power of c (c^-2 .. c^2)
function scalingFaults(base, scaled, c, skip) {
  const a = leaves(base, '', {}), b = leaves(scaled, '', {}), bad = [];
  for (const k of Object.keys(a)) {
    if (skip && skip.test(k)) continue;
    if (!(k in b)) { bad.push(k + ' missing'); continue; }
    if (a[k] === 0 && b[k] === 0) continue;
    const ok = [1, c, c * c, 1 / c, 1 / (c * c)].some((f) => Math.abs(b[k] - a[k] * f) <= 1e-6 * Math.abs(a[k] * f));
    if (!ok) bad.push(`${k}: ${a[k]} -> ${b[k]}`);
  }
  return { bad, n: Object.keys(a).length };
}

const PAGES = {
  'heterogeneity': { box: '#f-data', run: '#btn-run', row: lys, hook: `({ fe: ${call('_almLastFE')}, res: ${call('__almResults')} })` },
  'forest-plot': { box: '#f-data', row: lys, hook: `({ fe: ${call('_almLastFE')}, re: ${call('_almLastRE')}, res: ${call('__almResults')} })` },
  'cumulative-subgroup': { box: '#f-data', row: (y, s, v, i) => `${L(i)}, ${y}, ${s}, ${2000 + i}, ${i % 2 ? 'A' : 'B'}`, hook: 'window._almLastCumSub()' },
  'influence': { box: '#src', run: '#btn-run', row: ysl, hook: `({ a: ${call('_almLastInfluence')}, d: ${call('_almLastDiag')} })` },
  'limit-ma': { box: '#src', run: '#btn-run', row: ysl, hook: `({ a: ${call('_almLastLimit')}, p: ${call('_almLastLimitPi')} })` },
};

for (const [name, cfg] of Object.entries(PAGES)) {
  test(`M3 ${name}: every stored result is unit-free or scales by a power of c at c = 30000 and c = 1e-5`, async ({ page }) => {
    test.setTimeout(120_000);
    const base = await hook(page, name, cfg, 1);
    for (const c of SCALES) {
      const r = scalingFaults(base, await hook(page, name, cfg, c), c, /timing|_ms$/);
      expect(r.n, `${name}: the hook returns results`).toBeGreaterThan(20);
      expect(r.bad, `${name} at c = ${c}`).toEqual([]);
    }
  });
}

test('M3 heterogeneity: Q, tau2 (DL, PM, REML), I2 and the Q-profile CI equal the independent reference at c = 1, 30000, 1e-5', async ({ page }) => {
  test.setTimeout(120_000);
  for (const c of [1, ...SCALES]) {
    await page.goto('/heterogeneity/index.html');
    await page.fill('#f-data', input({ row: lys }, c));
    await page.click('#btn-run');
    await expect(page.locator('#stats-wrap .stat').first()).toBeVisible();
    const r = await page.evaluate(() => {
      const st = window.__almHetCurrentStudies ? window.__almHetCurrentStudies() : window._almLastStudies();
      const y = st.map((s) => s.est), v = st.map((s) => s.v), C = window.AlmMaCore, fe = window._almLastFE();
      return { k: st.length, dl: C.tau2DL(y, v), pm: C.tau2PM(y, v), reml: C.tau2REML(y, v), fit: C.pool(y, v, { method: 'REML' }), qp: fe.qpci,
        screen: document.getElementById('stats-wrap').innerText };
    });
    const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
    expect(r.k).toBe(20);
    expect(rel(r.dl / c / c, REF.DL)).toBeLessThan(1e-9);
    expect(rel(r.pm / c / c, REF.PM)).toBeLessThan(1e-9);
    expect(rel(r.reml / c / c, REF.REML)).toBeLessThan(1e-9);
    expect(rel(r.fit.Q, REF.Q)).toBeLessThan(1e-9);
    expect(rel(r.fit.I2, REF.I2REML)).toBeLessThan(1e-9);
    expect(rel(r.qp.tau2Lo / c / c, REF.qp[0])).toBeLessThan(1e-9);
    expect(rel(r.qp.tau2Hi / c / c, REF.qp[1])).toBeLessThan(1e-9);
    // on screen: Q to two decimals and a non-zero I2, at every scale
    expect(r.screen).toContain('37.98');
    expect(r.screen).toMatch(/50\.[0-9]%/);
    // a tau2 of order 1e-11 is not printed as a bare "0.0000"
    if (c === 1e-5) expect(r.screen).toMatch(/0\.0000 \(= \d\.\d\de-1[12]\)/);
  }
});

test('M3 heterogeneity, more-estimators panel: DLIT and SJIT copy metafor\'s absolute stopping rule, and say so with the limit beside it', async ({ page }) => {
  // metafor stops DLIT/SJIT when tau2 changes by less than 1e-5 (absolute), so for effects in units of 1e-5 it stops
  // after one iteration at the start value. The panel shows R's value AND the converged (Paule-Mandel) limit.
  test.setTimeout(120_000);
  await page.goto('/heterogeneity/index.html');
  await page.fill('#f-data', input({ row: lys }, 1e-5));
  await page.click('#btn-run');
  await page.click('#t2m-run');
  await expect.poll(async () => page.evaluate(() => { const r = window.__almTau2MoreLast && window.__almTau2MoreLast(); return r && r.rows ? r.rows.length : 0; }), { timeout: 60_000 }).toBeGreaterThan(3);
  const rows = await page.evaluate(() => window.__almTau2MoreLast().rows.filter((r) => r.method === 'DLIT' || r.method === 'SJIT').map((r) => ({ method: r.method, tau2: r.tau2, limit: r.limit, iterations: r.iterations })));
  expect(rows.length).toBe(2);
  for (const r of rows) {
    expect(r.iterations, r.method).toBe(1);                                      // R's unit-dependent value ...
    expect(Math.abs(r.limit / 1e-10 - REF.PM) / REF.PM, r.method).toBeLessThan(1e-6);   // ... and the unit-free limit beside it
  }
  await expect(page.locator('body')).toContainText('R stops after 1 iteration');
  await expect(page.locator('body')).toContainText('it stops once τ² changes by less than 0.00001');
});

// ---------------------------------------------------------------- M1: exclusion, leave-one-out, wide table, import
const D = [[-0.31, 0.12], [0.42, 0.21], [1.95, 0.80], [-0.05, 0.15], [0.63, 0.18], [0.11, 0.09], [-0.48, 0.25], [0.27, 0.14]];
// seven rows without row 3, by hand (see rbug-msem-a-pages-missing-effects.spec.mjs)
const REF7 = { Q: 30.202844090962664, tau2REML: 0.10865754483392084, I2REML: 83.73317579368948, H2: 6.147481446391133, tau2DL: 0.08514913698769207, muREML: 0.08835312259234178 };

test('M1 influence: excluding a study by its check box gives exactly the analysis of the other seven', async ({ page }) => {
  const txt = (r) => r.map((x, i) => `${x[0]}, ${x[1]}, S${i + 1}`).join('\n');
  await page.goto('/influence/index.html');
  await page.fill('#src', txt(D)); await page.click('#btn-run');
  await page.locator('#body input.excl').nth(2).check();
  await page.click('#btn-excl-apply');
  await page.waitForTimeout(800);
  const a = await page.evaluate(() => window._almLastInfluence());
  expect(a.k).toBe(7); expect(a.df).toBe(6);
  expect(a.Q).toBeCloseTo(REF7.Q, 8);
  expect(a.tau2).toBeCloseTo(REF7.tau2REML, 8);
  expect(a.I2).toBeCloseTo(REF7.I2REML, 6);
  expect(a.H2).toBeCloseTo(REF7.H2, 6);
  expect(a.mu).toBeCloseTo(REF7.muREML, 8);
  await page.goto('/influence/index.html');
  await page.fill('#src', txt(D.filter((_, i) => i !== 2))); await page.click('#btn-run');
  const b = await page.evaluate(() => window._almLastInfluence());
  for (const k of ['k', 'df', 'Q', 'tau2', 'I2', 'H2', 'mu', 'seMu', 'piLo', 'piHi']) expect(a[k], k).toBe(b[k]);
});

test('M1 forest-plot: dropping a study in the leave-one-out table gives the pool of the other seven', async ({ page }) => {
  const txt = (r) => r.map((x, i) => `S${i + 1}, ${x[0]}, ${x[1]}`).join('\n');
  await page.goto('/forest-plot/index.html');
  await page.fill('#f-data', txt(D)); await page.dispatchEvent('#f-data', 'input');
  await page.click('#btn-loo');
  await page.click('tr[data-loo-idx="2"]');
  const loo = await page.evaluate(() => window.__almLOO());
  expect(loo.kBase).toBe(8); expect(loo.keptK).toBe(7);
  await page.fill('#f-data', txt(D.filter((_, i) => i !== 2))); await page.dispatchEvent('#f-data', 'input');
  const re = await page.evaluate(() => window._almLastRE());
  expect(re.k).toBe(7);
  expect(re.Q).toBeCloseTo(REF7.Q, 8);
  expect(loo.currentMu).toBe(re.mu);
});

test('M1 quantile-ma: a study with NA for one quantile leaves that quantile with k - 1 studies and their tau2 and I2', async ({ page }) => {
  // quantile 2 of study 3 missing: DL on the other five (effects + 0.1), by the shared engine on the reduced data and
  // by hand: k = 5, pooled 0.23556977, tau2 = 0.09193648, I2 = 82.8427%. With all six: k = 6, tau2 = 0.11241098.
  const six = D.slice(0, 6);
  const mk = (cell) => six.map((r, i) => `S${i + 1}, ${r[0]}, ${r[1]}, ${i === 2 ? cell : +(r[0] + 0.1).toFixed(2) + ', ' + r[1]}`).join('\n');
  for (const cell of ['NA, 0.8', '2.05, NA', 'NA, NA', ', 0.8', 'na, 0.8']) {
    await page.goto('/quantile-ma/index.html');
    await page.fill('#f-quantiles', '0.25, 0.75');
    await page.fill('#f-data', mk(cell));
    await page.click('#btn-run');
    const p = await page.evaluate(() => window.__lastQMA.profile);
    expect(p[0].k, cell).toBe(6);
    expect(p[1].k, cell).toBe(5);
    expect(p[1].est).toBeCloseTo(0.23556976731886886, 9);
    expect(p[1].tau2).toBeCloseTo(0.09193648204116692, 9);
    expect(p[1].i2).toBeCloseTo(82.8427026086753, 6);
    await expect(page.locator('#result')).toContainText('83%');
  }
  for (const cell of ['-, 0.8', '., 0.8', '2.05, 0', '2.05, -0.8']) {   // not a missing-value token: refused by line
    await page.goto('/quantile-ma/index.html');
    await page.fill('#f-quantiles', '0.25, 0.75');
    await page.fill('#f-data', mk(cell));
    await page.click('#btn-run');
    await expect(page.locator('#result')).toContainText('Line 3');
    expect(await page.evaluate(() => window.__lastQMA)).toBeNull();
  }
});

const CSV_PAGES = {
  'heterogeneity': 'study,yi,vi', 'forest-plot': 'study,yi,vi', 'influence': 'study,yi,vi', 'gosh': 'yi,vi,study', 'limit-ma': 'yi,sei,study',
};
for (const [name, header] of Object.entries(CSV_PAGES)) {
  test(`M1 ${name}, CSV import: a row with an empty or NA effect or variance refuses the whole file by row`, async ({ page }) => {
    test.setTimeout(120_000);
    const cols = header.split(',');
    const csv = (damage) => [header].concat(D.map((r, i) => cols.map((c) => {
      let y = String(r[0]), v = String(+(r[1] * r[1]).toFixed(6)), s = String(r[1]);
      if (damage && i === 2) { if (damage[0] === 'y') y = damage[1]; else { v = damage[1]; s = damage[1]; } }
      return c === 'study' ? 'Study' + (i + 1) : c === 'yi' ? y : c === 'vi' ? v : s;
    }).join(','))).join('\n');
    for (const damage of [['y', ''], ['y', 'NA'], ['u', ''], ['u', 'NA'], ['u', '0'], ['u', '-0.64']]) {
      await page.goto(`/${name}/index.html`);
      await page.fill('.alm-csv textarea', csv(damage));
      await page.click('.alm-csv [data-action="parse-paste"]');
      await page.waitForTimeout(700);
      const seen = await page.evaluate(() => {
        const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) { const e = n.parentElement; if (!e || !n.textContent.trim() || e.closest('script,style,textarea') || !e.getClientRects().length) continue; out.push(n.textContent.trim()); }
        return { text: out.join('\n'), box: (document.querySelector('#f-data,#src') || {}).value || '' };
      });
      const tag = `${name} ${damage.join('=')}`;
      expect(seen.text, tag).toMatch(/(row|line)\s*[34]\b/i);
      expect(seen.text, tag).toMatch(/refus|reject|blocked|not float|missing float|must be/i);
      // the seven other studies were not pooled on their own: Study4 never reached the study box as an analysed row
      // together with a result (either the box is empty/unchanged, or the page shows a refusal and no pooled numbers)
      expect(seen.text, tag).not.toMatch(/30\.20/);      // Q of the seven complete rows
      expect(seen.text, tag).not.toMatch(/35\.70/);      // Q of all eight rows
    }
  });
}

for (const [app, url, says] of [
  ['Truthcert1', '/Truthcert1/TruthCert-PairwisePro-v1.0-production.html', true],
  ['Pairwiseai', '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', false],
]) {
  test(`M1 ${app}: a study-table row with an empty effect or variance is not in k, Q, I2, H2 or the Q-profile CI`, async ({ page }) => {
    test.setTimeout(240_000);
    page.on('dialog', (d) => d.accept());
    async function run(rowsIn) {
      await page.goto(url);
      await page.waitForFunction(() => document.getElementById('studyTableBody') && document.getElementById('runAnalysisBtn'));
      await page.evaluate(() => { const m = document.getElementById('quickStartModal'); if (m) m.classList.remove('active'); });
      await page.selectOption('#dataTypeSelect', 'generic');
      await page.evaluate((rows) => {
        const body = document.getElementById('studyTableBody');
        while (body.children.length < rows.length) document.getElementById('addStudyBtn').click();
        while (body.children.length > rows.length) body.removeChild(body.lastElementChild);
        Array.from(body.children).forEach((tr, i) => {
          const inp = tr.querySelectorAll('input');
          for (let j = 0; j < 3; j++) { inp[j].value = rows[i][j]; inp[j].dispatchEvent(new Event('input', { bubbles: true })); inp[j].dispatchEvent(new Event('change', { bubbles: true })); }
        });
      }, rowsIn);
      await page.evaluate(() => { AppState.results = null; });
      await page.click('#runAnalysisBtn');
      await page.waitForFunction(() => AppState.results && AppState.results.het, null, { timeout: 60_000 });
      return page.evaluate(() => { const R = AppState.results, h = R.het;
        return { k: R.k, tau2: R.tau2, Q: h.Q, df: h.df, I2: h.I2, H2: h.H2, ci: [h.I2_ci.lower, h.I2_ci.upper, h.I2_ci.tau2_lower, h.I2_ci.tau2_upper], theta: R.pooled.theta, se: R.pooled.se,
          text: document.body.innerText }; });
    }
    const table = (damage, drop) => D.map((r, i) => ['S' + (i + 1), String(r[0]), String(+(r[1] * r[1]).toFixed(6))])
      .map((r, i) => (damage && i === 2 ? r.map((x, j) => (j === damage[0] ? damage[1] : x)) : r)).filter((_, i) => !(drop && i === 2));
    const del = await run(table(null, true));
    expect(del.k).toBe(7);
    expect(del.Q).toBeCloseTo(REF7.Q, 8);
    expect(del.H2).toBeCloseTo(REF7.Q / 6, 8);            // H2 = Q/df = 5.0338
    const full = await run(table(null, false));
    expect(full.k).toBe(8);
    for (const damage of [[1, ''], [2, ''], [2, '0'], [2, '-0.64']]) {
      const got = await run(table(damage, false));
      for (const key of ['k', 'tau2', 'Q', 'df', 'I2', 'H2', 'theta', 'se']) expect(got[key], `${key} with ${JSON.stringify(damage)}`).toBe(del[key]);
      expect(got.ci).toEqual(del.ci);
      // Truthcert1 names the row it left out; the Pairwiseai bundle leaves it out without a message (see LANE_A.md)
      if (says) expect(got.text).toMatch(/1 of 8 rows left out: S3/);
    }
  });
}
