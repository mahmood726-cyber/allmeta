import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Like the existing run-settings spec, pending controls do not rerun a completed analysis.
// All result exports must identify that completed run. HKSJ keeps max(1, Q/(k-1)).
import { FLOOR, open, run, download, json, csv, views } from './_truthcert1-selected-ci.mjs';

const reference = JSON.parse(readFileSync(new URL('fixtures/truthcert1-selected-ci.json', import.meta.url), 'utf8'));

for (const hk of [false, true]) {
  test(`pending HKSJ=${!hk} exports the completed HKSJ=${hk} run`, async ({ page }) => {
    await open(page);
    const result = await run(page, hk);
    const before = await json(page), shown = await views(page), rows = await csv(page);
    await page.locator('[data-tab="data"]').click();
    await page.locator('#hksjCheckbox').setChecked(!hk);
    await page.locator('#tau2MethodSelect').selectOption('DL');
    const after = await json(page);
    expect(after.settings.hksj).toBe(hk);
    expect(after.settings.tau2Method).toBe('REML');
    expect(after.settings).toEqual(before.settings);
    expect(after.results).toEqual(before.results);
    expect(after.studies).toEqual(before.studies);
    expect(await csv(page)).toBe(rows);
    expect(await views(page)).toEqual(shown);
    expect(shown.code).toContain(`test="${hk ? 'adhoc' : 'z'}"`);
    const selected = result.hksj || result.pooled;
    expect(after.results.pooled.ci_lower).toBe(selected.ci_lower);
    expect(after.results.pooled.ci_upper).toBe(selected.ci_upper);
    const pooled = shown.forest.find(t => t.name === 'Pooled');
    expect(pooled.x[0] - pooled.error_x.arrayminus[0]).toBeCloseTo(Math.exp(selected.ci_lower), 12);
    expect(pooled.x[0] + pooled.error_x.array[0]).toBeCloseTo(Math.exp(selected.ci_upper), 12);
    for (const v of [selected.ci_lower, selected.ci_upper]) {
      expect(shown.headline).toContain(Math.exp(v).toFixed(3));
      expect(shown.results).toContain(Math.exp(v).toFixed(2));
    }
    const report = await download(page, () => downloadFullReport('txt'));
    expect(report).toContain(shown.methods);
    if (hk) {
      expect(shown.headline).toContain(FLOOR);
      expect(report).toContain(FLOOR);
      expect(after.results.hartung_knapp.description).toContain(FLOOR);
    } else expect(shown.methods).toContain('Wald-type method');
    // Pending nested options and edited input rows must not relabel the completed result either.
    await page.evaluate(() => {
      AppState.settings.bayesianPriors.theta_mean = 99;
      document.querySelector('#studyTableBody input').value = 'Pending edit';
    });
    expect((await json(page)).settings).toEqual(before.settings);
    expect((await json(page)).studies).toEqual(before.studies);
  });
}

test('fresh HKSJ preserves the floor and matches stored metafor adhoc', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  const wald = await run(page, false), hk = await run(page, true);
  for (const key of ['pooled', 'studies', 'yi', 'vi', 'tau2', 'tau2_all', 'het', 'pi'])
    expect(hk[key], `${key} is independent of the selected CI`).toEqual(wald[key]);
  const shown = await views(page);
  expect(reference.R).toBe('4.6.0');
  expect(reference.metafor).toBe('5.2.1');
  expect(hk.studies.map(({ name, events_t, n_t, events_c, n_c }) => ({ name, events_t, n_t, events_c, n_c })))
    .toEqual(reference.studies);
  for (const key of ['yi', 'vi']) {
    expect(hk[key]).toHaveLength(reference[key].length);
    hk[key].forEach((value, i) => expect(value).toBeCloseTo(reference[key][i], 12));
  }
  const ref = reference.fits.adhoc;
  expect(ref.q_raw).toBeLessThan(1);
  for (const [key, value] of [['se_hksj', ref.se], ['ci_lower', ref.ci_lower], ['ci_upper', ref.ci_upper], ['p_value', ref.p_value]])
    expect(hk.hksj[key]).toBeCloseTo(value, 6);
  for (const key of ['theta', 'ci_lower', 'ci_upper', 'p_value'])
    expect(wald.pooled[key]).toBeCloseTo(reference.fits.z[key], 6);
  expect(hk.tau2).toBe(ref.tau2);
  expect(hk.hksj.q_hksj).toBe(1);
  expect(hk.hksj.q_bounded).toBe(true);
  expect(shown.code).toContain('test="adhoc"');
  // Guard the executable fit, not the same test name in a descriptive comment.
  expect(shown.code).toMatch(/^res\s*<-\s*rma\(yi,\s*vi,\s*method="REML",\s*test="adhoc",/m);
  for (const key of ['yi', 'vi']) {
    const vector = shown.code.match(new RegExp(`^${key} <- c\\(([^\\n]*)\\)$`, 'm'));
    expect(vector, `exported ${key} vector`).not.toBeNull();
    const values = vector[1].split(',').map(Number);
    expect(values).toHaveLength(reference[key].length);
    values.forEach((value, i) => expect(value).toBeCloseTo(reference[key][i], 12));
  }
  expect(shown.headline).toContain('0.374 – 2.079');
  expect(shown.headline).toContain(FLOOR + '1');
  expect(shown.methods).toContain(FLOOR + '1');
  const saved = await json(page);
  expect(saved.results.hartung_knapp.q_hksj).toBe(1);
  expect(saved.results.hartung_knapp.q_raw).toBeCloseTo(ref.q_raw, 12);
  expect(saved.results.hartung_knapp.description).toContain('floor applied');
  expect(shown.code).toContain(FLOOR);
  for (const length of ['brief', 'standard', 'detailed']) {
    expect(await page.evaluate(length => generateMethodsSection(AppState.results, { length }), length)).toContain(FLOOR);
  }
  console.log('DEMO_1_UNCHANGED', JSON.stringify({
    pooled: hk.pooled, evalue: hk.evalue, waldEvalue: wald.evalue, het: hk.het, pi: hk.pi,
  }));
  const restored = await run(page, false);
  for (const key of ['pooled', 'studies', 'yi', 'vi', 'tau2', 'tau2_all', 'het', 'pi', 'evalue'])
    expect(restored[key]).toEqual(wald[key]);
  expect((await json(page)).settings.hksj).toBe(false);
  expect((await json(page)).results.pooled.ci_method).toBe('Wald');
});

test('q above one is disclosed without changing it; older saved results never borrow pending settings', async ({ page }) => {
  await open(page);
  const bcg = JSON.parse(readFileSync(new URL('unit/truthcert1-r-validation.json', import.meta.url), 'utf8'))
    .cases.find(c => c.name === 'BCG');
  // Full source-backed BCG rows from the existing R archive (the menu's demo is a subset).
  await page.evaluate(bcg => {
    DEMO_DATASETS.__selectedCI = { dataType: 'binary', measure: 'OR', studies: bcg.a.map((a, i) => ({
      name: `BCG row ${i + 1}`, events_t: a, n_t: bcg.n1[i], events_c: bcg.c[i], n_c: bcg.n2[i],
    })) };
    loadDemoDataset('__selectedCI');
  }, bcg);
  const r = await run(page, true);
  expect(r.hksj.q_raw).toBeGreaterThan(1);
  expect(r.hksj.q_hksj).toBe(r.hksj.q_raw);
  const shown = await views(page);
  expect(shown.headline).toContain('floor not applied');
  expect(shown.methods).toContain('floor not applied');
  expect(shown.code).toContain('test="adhoc"');
  const completeCode = await page.evaluate(() => generateRCode(AppState.results, {
    method: pwRunMethod(AppState.results), hksj: !!AppState.results.hksj,
  }));
  expect(completeCode).toContain('test="adhoc"');
  expect(completeCode).toContain(FLOOR);
  const before = await json(page);
  // Emulate a project created before snapshots existed. Only saved facts may be recovered.
  await page.evaluate(() => {
    delete AppState.results.analysisSettings;
    delete AppState.results.inputStudies;
    AppState.settings.hksj = false;
    AppState.settings.tau2Method = 'DL';
    AppState.settings.effectMeasure = 'RR';
  });
  const legacy = await json(page);
  expect(legacy.settings).toMatchObject({ hksj: true, tau2Method: 'REML', effectMeasure: 'OR' });
  expect(legacy.results).toEqual(before.results);
  expect(legacy.studies).toEqual(r.studies);
});
