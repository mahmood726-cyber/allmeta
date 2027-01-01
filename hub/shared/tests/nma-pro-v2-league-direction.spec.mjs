/**
 * nma-pro-v2-league-direction.spec.mjs — league table, heatmap and caterpillar plot on NMA Pro.
 * Their intervals must equal the effects table (t distribution under Hartung-Knapp), and green must mean
 * "better" also when higher is better (smoking cessation).
 */
import { test, expect } from '@playwright/test';
const PAGE = '/nma-pro-v2/nma-pro-v8.0.html';
const GREEN = '#10b981', RED = '#ef4444';
for (const [name, dir] of [['smoking', 'higher'], ['thrombolytics', 'lower'], ['painkillers', 'lower']]) {
  test(`${name}: one interval per comparison, and green is better (${dir} is better)`, async ({ page }) => {
    await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof Plotly !== 'undefined' && !!window.AppState);
    await page.evaluate(n => BenchmarkDatasets.loadDataset(n), name);
    await page.locator('#runAnalysisBtn').click();
    await page.waitForFunction(() => !!AppState.results && document.getElementById('comparisonHeatmapPlot').data && document.getElementById('caterpillarPlotContainer').data);
    const got = await page.evaluate(() => {
      const r = AppState.results, ref = r.treatments.indexOf(r.reference), ratio = ['OR', 'RR', 'HR'].includes(AppState.effectMeasure), g = v => ratio ? Math.exp(v) : v;
      const heat = document.getElementById('comparisonHeatmapPlot').data[0], cat = document.getElementById('caterpillarPlotContainer').data[0];
      let gap = 0; const text = [];
      r.treatments.forEach((t, i) => { if (i === ref) return; const e = r.effects.effects[t], c = r.leagueTable.table[i][ref];
        gap = Math.max(gap, Math.abs(e.ci_lower - c.ci_lower), Math.abs(e.ci_upper - c.ci_upper));
        text.push([heat.text[i][ref], g(e.estimate).toFixed(2) + ' (' + g(e.ci_lower).toFixed(2) + ', ' + g(e.ci_upper).toFixed(2) + ')']); });
      const best = AppState.ranking[0].treatment, last = AppState.ranking[AppState.ranking.length - 1].treatment, cell = r.leagueTable.table[r.treatments.indexOf(best)][r.treatments.indexOf(last)];
      return { dir: AppState.direction, correction: r.effects.correctionMethod, gap, text, better: cell.benefit, up: heat.colorscale[2][1], ref: r.reference, colours: cat.y.map((t, k) => [r.effects.effects[t].estimate, cat.marker.color[k]]) };
    });
    expect(got.dir).toBe(dir); expect(got.correction).toBe('hksj'); expect(got.gap).toBeLessThan(1e-12);
    for (const [a, b] of got.text) expect(a).toBe(b);
    expect(got.better).toBe(true); // the top-ranked treatment against the last one
    expect(got.up).toBe(dir === 'higher' ? '#22c55e' : '#ef4444');
    for (const [est, colour] of got.colours) expect(colour).toBe((dir === 'higher' ? est > 0 : est < 0) ? GREEN : RED);
  });
}
