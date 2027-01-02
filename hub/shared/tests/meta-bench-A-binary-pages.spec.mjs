// Bench: the faults registered for R package meta (r-package-bug-registers/meta_register.csv, written for meta 9.0-0),
// lane A, checked in the served pages.
//   rows 9, 10    leave-one-out and cumulative refits must be fresh fits of the retained studies
//   rows 83, 100  influence displays: study labels and rows must stay aligned with the fitted studies when some
//                 are left out; a Baujat plot and an exclusion re-pool must be of the studies they say
//   row 104       one table with a zero cell: no pooled line built from a second, different standard error
//   row 107       choosing another estimator after a first fit must give the fresh fit of that estimator
// Pages: influence, heterogeneity, forest-plot, cumulative-subgroup, workbench, gosh, mh-peto.
// References: FRESH metafor 4.8-0 fits (R 4.5.1 in webR; control threshold = tol = 1e-12) of every leave-one-out
// and cumulative subset of 18 seeded effect-size sets (k = 1..12, some with equal effects or one tiny SE):
// fixtures/meta-bench-A-binary-effects.json and -misc.json, made by unit/meta-bench-A-binary.R (MB_PART=effects, misc).
// What a pass means: the pages do not show these specific faults on the tested inputs.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/meta-bench-A-binary-${n}.json`, import.meta.url), 'utf8'));
const eff = fx('effects'), misc = fx('misc');
const near = (a, b, tol, what) => expect(typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`).toBe(true);
const LES = (s) => s.yi.map((y, i) => `S${i + 1}, ${y}, ${s.sei[i]}`).join('\n');   // label, estimate, SE
const ESL = (s) => s.yi.map((y, i) => `${y}, ${s.sei[i]}, S${i + 1}`).join('\n');   // estimate, SE, label

test('influence: full fit, every leave-one-out row, Baujat points and every single-study exclusion equal fresh metafor REML fits', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/influence/index.html'); await page.waitForFunction(() => window.AlmMaCore && window.__almInfluenceSetExcluded);
  let nLoo = 0, nEx = 0;
  for (const s of eff.sets) {
    const k = s.yi.length, tag = 'set ' + s.id;
    await page.fill('#src', ESL(s)); await page.click('#btn-run');
    const r = await page.evaluate(() => ({ full: window._almLastInfluence(), diag: window._almLastDiag(), bj: window.__almBaujat, err: document.getElementById('input-error').textContent }));
    if (k < 3) { expect(r.err, tag).toMatch(/At least 3 studies are needed/); continue; }
    near(r.full.mu, s.ref.full.REML.b, 1e-7, tag + ' estimate'); near(r.full.seMu, s.ref.full.REML.se, 1e-7, tag + ' SE'); near(r.full.tau2, s.ref.full.REML.tau2, 1e-7, tag + ' tau2');
    expect(r.diag.length, tag).toBe(k);
    r.diag.forEach((d, i) => { const R = s.ref['loo' + (i + 1)].REML, t = `${tag} without study ${i + 1}`; if (R.err) return;
      near(d.loo_mu, R.b, 1e-7, t + ' estimate'); near(d.loo_tau2, R.tau2, 1e-7, t + ' tau2'); near(d.loo_Q, R.QE, 1e-8, t + ' Q'); near(d.loo_I2, R.I2, 1e-5, t + ' I2'); nLoo++; });
    if (!s.baujatREML.err) r.bj.x.forEach((x, i) => { near(x, s.baujatREML.x[i], 1e-6, tag + ' Baujat x ' + (i + 1)); near(r.bj.y[i], s.baujatREML.y[i], 1e-6, tag + ' Baujat y ' + (i + 1)); });
    if (k < 4) continue;
    for (let i = 0; i < k; i++) {
      const e = await page.evaluate((i) => { window.__almInfluenceSetExcluded([i]); return window._almLastExclusion(); }, i), R = s.ref['loo' + (i + 1)].REML, t = `${tag} excluding study ${i + 1}`;
      expect(e.kept.k, t).toBe(k - 1); near(e.kept.mu, R.b, 1e-7, t + ' estimate'); near(e.kept.seMu, R.se, 1e-7, t + ' SE'); near(e.kept.tau2, R.tau2, 1e-7, t + ' tau2'); nEx++;
    }
    // Indices that name no study, repeats and fractions select nothing extra.
    const odd = await page.evaluate((k) => { window.__almInfluenceSetExcluded([k, -1, 0.5, 0, 0, 99]); return window._almLastExclusion(); }, k);
    expect(odd.kept.k, tag + ' odd indices').toBe(k - 1); near(odd.kept.mu, s.ref.loo1.REML.b, 1e-7, tag + ' odd indices estimate');
    await page.evaluate(() => window.__almInfluenceSetExcluded([]));
  }
  expect(nLoo).toBeGreaterThan(90); expect(nEx).toBeGreaterThan(90);
});

test('heterogeneity: REML summary, leave-one-out rows and Baujat points equal fresh metafor fits', async ({ page }) => {
  await page.goto('/heterogeneity/index.html'); await page.waitForFunction(() => window.__almHetCompute);
  let n = 0;
  for (const s of eff.sets) {
    const k = s.yi.length, tag = 'set ' + s.id;
    const h = await page.evaluate((t) => { try { return window.__almHetCompute(t, 'reml'); } catch (e) { return { error: e.message }; } }, LES(s));
    if (k < 2) { expect(!h || !h.sum, tag + ': one study is not summarised').toBe(true); continue; }
    near(h.sum.mu, s.ref.full.REML.b, 1e-7, tag + ' estimate'); near(h.sum.tau2, s.ref.full.REML.tau2, 1e-7, tag + ' tau2');
    (h.loo || []).forEach((l, i) => { const R = s.ref['loo' + (i + 1)].REML, t = `${tag} without study ${i + 1}`; if (R.err) return;
      expect(l.k, t).toBe(R.k); near(l.mu, R.b, 1e-7, t + ' estimate'); near(l.se, R.se, 1e-7, t + ' SE'); near(l.tau2, R.tau2, 1e-7, t + ' tau2'); n++; });
    if (!s.baujatREML.err && h.baujat) h.baujat.forEach((p, i) => { near(p.x, s.baujatREML.x[i], 1e-6, tag + ' Baujat x'); near(p.y, s.baujatREML.y[i], 1e-6, tag + ' Baujat y'); });
  }
  expect(n).toBeGreaterThan(90);
});

test('forest-plot: clicking a study out gives the fresh fit of the others, and clicking it back restores the full fit', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/forest-plot/index.html'); await page.waitForFunction(() => window.__almLOO);
  let n = 0;
  for (const s of eff.sets) {
    const k = s.yi.length, tag = 'set ' + s.id; if (k < 3) continue;
    await page.fill('#f-data', LES(s));
    await expect.poll(() => page.evaluate(() => { const r = window._almLastRE(); return r ? r.mu : null; })).toBeCloseTo(s.ref.full.PMadhoc.b, 6);
    const re = await page.evaluate(() => window._almLastRE());
    near(re.lo, s.ref.full.PMadhoc.lb, 1e-7, tag + ' lower'); near(re.tau2, s.ref.full.PM.tau2, 1e-7, tag + ' tau2');
    if (!(await page.evaluate(() => window.__almLOO().open))) await page.click('#btn-loo');
    const rows = page.locator('#loo-host tbody tr.study'); await expect(rows).toHaveCount(k);
    for (const i of [0, k - 1]) {
      const R = s.ref['loo' + (i + 1)].PMadhoc;
      // el.click(): this test is about the numbers, and its 72 mouse clicks stall in WebKit on CI (see the note in
      // playwright.three-browsers.config.mjs). Real mouse and key presses on these rows: codex-bughunt-agy-forest-loo-keyboard.spec.mjs.
      await rows.nth(i).evaluate((el) => el.click()); await expect.poll(() => page.evaluate(() => window.__almLOO().keptK)).toBe(k - 1);
      near(await page.evaluate(() => window.__almLOO().currentMu), R.b, 1e-7, `${tag} without study ${i + 1}`); n++;
      await rows.nth(i).evaluate((el) => el.click()); await expect.poll(() => page.evaluate(() => window.__almLOO().keptK)).toBe(k);
      near(await page.evaluate(() => window.__almLOO().currentMu), s.ref.full.PMadhoc.b, 1e-7, `${tag} study ${i + 1} restored`);
    }
  }
  expect(n).toBeGreaterThan(25);
});

test('cumulative-subgroup and workbench: each cumulative step is a fresh fit and the last step is the full analysis', async ({ page }) => {
  await page.goto('/cumulative-subgroup/index.html'); await page.waitForFunction(() => window.__almCumSubValidationRun);
  let n = 0;
  for (const s of eff.sets) {
    const k = s.yi.length, tag = 'set ' + s.id; if (k < 2) continue;
    await page.fill('#f-data', LES(s));
    await expect.poll(() => page.evaluate(() => { const c = window._almLastCumSub(); return c && c.series ? c.series.length : 0; })).toBe(k);
    await expect.poll(() => page.evaluate(() => window._almLastCumSub().mu_final)).toBeCloseTo(s.ref.full.PM.b, 6);
    const c = await page.evaluate(() => window._almLastCumSub());
    c.series.forEach((st, i) => { const R = s.ref['cum' + (i + 1)].PM, t = `${tag} step ${i + 1}`; if (R.err) return; near(st.mu, R.b, 1e-7, t + ' estimate'); near(st.se, R.se, 1e-7, t + ' SE'); near(st.tau2, R.tau2, 1e-7, t + ' tau2'); n++; });
    const last = c.series[k - 1]; expect([last.mu, last.se], tag + ': last step is the full analysis').toEqual([c.mu_final, c.se_final]);
  }
  expect(n).toBeGreaterThan(90);
  await page.goto('/workbench/index.html'); await page.waitForFunction(() => window.__almWorkbench);
  for (const s of eff.sets) { if (s.yi.length < 2) continue;
    const w = await page.evaluate((s) => window.__almWorkbench(s.yi.map((y, i) => ({ label: 'S' + i, est: y, se: s.sei[i] }))), s), R = s.ref.full.PM, tag = 'workbench set ' + s.id;
    near(w.mu, R.b, 1e-7, tag + ' estimate'); near(w.se, R.se, 1e-7, tag + ' SE'); near(w.tau2, R.tau2, 1e-7, tag + ' tau2'); }
});

test('gosh: the random-effects fit of every leave-one-out subset equals a fresh metafor DL fit of that subset', async ({ page }) => {
  await page.goto('/gosh/index.html'); await page.waitForFunction(() => window.__almGoshParityFit);
  let n = 0;
  for (const s of eff.sets) {
    const k = s.yi.length; if (k < 3) continue;
    const fits = await page.evaluate((t) => { const p = window.__almGoshParse(t), rows = p.rows || p;
      return { k: rows.length, full: window.__almGoshParityFit(rows, 'RE'), loo: rows.map((_, i) => window.__almGoshParityFit(rows.filter((_, j) => j !== i), 'RE')) }; }, ESL(s));
    expect(fits.k).toBe(k);
    const one = (f, R, t) => { if (R.err) return; expect(f.k, t).toBe(R.k); near(f.mu, R.b, 1e-8, t + ' estimate'); near(f.se, R.se, 1e-8, t + ' SE'); near(f.tau2, R.tau2, 1e-8, t + ' tau2'); near(f.Q, R.QE, 1e-9, t + ' Q'); n++; };
    one(fits.full, s.ref.full.DL, `set ${s.id}`); fits.loo.forEach((f, i) => one(f, s.ref['loo' + (i + 1)].DL, `set ${s.id} without study ${i + 1}`));
  }
  expect(n).toBeGreaterThan(100);
});

test('mh-peto in the page: one zero-cell table is not pooled (row 104); DL chosen after REML is the fresh DL fit (row 107)', async ({ page }) => {
  await page.goto('/mh-peto/index.html'); await page.waitForFunction(() => window.__mhPetoLoo && window.AlmMhRandom);
  const panel = () => page.evaluate(() => document.getElementById('mhre-status').textContent + ' || ' + document.getElementById('mhre-body').innerText);
  await page.fill('#src', 'S1, 0, 20, 3, 20'); await page.selectOption('#mhre-sm', 'RR'); await page.click('#mhre-run');
  await expect.poll(panel).toMatch(/at least two/i);
  expect(await page.evaluate(() => document.getElementById('mhre-body').querySelectorAll('tr').length), 'no pooled row for one table').toBe(0);
  const d = misc.row107;
  await page.fill('#src', d.e1.map((_, i) => `T${i + 1}, ${d.e1[i]}, ${d.n1[i]}, ${d.e2[i]}, ${d.n2[i]}`).join('\n')); await page.selectOption('#mhre-sm', 'OR');
  const seen = {};
  for (const t of ['REML', 'DL', 'REML', 'DL']) {
    await page.selectOption('#mhre-tau', t); await page.click('#mhre-run'); await expect.poll(panel).toContain('τ² ' + t + ',');
    const txt = await panel(); (seen[t] ||= []).push(txt);
  }
  expect(seen.DL[0], 'DL after REML twice gives the same panel').toBe(seen.DL[1]); expect(seen.REML[0]).toBe(seen.REML[1]);
  const fit = await page.evaluate((d) => window.AlmMhRandom.fit(d.e1.map((_, i) => ({ e1: d.e1[i], n1: d.n1[i], e2: d.e2[i], n2: d.n2[i] })), { sm: 'OR', method: 'DL', ci: 'classic' }), d);
  near(fit.tau2, d.fresh.tau2, 1e-9, 'DL tau2 = fresh metabin'); expect(Math.abs(fit.tau2 - d.update.tau2)).toBeGreaterThan(0.01);
  expect(seen.DL[0]).toContain(fit.tau2.toFixed(3));
});
