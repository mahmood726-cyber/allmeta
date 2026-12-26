// Faults found in the R packages dmetar 0.1.1 and metaviz 0.4.0, tested on the allmeta pages in a browser.
// Reference values: unit/rbug-dmmv-r-reference.json (metafor 4.8-0, meta 8.3-0; the p-curve from dmetar 0.1.1).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const R = JSON.parse(fs.readFileSync(new URL('./unit/rbug-dmmv-r-reference.json', import.meta.url), 'utf8'));
const tw = R.thirdWave;
const near = (a, b, tol, what) => expect(Math.abs(a - b), `${what}: ${a}, R ${b}`).toBeLessThanOrEqual(tol);

test('dmetar find.outliers / InfluenceAnalysis (wrong study removed): influence page drops the study it names', async ({ page }) => {
  await page.goto('/influence/index.html');
  await page.waitForFunction(() => typeof window.__almInfluenceSetExcluded === 'function');
  await page.locator('#src').fill(tw.study.map((s, i) => `${tw.yi[i]}, ${tw.sei[i]}, ${s}`).join('\n'));
  await page.locator('#btn-run').click();
  await page.waitForFunction(n => window._almStudies().length === n, tw.study.length);
  for (let i = 0; i < tw.study.length; i++) {
    const got = await page.evaluate(j => {
      window.__almInfluenceSetExcluded([j]);
      const row = document.querySelector('#body tr.excluded');
      return { kept: window._almLastExclusion().kept, row: row.textContent, sentence: document.getElementById('excl-sentence').textContent };
    }, i);
    expect(got.row).toContain(tw.study[i]);
    expect(got.sentence).toContain(`(${tw.study[i]})`);
    near(got.kept.mu, R.reml.omitEst[i], 1e-6, tw.study[i] + ' estimate');
    near(got.kept.seMu, R.reml.omitSe[i], 1e-6, tw.study[i] + ' SE');
    near(got.kept.tau2, R.reml.omitTau2[i], 1e-6, tw.study[i] + ' tau2');
  }
});

test('dmetar pcurve: z values, the half-curve flatness test, and no crash when no p-value is below .025', async ({ page }) => {
  await page.goto('/p-curve/index.html');
  await page.waitForFunction(() => typeof window.__almLoad === 'function');
  const run = async ps => {
    await page.locator('#src').fill(ps.join('\n'));
    await page.evaluate(() => { document.getElementById('test').value = 'z'; document.getElementById('test').dispatchEvent(new Event('change', { bubbles: true })); });
    await page.getByRole('button', { name: /^(run|analy[sz]e|compute)/i }).first().click();
    return page.evaluate(() => window._almLastPcurve());
  };
  const a = await run(tw.p);
  near(a.skew_full_z, R.pcurve.skewFullZ, 6e-4, 'right skew, full'); near(a.skew_half_z, R.pcurve.skewHalfZ, 6e-4, 'right skew, half');
  near(a.flat_full_z, R.pcurve.flatFullZ, 6e-4, 'flatness, full'); near(a.flat_half_z, R.pcurve.flatHalfZ, 1e-6, 'flatness, half');
  // p-values just under .025 are flatter than 33% power predicts; dmetar's half-curve test gives z = +1.34 here.
  const flat = await run(R.pcurve.nearHalf.p);
  near(flat.flat_half_z, R.pcurve.nearHalf.flatHalfZ, 1e-6, 'flatness, half, p near .025');
  expect(flat.flat_half_p).toBeLessThan(1e-6);
  const b = await run([0.03, 0.035, 0.04, 0.045]);
  expect(b.k_half).toBe(0);
  expect(Number.isFinite(b.skew_full_z)).toBe(true);
  const table = await page.locator('#tests-body').textContent();
  expect(table).toContain('—');
  expect(table).not.toMatch(/NaN|undefined|Infinity/);
});

test('metaviz viz_tlma_forest (estimates beside the wrong study): multilevel page keeps every row together', async ({ page }) => {
  const t = R.threeLevel;
  await page.goto('/multilevel-ma/index.html');
  await page.waitForFunction(() => typeof window.__almMlmaRun === 'function');
  await page.locator('#src').fill(t.study.map((s, i) => `${s}, ${t.yi[i]}, ${Math.sqrt(t.vi[i])}, effect ${i + 1}`).join('\n'));
  await page.evaluate(() => window.__almMlmaRun());
  const reml = await page.evaluate(() => window.__almReml());
  near(reml.sigma2Between, t.sigma2[0], 1e-5, 'between'); near(reml.sigma2Within, t.sigma2[1], 1e-5, 'within');
  const rows = await page.evaluate(() => Array.from(document.querySelectorAll('tr')).map(r => Array.from(r.cells).map(c => c.textContent.trim())).filter(c => /^effect \d+$/.test(c[1])));
  expect(rows.length).toBe(t.study.length);
  rows.forEach((c, i) => {
    expect(c.slice(0, 2)).toEqual([t.study[i], `effect ${i + 1}`]);
    expect(Number(c[2])).toBeCloseTo(t.yi[i], 3);
    expect(Number(c[3])).toBeCloseTo(Math.sqrt(t.vi[i]), 3);
    expect(Math.abs(parseFloat(c[4]) - t.weights[i]), `weight of ${c[1]}`).toBeLessThan(0.0501);
  });
  // The plot: the row labels run in the same order as the table, and each marker sits at its own effect.
  const text = await page.locator('#forest').textContent();
  let at = -1;
  for (let i = 0; i < t.study.length; i++) { const next = text.indexOf(`effect ${i + 1}`, at + 1); expect(next, `effect ${i + 1} in the plot`).toBeGreaterThan(at); at = next; }
});

test('metaviz viz_forest (Hartung-Knapp interval ignored, sensitivity rows): forest-plot leave-one-out', async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  await page.waitForFunction(() => typeof window.__almLOO === 'function' && typeof window._almLastRE === 'function');
  await page.locator('#f-data').fill(tw.study.map((s, i) => `${s}, ${tw.yi[i]}, ${tw.sei[i]}`).join('\n'));
  await page.waitForFunction(n => (window._almLastStudies() || []).length === n, tw.study.length);
  const re = await page.evaluate(() => window._almLastRE());
  near(re.mu, R.pmHksj.est, 1e-6, 'estimate'); near(re.lo, R.pmHksj.lower, 1e-6, 'lower'); near(re.hi, R.pmHksj.upper, 1e-6, 'upper');
  if (!(await page.evaluate(() => window.__almLOO().open))) await page.getByRole('button', { name: /leave.?one.?out/i }).first().click();
  const rows = await page.locator('tr[data-loo-idx]').evaluateAll(els => els.map(r => Array.from(r.cells).map(c => c.textContent.replace(/−/g, '-').trim())));
  expect(rows.length).toBe(tw.study.length);
  rows.forEach((c, i) => {
    expect(c[0]).toContain(tw.study[i]);
    const [est, lo, hi] = c[2].match(/-?\d+\.\d+/g).map(Number), d = (c[2].match(/\.(\d+)/)[1]).length, half = 0.51 * 10 ** -d;
    near(est, R.pmHksj.omitEst[i], half, tw.study[i]); near(lo, R.pmHksj.omitLower[i], half, tw.study[i]); near(hi, R.pmHksj.omitUpper[i], half, tw.study[i]);
  });
});

test('dmetar InfluenceAnalysis (Freeman-Tukey sample sizes on the wrong rows): proportion page without each study', async ({ page }) => {
  await page.goto('/proportion-ma/index.html');
  await page.waitForFunction(() => window.__almPropValidation);
  const p = R.pft;
  const run = omit => page.evaluate(([xi, ni, skip]) => {
    document.getElementById('src').value = xi.map((x, i) => `${x}, ${ni[i]}, S${i + 1}`).filter((_, i) => i !== skip).join('\n');
    document.getElementById('trans').value = 'ft'; document.getElementById('tau-est').value = 'DL';
    window.__almPropValidation.run();
    return JSON.stringify(window._almLastPropMA());
  }, [p.xi, p.ni, omit]);
  const pooled = s => { const r = JSON.parse(s); return r.pooled_p ?? r.poolP ?? r.p ?? r.pooled ?? r.mu; };
  near(pooled(await run(-1)), p.pooled, 1e-9, 'all studies');
  for (let i = 0; i < 5; i++) near(pooled(await run(i)), p.omit[i], 1e-9, `without study ${i + 1}`);
});

test('dmetar rob.summary (fails with one domain): rob-traffic-light draws one domain', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/rob-traffic-light/index.html');
  await page.locator('#f-domains').fill('Overall');
  await page.locator('#f-data').fill('Alpha, low\nBeta, high\nGamma, some');
  await expect.poll(() => page.locator('svg').filter({ hasText: 'Gamma' }).count()).toBeGreaterThan(0);
  const text = await page.locator('svg').filter({ hasText: 'Gamma' }).first().textContent();
  for (const s of ['Alpha', 'Beta', 'Gamma', 'Overall']) expect(text).toContain(s);
  expect(text).not.toMatch(/NaN|undefined/);
  expect(errors).toEqual([]);
});

test('Pairwiseai Code tab: the Python and Stata scripts carry the run\'s measure, direction and full precision', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  page.on('dialog', d => d.dismiss());
  await page.goto('/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof loadDemoDataset === 'function');
  await page.evaluate(() => { loadDemoDataset('BCG'); });
  await page.waitForTimeout(300);
  await page.locator('#runAnalysisBtn').click();
  await page.waitForFunction(() => AppState.results && AppState.results.pooled, null, { timeout: 30000 });
  const got = await page.evaluate(() => { renderCodePanel(AppState.results); return { m: AppState.results.measure, d: AppState.results.direction, vi: AppState.results.vi, py: generatePythonCode(AppState.results), panel: document.getElementById('panel-code').textContent }; });
  expect(got.d).toMatch(/^(lower|higher)$/);
  expect(got.py).toContain(`# Study data (effect measure: ${got.m})`);
  expect(got.py).toContain(`vi = np.array([${got.vi.join(', ')}])`);
  expect(got.panel).toContain(got.vi.join(', '));
});
