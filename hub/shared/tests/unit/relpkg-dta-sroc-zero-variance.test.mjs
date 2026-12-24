// Related-package register, lane dta: neighbour found while probing "all studies identical" (not a register row).
// The Rutter-Gatsonis SROC slope is sqrt(Psi11 / Psi22), the HSROC shape is beta = ln(sd2 / sd1), and the AUC is the
// area under that line. When the between-study variances are estimated as zero they come out as rounding noise
// (1e-10 to 1e-19), and their ratio is noise too: the same study entered 5, 6, 8 or 12 times gives beta from -2.2
// to 1.3 and an "AUC" from 0.63 to 0.90. mada computes the same ratio, so the numbers stay; the engine now flags
// the fit (srocUnidentified) and dta-sroc and hsroc say that curve, beta and AUC are not identified.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const rep = (k, tp, fp, fn, tn) => Array.from({ length: k }, () => ({ tp, fp, fn, tn }));

test('the fault: one study entered k times gives an AUC that depends on k (rounding noise)', () => {
  const aucs = [5, 6, 8, 12].map((k) => B.fit(rep(k, 50, 10, 50, 90)).auc.rg[0]);
  // every one of these data sets is the single point (FPR 0.1, sensitivity 0.5): no curve through it is preferred
  assert.ok(Math.max(...aucs) - Math.min(...aucs) > 0.05, `AUCs ${aucs.map((v) => v.toFixed(3))}`);
});

test('identical studies: the fit is flagged srocUnidentified', () => {
  for (const k of [5, 6, 8, 12]) for (const s of [[80, 40, 20, 160], [50, 10, 50, 90], [9, 1, 1, 9]]) {
    const f = B.fit(rep(k, ...s));
    assert.ok(f.Psi[0][0] < 1e-6 && f.Psi[1][1] < 1e-6, 'between-study variances are zero to rounding');
    assert.equal(f.srocUnidentified, true, `k = ${k}, study ${s}`);
  }
});

test('the six mada example data sets and the generic example are not flagged', () => {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(readFileSync(new URL('../../../../dta-sroc/example-datasets.js', import.meta.url), 'utf8'), ctx);
  for (const [name, ex] of Object.entries(ctx.window.DTA_EXAMPLES)) {
    const rows = ex.data.split('\n').map((l) => { const p = l.split(',').map((v) => v.trim()); return { tp: +p[1], fp: +p[2], fn: +p[3], tn: +p[4] }; });
    for (const method of ['reml', 'ml']) assert.equal(B.fit(rows, { method }).srocUnidentified, false, name + ' ' + method);
  }
  assert.equal(B.fit(rep(6, 80, 40, 20, 160), { method: 'fixed' }).srocUnidentified, false, 'fixed effect: no curve at all');
});

test('hsroc page says so; dta-sroc page has the note', () => {
  const data = Array.from({ length: 6 }, (_, i) => `S${i + 1}, 50, 10, 50, 90`).join('\n');
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: (s) => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data, title: 't' });
  assert.match(text(p.el('summary-wrap').innerHTML), /between-study variance is estimated as zero.*not identified/);
  const html = readFileSync(new URL('../../../../dta-sroc/index.html', import.meta.url), 'utf8');
  assert.match(html, /b\.srocUnidentified\) extras\.push\("The between-study variance is estimated as zero/);
});
