// A threshold effect moves sensitivity and the false-positive rate in the SAME direction, so it shows as a POSITIVE
// correlation between logit(Se) and logit(FPR). In R, with accuracy fixed and only the threshold varying:
//   th <- rnorm(30); cor(qlogis(plogis(1.2+th)), qlogis(plogis(-1.2+th)), method = "spearman")   # 1
// A strong NEGATIVE correlation (some studies more accurate than others) must not be called a threshold effect.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { loadPage, text } from './helpers/page-vm.mjs';

const ACCURACY = 'a, 95, 5, 5, 95\nb, 90, 10, 10, 90\nc, 80, 20, 20, 80\nd, 70, 30, 30, 70\ne, 60, 45, 40, 55\nf, 85, 14, 15, 86';
const THRESHOLD = 'a, 95, 45, 5, 55\nb, 90, 34, 10, 66\nc, 80, 21, 20, 79\nd, 70, 11, 30, 89\ne, 60, 8, 40, 92\nf, 85, 25, 15, 75';

// page-vm.mjs replaces window.alm, which would stub out dta-sroc's render(); run the page script up to its
// initial load instead, with the lifecycle wrapper passed through (as p03-deeks.test.mjs does).
function dta(data) {
  const root = new URL('../../../../', import.meta.url), els = new Map();
  const getElementById = id => {
    if (!els.has(id)) els.set(id, { value: '', innerHTML: '', textContent: '', classList: { add() {}, remove() {} } });
    return els.get(id);
  };
  const ctx = vm.createContext({ document: { getElementById }, localStorage: { setItem() {} }, matchMedia: () => ({ matches: false }) });
  ctx.window = ctx;
  ctx.alm = { analysisLifecycle: render => render };
  for (const f of ['dta-bivariate', 'upper-tail', 'threshold-screen']) vm.runInContext(readFileSync(new URL(`shared/${f}.js`, root), 'utf8'), ctx);
  const html = readFileSync(new URL('dta-sroc/index.html', root), 'utf8');
  const start = html.indexOf('(function () {'), end = html.indexOf('    // Initial load', start);
  assert.ok(start >= 0 && end > start, 'page script boundaries exist');
  vm.runInContext(html.slice(start, end) + '\n})();', ctx);
  ctx.__almRestore({ data, title: 't', method: 'reml', cc: 'all', cov: '' });
  const r = { rho: ctx.__almResults().spearman_rho, notes: text(getElementById('warn-banner').innerHTML), cards: text(getElementById('stats-wrap').innerHTML) };
  assert.match(r.cards, /Spearman ρ \(threshold\)/, 'the page rendered');
  return r;
}
function hsroc(data) {
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js', 'shared/upper-tail.js', 'shared/threshold-screen.js'], pick: s => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data, title: 't' });
  return { rho: p.ctx.__almResults().rho, row: text(p.el('summary-wrap').innerHTML).match(/(?:Between-study|Empirical) correlation \(.*?Diagnostic OR/)[0] };
}

test('dta-sroc: a strong negative correlation is not flagged as a threshold effect', () => {
  const r = dta(ACCURACY);
  assert.ok(r.rho < -0.6, `rho ${r.rho}`);
  assert.doesNotMatch(r.notes, /consistent with a threshold effect/);
  assert.match(r.notes, /does not establish a threshold effect/);
});
test('dta-sroc: a strong positive correlation is flagged', () => {
  const r = dta(THRESHOLD);
  assert.ok(r.rho > 0.6, `rho ${r.rho}`);
  assert.match(r.notes, /consistent with a threshold effect/); // exact permutation p = 2/6!
});
test('hsroc: a strong negative correlation is not called a threshold effect', () => {
  const r = hsroc(ACCURACY);
  assert.ok(r.rho < -0.6, `rho ${r.rho}`);
  assert.doesNotMatch(r.row, /consistent with a threshold effect/);
  assert.match(r.row, /does not establish a threshold effect/);
  assert.doesNotMatch(r.row, /\|ρ\|/);
});
test('hsroc: a strong positive correlation is called a threshold effect', () => {
  const r = hsroc(THRESHOLD);
  assert.ok(r.rho > 0.6, `rho ${r.rho}`);
  assert.match(r.row, /consistent with a threshold effect/); // from the Spearman screen, not from the fitted correlation
});
