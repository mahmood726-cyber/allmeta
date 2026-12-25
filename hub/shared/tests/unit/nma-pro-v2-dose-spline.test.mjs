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
