// mixmeta 1.2.2 register row 24 (very small p-values printed as exactly 0), tested on the Deeks
// funnel-asymmetry test of dta-sroc. The engine keeps the p-value (R: 2 * pt(-|t|, df)); on main the
// stat card and the funnel plot printed it with toFixed(3), so any p below 0.0005 read "0.000".
// Data: 8 studies in which the diagnostic odds ratio falls steadily with study size.
// R 4.5.1: summary(lm(lnDOR ~ I(1/sqrt(ESS)), weights = ESS)): t = 12.027338 on 6 df, p = 2.004159e-05.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const DATA = [[18, 2, 2, 18], [34, 6, 6, 34], [62, 18, 18, 62], [110, 50, 50, 110], [180, 120, 120, 180], [330, 270, 270, 330], [640, 560, 560, 640], [1260, 1140, 1140, 1260]];

function page(data) {
  const p = loadPage('dta-sroc/index.html', { shared: ['shared/dta-bivariate.js', 'hub/shared/tests/unit/helpers/alm-run-lifecycle.js'], pick: s => s.includes('"dta-sroc-v1"') });
  p.ctx.__almRestore({ data: data.map((r, i) => `S${i + 1}, ${r.join(', ')}`).join('\n'), title: 't', method: 'reml', cc: 'all', cov: '' });
  return { stats: text(p.el('stats-wrap').innerHTML), funnel: p.el('deeks-host').innerHTML };
}

test('engine: the Deeks p-value is small and not 0', () => {
  const d = B.deeksTest(DATA.map(([tp, fp, fn, tn]) => ({ tp, fp, fn, tn })));
  assert.ok(Math.abs(d.t - 12.027338) < 1e-6, String(d.t));
  assert.ok(Math.abs(d.p / 2.004159e-05 - 1) < 1e-6, String(d.p));
});

test('page: a Deeks p-value below 0.001 is printed as "< 0.001", not "0.000"', () => {
  const { stats, funnel } = page(DATA);
  assert.match(stats, /Deeks(?:'|&apos;) test p /, stats.slice(0, 300));
  assert.doesNotMatch(stats, /Deeks(?:'|&apos;) test p 0\.000/, stats);
  assert.match(stats, /Deeks(?:'|&apos;) test p < 0\.001/);
  assert.match(funnel, /Deeks p /);
  assert.doesNotMatch(funnel, /Deeks p = 0\.000/);
  assert.match(funnel, /Deeks p &lt; 0\.001/);
});

test('page: an ordinary Deeks p-value keeps its three decimals (page example)', () => {
  const p = loadPage('dta-sroc/index.html', { shared: ['shared/dta-bivariate.js', 'hub/shared/tests/unit/helpers/alm-run-lifecycle.js'], pick: s => s.includes('"dta-sroc-v1"') });
  const ex = JSON.parse(p.html.match(/const EXAMPLE = ("[^\r\n]+");/)[1]);
  p.ctx.__almRestore({ data: ex, title: 't', method: 'reml', cc: 'all', cov: '' });
  assert.match(text(p.el('stats-wrap').innerHTML), /Deeks(?:'|&apos;) test p 0\.\d{3}/);
});
