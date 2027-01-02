// NMA Pro, Advanced tab: share of direct evidence, and the evidence flow panel.
import { test, expect } from '@playwright/test';

test('direct evidence share equals netmeta prop.direct.random; evidence flow has a result', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(() => { BenchmarkDatasets.loadDataset('smoking'); return runAnalysis(); });
  const r = await page.evaluate(async () => {
    const S = IndirectProportionPlot, R = AppState.results, V = FrequentistNMA.fitGLS(R.matrices, R.tau2).vcov;
    await runAdvancedMethod('indirectprop');
    const rows = [...document.querySelectorAll('#advancedResultsContainer tbody tr')].map(tr => [...tr.cells].map(td => td.textContent));
    await runAdvancedMethod('evidenceflow');
    return {
      share: Object.fromEntries(R.treatments.slice(1).map(t => [t, S.directShare(R, t, R.reference, V)])), rows,
      flow: EvidenceFlow.analyze(AppState.contributionMatrix, R), text: document.getElementById('advancedResultsContainer').innerText,
    };
  });
  // R 4.5.1, netmeta 3.4-0: netmeta(pairwise(...), sm = "OR")$prop.direct.random, tau2 = 0
  const ref = { 'Group counselling': 0.4193907553, 'Individual counselling': 0.5311110315, 'Self-help': 0.4792192393 };
  for (const [t, v] of Object.entries(ref)) expect(Math.abs(r.share[t] - v), t).toBeLessThan(1e-6);
  expect(r.rows.find(x => x[0] === 'Self-help').slice(1, 3)).toEqual(['48%', '52%']);       // was 83% direct
  expect(r.text).not.toContain('not available');
  expect(r.flow.applicable).toBe(true);
  const sums = Object.fromEntries(targets(r.flow).map(c => [c, r.flow.flows.filter(f => f.target === c).reduce((s, f) => s + f.contribution, 0)]));
  for (const [c, v] of Object.entries(sums)) expect(Math.abs(v - 1), c).toBeLessThan(0.05);   // flows of 1% or less are not listed
});
function targets(flow) { return [...new Set(flow.flows.map(f => f.target))]; }

test('contribution matrix and evidence flow panels show the netmeta::netcontrib percentages; a refusal is shown', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(() => { BenchmarkDatasets.loadDataset('smoking'); return runAnalysis(); });
  const r = await page.evaluate(async () => {
    const t = document.getElementById('contributionMatrixTable'), cells = [...t.rows].map(tr => [...tr.cells].map(td => td.textContent));
    await runAdvancedMethod('evidenceflow');
    const flow = document.getElementById('advancedResultsContainer').innerText;
    renderContributionMatrix({ applicable: false, reason: 'network is disconnected' });
    return { cells, flow, refused: document.getElementById('contributionMatrixContainer').innerText };
  });
  const cell = (row, col) => r.cells.find(x => x[0] === row)[r.cells[0].indexOf(col)];
  // R 4.5.1, netmeta 3.4-0: netcontrib(net)$random, tau2 = 0. Were 26.5%, 35.8% and 31.3%.
  expect(cell('Group counselling vs No contact', 'Group counselling vs No contact')).toBe('41.9%');
  expect(cell('Individual counselling vs No contact', 'Individual counselling vs No contact')).toBe('53.1%');
  expect(cell('No contact vs Self-help', 'Self-help vs No contact')).toBe('47.9%');
  expect(cell('Individual counselling vs Self-help', 'Self-help vs No contact')).toBe('14.7%');
  expect(r.flow).toContain('2 estimate(s) get less than half');
  expect(r.refused).toContain('network is disconnected');
});
