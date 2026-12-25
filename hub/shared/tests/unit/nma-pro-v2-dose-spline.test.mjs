// The "Cubic Spline" choice of the dose-response tab fits nothing: analyze() only took quantiles of the doses, yet
// reported "Restricted cubic spline model". It must say that no spline is fitted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../nma-pro-v2/nma-pro-v8.0.html', import.meta.url), 'utf8');
const start = html.indexOf('const DoseResponseNMA={'), end = html.indexOf(':bestFit}};', start) + ':bestFit}};'.length;

test('spline: no model is claimed when none is fitted', () => {
  const Stats = { quantile: () => 1, sum: a => a.reduce((s, x) => s + x, 0), seq: () => [] };
  const FrequentistNMA = { calcEffects: () => [{ yi: 0.5, vi: 0.1 }] };
  const dose = vm.runInNewContext(html.slice(start, end) + '\n;DoseResponseNMA', { Stats, FrequentistNMA, Math });
  const rows = [10, 20, 40, 80].map((d, i) => ({ name: 's' + i, dose1: d, dose2: '' }));
  const r = dose.analyze(rows, { modelType: 'spline' });
  assert.equal(r.applicable, false);
  assert.match(r.message, /no spline is fitted/i);
});

test('a run without a result removes the curve of an earlier run', async () => {
  const from = html.indexOf('function clearDoseResponsePlot(){'), to = html.indexOf('async function runLeaveOneOut(){');
  assert.ok(from > 0 && to > from);
  const purged = [], header = { removed: false, remove() { this.removed = true; } };
  const plot = { innerHTML: 'old curve' }, box = { querySelector: () => ({ parentElement: header }) };
  const els = { doseModelSelect: { value: 'spline' }, doseResults: {}, doseResponsePlot: plot, doseResponsePlotContainer: box };
  const run = vm.runInNewContext(html.slice(from, to) + '\n;runDoseResponse', {
    document: { getElementById: id => els[id] }, Plotly: { purge: el => purged.push(el) }, AppState: { studies: [] },
    DoseResponseNMA: { analyze: () => ({ applicable: false, message: 'none' }) },
    Security: { escapeHtml: s => s }, showLoading() {}, hideLoading() {}, setTimeout: f => f(), Promise,
  });
  await run();
  assert.equal(purged[0], plot);
  assert.equal(plot.innerHTML, '');
  assert.equal(header.removed, true);
});
