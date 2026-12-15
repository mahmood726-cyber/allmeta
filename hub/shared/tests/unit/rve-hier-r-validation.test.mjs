// rve-meta HIER working model against robumeta (archived reference: rve-hier-r-validation.R -> .json).
// robumeta 2.1 robu(modelweights = "HIER", small = TRUE): robumeta's own hierdat example and its
// intercept-only model, corrdat with two moderators, and 40 random designs (3-25 clusters, 1-6
// effects each, 0-2 moderators). Compared: b, CR2 SE, Satterthwaite df, tau2, omega2.
//
// Limitation closed (fail-first below): on main b7df9fca the page said "The hierarchical (HIER)
// working model is not implemented; use robumeta::robu(modelweights = "HIER") in R".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const RVE = require('../../../../shared/rve.js');
const REF = JSON.parse(readFileSync(new URL('./rve-hier-r-validation.json', import.meta.url), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

test('rve HIER: b, SE, df, tau2 and omega2 match robumeta on 43 cases', () => {
  assert.equal(typeof RVE.fitHIER, 'function', 'fitHIER exists');
  assert.ok(REF.cases.length >= 40);
  for (const c of REF.cases) {
    const f = RVE.fitHIER(c.rows);
    c.b.forEach((b, j) => {
      assert.ok(rel(f.beta[j], b) < 1e-9, `${c.name} b${j}: ${f.beta[j]} vs ${b}`);
      assert.ok(rel(f.se_robust[j], c.se[j]) < 1e-9, `${c.name} se${j}: ${f.se_robust[j]} vs ${c.se[j]}`);
      assert.ok(rel(f.df[j], c.df[j]) < 1e-9, `${c.name} df${j}: ${f.df[j]} vs ${c.df[j]}`);
    });
    assert.ok(rel(f.tau2, c.tau2) < 1e-9, `${c.name} tau2`);
    assert.ok(rel(f.omega2, c.omega2) < 1e-9, `${c.name} omega2`);
  }
});

test('rve HIER: robumeta hierdat example values (documented robu output)', () => {
  const c = REF.cases.find(x => x.name === 'hierdat-example');
  const f = RVE.fitHIER(c.rows);
  assert.equal(f.tau2.toFixed(4), '0.0236');
  assert.equal(f.omega2.toFixed(4), '0.1087');
  assert.equal(f.m_clusters, 15);
});

async function runPage(model) {
  const p = loadPage('rve-meta/index.html', { shared: ['shared/stats-qt.js', 'shared/rve-eigen.js', 'shared/rve.js', 'shared/rve-extras.js'], globals: { WebAssembly, atob } });
  p.el('src').value = REF.cases.find(x => x.name === 'corrdat-two-moderators').rows
    .map(r => [r.cluster, r.yi, r.vi, r.X[1], r.X[2]].join(',')).join('\n');
  p.el('f-names').value = 'males, binge';
  p.el('f-rho').value = '0.8';
  await p.ctx.AlmRVEEigen.ready;
  p.el('f-model').value = model;
  p.fire('f-model', 'change');
  p.fire('fit-form', 'submit');
  return p;
}

test('rve-meta page: choosing HIER fits robumeta HIER and the exports say so', async () => {
  const p = await runPage('HIER');
  const ref = REF.cases.find(x => x.name === 'corrdat-two-moderators');
  const res = p.ctx.__almLastRVE();
  assert.equal(res.model.working_model, 'HIER');
  res.coefficients.forEach((c, j) => assert.ok(rel(c.estimate, ref.b[j]) < 1e-9 && rel(c.se, ref.se[j]) < 1e-9 && rel(c.df, ref.df[j]) < 1e-9, c.term));
  assert.match(text(p.el('meta-row').innerHTML), /ω²\(within clusters\) = 0\.\d{4}/);
  const E = p.ctx.AlmRVEExtras;
  assert.match(E.toRScript({ rows: res.inputs.rows.map(r => ({ cluster: r.cluster, yi: r.yi, vi: r.vi, X: [1].concat(r.x) })), names: ['males', 'binge'], model: 'HIER' }), /modelweights = "HIER", small = TRUE\)/);
  assert.match(E.toReportMarkdown(res, '2026-12-15'), /hierarchical-effects \(HIER\) working model/);
});

test('rve-meta page: selecting CORR matches the current CORR engine', async () => {
  const p = await runPage('CORR');
  const res = p.ctx.__almLastRVE();
  const f = RVE.fitCORR(REF.cases.find(x => x.name === 'corrdat-two-moderators').rows, { rho: 0.8 });
  assert.equal(res.model.working_model, 'CORR');
  res.coefficients.forEach((c, j) => assert.ok(rel(c.estimate, f.beta[j]) < 1e-12 && rel(c.se, f.se_robust[j]) < 1e-12, c.term));
});

test('rve-meta page: switching back to a fitted CORR model restores sensitivity', async () => {
  const p = await runPage('CORR');
  assert.equal(p.el('btn-rho-sens').disabled, false);
  p.el('f-model').value = 'HIER';
  p.fire('f-model', 'change');
  assert.equal(p.el('btn-rho-sens').disabled, true);
  p.el('f-model').value = 'CORR';
  p.fire('f-model', 'change');
  assert.equal(p.el('btn-rho-sens').disabled, false);
  p.fire('btn-rho-sens');
  assert.equal(p.el('rho-sens').hidden, false);
  assert.match(text(p.el('rho-sens').innerHTML), /Coefficients refitted/);
});

test('rve-meta page: switching from a fitted HIER model does not enable CORR sensitivity', async () => {
  const p = await runPage('HIER');
  p.el('f-model').value = 'CORR';
  p.fire('f-model', 'change');
  assert.equal(p.el('btn-rho-sens').disabled, true);
});
