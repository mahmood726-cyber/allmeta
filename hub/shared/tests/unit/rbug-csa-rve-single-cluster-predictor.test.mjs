// rve-meta (CORR, CR2): a coefficient that ONE cluster alone determines.
// clubSandwich 0.7.1 register, class 4 (and robumeta 2.1, same numbers): a predictor that is non-zero in one
// cluster only gets a CR2 standard error that leaves out that cluster's own variation, with Satterthwaite df
// close to the number of clusters and no warning. The page keeps the numbers (they equal R's) and must say so.
// Reference numbers: robumeta 2.1 and clubSandwich 0.7.1 sources in webR, R 4.5.1 (csmed-evidence/csa/csa_ref1_webr.R, .out).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const eigen = require('../../../../shared/rve-eigen.js');
const RVE = require('../../../../shared/rve.js');
const fx = JSON.parse(readFileSync(new URL('./rve-hier-r-validation.json', import.meta.url), 'utf8'));
const corrdat = fx.cases.find(c => c.name === 'corrdat-two-moderators').rows;   // robumeta corrdat: 172 effects, 39 studies
const clusters = [...new Set(corrdat.map(r => r.cluster))];
const dummyRows = target => corrdat.map(r => ({ cluster: r.cluster, yi: r.yi, vi: r.vi, X: [1, r.cluster === target ? 1 : 0] }));
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
// robumeta 2.1: robu(effectsize ~ dum, data = corrdat, studynum = studyid, var.eff.size = var, rho = 0.8, small = TRUE),
// dum = 1 for the 6 effects of studyid 4; clubSandwich 0.7.1 coef_test(vcov = "CR2") prints the same SE, df and p.
// For scale: the mean of study 4 minus the RVE mean of the other 38 studies has SE of about 0.40 to 0.47
// (sqrt(0.0641^2 + tau2 + v/k) to sqrt(0.0641^2 + tau2 + v), tau2 = 0.156), so the printed SE is about 6 to 7 times too small.
const R = { b: 0.170871707777, se: 0.064110275343, df: 35.4728901348, p: 0.0115033642106 };

test('engine: a dummy for one study is reported as resting on that cluster; numbers stay those of R', async () => {
  if (eigen.ready) await eigen.ready;
  const target = clusters[3];                                   // studyid 4, 6 effects
  const fit = RVE.fitCORR(dummyRows(target), { rho: 0.8 });
  const s = RVE.summary(fit);
  // robumeta::robu(effectsize ~ dum, studynum = studyid, var.eff.size = var, rho = 0.8, small = TRUE)
  assert.ok(rel(s[1].estimate, R.b) < 1e-9, 'estimate ' + s[1].estimate);
  assert.ok(rel(s[1].se, R.se) < 1e-9, 'SE ' + s[1].se);
  assert.ok(rel(s[1].df, R.df) < 1e-9, 'df ' + s[1].df);
  assert.ok(Math.abs(s[1].p - R.p) < 1e-9, 'p ' + s[1].p);
  assert.equal(fit.leverage_one.length, 1);
  assert.equal(String(fit.leverage_one[0].cluster), String(target));
  assert.equal(fit.leverage_one[0].k, 6);
  assert.equal(fit.leverage_one[0].coefficients.join(','), '1');   // the dummy, not the intercept
});

test('engine: a study with one effect size and its own dummy is reported too; unit changes do not alter the report', async () => {
  if (eigen.ready) await eigen.ready;
  const single = clusters.find(c => corrdat.filter(r => r.cluster === c).length === 1) || clusters[0];
  const rows = dummyRows(single);
  for (const sc of [1e-6, 1e-3, 1, 1e3, 1e6]) {
    const fit = RVE.fitCORR(rows.map(r => ({ ...r, yi: r.yi * sc, vi: r.vi * sc * sc })), { rho: 0.8 });
    assert.equal(fit.leverage_one.length, 1, 'scale ' + sc);
    assert.equal(String(fit.leverage_one[0].cluster), String(single));
    assert.equal(fit.leverage_one[0].coefficients.join(','), '1');
  }
  // predictor in other units: same report
  const fit2 = RVE.fitCORR(rows.map(r => ({ ...r, X: [1, r.X[1] * 1000] })), { rho: 0.8 });
  assert.equal(fit2.leverage_one.length, 1);
});

test('engine: ordinary designs are not flagged (archived designs of rve-hier-r-validation.json, CORR)', async () => {
  if (eigen.ready) await eigen.ready;
  let n = 0;
  for (const c of fx.cases) {
    let fit; try { fit = RVE.fitCORR(c.rows, { rho: 0.8 }); } catch (e) { continue; }
    n++;
    assert.equal(fit.leverage_one.length, 0, c.name);
  }
  assert.ok(n >= 40, 'designs fitted: ' + n);
  // a predictor that is non-zero in TWO clusters is estimable and is not flagged
  const two = corrdat.map(r => ({ cluster: r.cluster, yi: r.yi, vi: r.vi, X: [1, r.cluster === clusters[3] || r.cluster === clusters[7] ? 1 : 0] }));
  assert.equal(RVE.fitCORR(two, { rho: 0.8 }).leverage_one.length, 0);
  // CR1 makes no CR2 adjustment: nothing to report
  assert.equal(RVE.fitCORR(dummyRows(clusters[3]), { rho: 0.8, method: 'CR1' }).leverage_one.length, 0);
});

test('page: the warning is shown, names the cluster and the coefficient, and travels with the exports', async () => {
  const p = loadPage('rve-meta/index.html', {
    shared: ['shared/stats-qt.js', 'shared/rve-eigen.js', 'shared/rve.js', 'shared/rve-extras.js'],
    globals: { WebAssembly, atob }
  });
  await p.ctx.AlmRVEEigen.ready;
  p.el('f-names').value = 'onlystudy4';
  p.el('f-model').value = 'CORR';
  p.el('f-rho').value = '0.8';
  const csv = rows => rows.map(r => ['s' + r.cluster, r.yi, r.vi, r.X[1]].join(',')).join('\n');
  p.el('src').value = csv(dummyRows(clusters[3]));
  p.fire('fit-form', 'submit');
  const shown = text(p.el('meta-row').innerHTML);
  assert.match(shown, /a coefficient rests on one cluster/);
  assert.match(shown, /Cluster (&quot;|")s4(&quot;|") \(6 effects\) alone determines onlystudy4/);
  assert.match(shown, /robumeta and clubSandwich return the same numbers without a warning/);
  const res = p.ctx.__almLastRVE();
  assert.ok(res.warnings.some(w => /alone determines onlystudy4/.test(w)));
  assert.ok(rel(res.coefficients[1].se, R.se) < 1e-9);          // the number itself is unchanged
  // ordinary predictor: no such warning
  p.el('f-names').value = 'males';
  p.el('src').value = csv(corrdat);
  p.fire('fit-form', 'submit');
  assert.doesNotMatch(text(p.el('meta-row').innerHTML), /rests on one cluster/);
  assert.ok(!p.ctx.__almLastRVE().warnings.some(w => /alone determines/.test(w)));
});

test('HIER: the same design is reported too, in any unit; the numbers do not move, ordinary designs are not flagged', async () => {
  if (eigen.ready) await eigen.ready;
  const target = clusters[3];
  for (const sc of [1e-3, 1, 1e3]) {
    const fit = RVE.fitHIER(dummyRows(target).map(r => ({ ...r, yi: r.yi * sc, vi: r.vi * sc * sc })));
    assert.equal(fit.leverage_one.length, 1, 'scale ' + sc);
    assert.equal(String(fit.leverage_one[0].cluster), String(target));
    assert.equal(fit.leverage_one[0].coefficients.join(','), '1');
  }
  let n = 0;
  for (const c of fx.cases) {
    let fit; try { fit = RVE.fitHIER(c.rows); } catch (e) { continue; }
    n++; assert.equal(fit.leverage_one.length, 0, c.name);
  }
  assert.ok(n >= 40, 'designs fitted: ' + n);
});

test('page: the warning is shown for the HIER model as well', async () => {
  const p = loadPage('rve-meta/index.html', {
    shared: ['shared/stats-qt.js', 'shared/rve-eigen.js', 'shared/rve.js', 'shared/rve-extras.js'],
    globals: { WebAssembly, atob }
  });
  await p.ctx.AlmRVEEigen.ready;
  p.el('f-names').value = 'onlystudy4'; p.el('f-model').value = 'HIER'; p.el('f-rho').value = '0.8';
  p.el('src').value = dummyRows(clusters[3]).map(r => ['s' + r.cluster, r.yi, r.vi, r.X[1]].join(',')).join('\n');
  p.fire('fit-form', 'submit');
  const shown = text(p.el('meta-row').innerHTML);
  assert.match(shown, /Cluster (&quot;|")s4(&quot;|") \(6 effects\) alone determines onlystudy4/);
  assert.match(shown, /robumeta gives no warning either/);
});
