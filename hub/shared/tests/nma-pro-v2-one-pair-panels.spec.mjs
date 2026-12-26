// NMA Pro: C-STREAM, the conformal interval and CV-I2 pool all rows into one mean. Over a network that mixed different
// comparisons, and the result changed when a row was typed the other way round.
import { test, expect } from '@playwright/test';

const network = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 11, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
  ['s5', 'A', 10, 90, 'B', 9, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112],
  ['s9', 'P', 22, 140, 'A', 15, 138], ['s10', 'P', 25, 160, 'B', 16, 162]];
const pair = [[12, 100, 8, 100], [20, 150, 11, 148], [15, 120, 9, 118], [30, 200, 14, 205], [10, 90, 9, 95], [18, 130, 16, 128]]
  .map((r, i) => ['s' + (i + 1), 'P', r[0], r[1], 'A', r[2], r[3]]);

test('the panels run for one comparison only, and do not depend on the arm order', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const run = (rows, extra = {}) => page.evaluate(async ([rows, extra]) => {
    const studies = rows.map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low', ...extra }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', direction: 'lower', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
    await runCSTREAM();
    const t = id => document.getElementById(id).innerText;
    return { cstream: t('cstreamResults'), conformal: t('conformalResults'), cvi2: t('cvI2Results') };
  }, [rows, extra]);

  const ages = { meanAge: 60, propMale: 0.5 };
  const net = await run(network, ages);
  for (const t of Object.values(net)) {
    expect(t).toContain('every study must compare the same two treatments');
    expect(t).not.toMatch(/\d\.\d/);
  }

  // R 4.5.1, metafor: rma(ai, bi, ci, di, measure = "OR", method = "EE") on the six P-A trials: OR 0.6052 (tau2 = 0)
  const one = await run(pair, ages);
  const flipped = await run(pair.map((r, i) => i % 2 ? [r[0], r[4], r[5], r[6], r[1], r[2], r[3]] : r), ages);
  expect(one.conformal).toContain('0.605');
  expect(one.conformal).toContain('A vs P');
  expect(one.conformal).toContain('at most 86%');       // 6 / 7
  expect(flipped).toEqual(one);

  // no age and no sex in the data: 60 years and 50% men are not assumed
  const bare = await run(pair);
  expect(bare.cstream).toContain('No study has a mean age');
  expect((await run(pair, { meanAge: 50 })).cstream).toContain('No study has a proportion male, so it is not used');
});

test('C-STREAM: a proportion male of 0 is all women, not a missing value', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const run = (propMale, target) => page.evaluate(async ([rows, propMale, target]) => {
    const studies = rows.map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low', meanAge: 65, propMale }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', direction: 'lower', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
    document.getElementById('targetMale').value = target;
    await runCSTREAM();
    return { w: AppState.cstreamResults.transportWeights[0], g: AppState.cstreamResults.generalizabilityIndex };
  }, [pair, propMale, target]);
  // the page's own weight exp(-2 |difference|), age equal: women only against a target of half men exp(-1) = 0.368 (was 1, a perfect match)
  const women = await run(0, '0.5');
  expect(women.w).toBeCloseTo(Math.exp(-1), 10);
  expect(women.g).toBeCloseTo(1 - Math.sqrt(0.25 * 100 / 2) / 50, 10);
  expect(women.g).toBeCloseTo((await run(1, '0.5')).g, 10);
  // a target of 0% men is used as typed (was replaced by 50%)
  expect((await run(0, '0')).w).toBeCloseTo(1, 10);
  expect((await run(0.5, '0')).w).toBeCloseTo(Math.exp(-1), 10);
});
