// NMA Pro, Advanced tab: survival models do not invent the survival data they need.
import { test, expect } from '@playwright/test';

test('survival panels say what is missing instead of showing a result', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const run = m => page.evaluate(async m => { await runAdvancedMethod(m); return document.getElementById('advancedResultsContainer').innerText; }, m);

  await page.evaluate(() => { BenchmarkDatasets.loadDataset('smoking'); return runAnalysis(); });   // event counts, OR
  // no table can hold the censoring data this method needs, so the page does not offer it
  await expect(page.locator('#runCensorAdjBtn')).toHaveCount(0);
  await expect(page.locator('#panel-advanced')).not.toContainText('Censoring-Adjusted');
  for (const m of ['multistate', 'fp']) {
    const t = await run(m);
    expect(t, m).toContain('Not calculated');
    expect(t, m).not.toMatch(/\d\.\d{3}/);
  }
  await page.evaluate(() => { BenchmarkDatasets.loadDataset('painkillers'); return runAnalysis(); });   // means, no events
  expect(await run('ipdcox')).toContain('Need at least 2 studies with event counts');

  // with the medians of every arm: rate = ln 2 / median, 0.0693 at 10 months and 0.0462 at 15 months
  const t = await page.evaluate(() => MultiStateNMA.analyze([1, 2, 3].map(i => ({ name: 'S' + i, treatment1: 'A', treatment2: 'B',
    medianPFS1: 10, medianOS1: 20, medianPFS2: 15, medianOS2: 30 }))).transitions);
  expect(t.map(x => [x.treatment, x.monthlyRate])).toEqual([['A', 0.0693], ['B', 0.0462]]);
  const one = await page.evaluate(() => FractionalPolynomialNMA.analyze([1, 2, 3].map(i => ({ name: 'S' + i, treatment1: 'A', treatment2: 'B', logHR: -0.2 - i / 100, seLogHR: 0.1, time: 12 })), {}).nonPHTest.interpretation);
  expect(one).toContain('cannot be checked');
});

test('hazard-ratio panels do not fill a missing standard error, time or count', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof FractionalPolynomialNMA !== 'undefined' && typeof IPDCoxNMA !== 'undefined');
  const got = await page.evaluate(() => {
    const row = (i, x) => ({ name: 'S' + i, treatment1: 'A', treatment2: 'B', ...x });
    const fp = (rows, em) => FractionalPolynomialNMA.analyze(rows.map((x, i) => row(i, x)), { effectMeasure: em || 'OR' });
    const counts = [[10, 100, 20, 100], [12, 90, 22, 95], [9, 80, 15, 85]].map(([events1, n1, events2, n2]) => ({ events1, n1, events2, n2, yi: '', se: '', vi: '' }));
    const timed = [[-0.2, 30], [-0.9], [-0.25, 30], [-0.85], [-0.22, 30], [-0.21, 30]].map(([logHR, time]) => ({ logHR, seLogHR: 0.1, time }));
    const ok = (r) => ({ applicable: r.applicable, error: r.error, notes: (r.notes || []).join(' '), nonPH: r.nonPHTest.interpretation, n: r.observations });
    return {
      counts: ok(fp(counts, 'HR')), blank: ok(fp([1, 2, 3].map(() => ({ logHR: null, HR: '', seLogHR: 0.1 })))),
      noSE: ok(fp([-0.2, -0.9, -0.25].map(logHR => ({ logHR, time: 12 })))), timed: ok(fp(timed)),
      entered: ok(fp([-0.2, -0.3, -0.25].map(yi => ({ yi, se: 0.2 })), 'HR')),
      cox: IPDCoxNMA.buildPseudoContrasts([...counts, { events1: null, n1: 50, events2: null, n2: 60 }].map((x, i) => row(i, x))).contrasts.length,
    };
  });
  for (const k of ['counts', 'blank', 'noSE']) expect(got[k].error, k).toContain('Not calculated');   // had HR 1.97 (an odds ratio), 1.00 and 1.57
  expect(got.timed.n).toBe(4);
  expect(got.timed.nonPH).toContain('cannot be checked');     // "Non-proportional hazards detected" came from two assumed times
  expect(got.timed.notes).toContain('2 hazard ratio(s) without a follow-up time were left out');
  expect(got.entered.applicable).toBe(true);
  expect(got.entered.notes).toContain('taken at 12 months');
  expect(got.cox).toBe(3);                                    // null counts were zero events
});
