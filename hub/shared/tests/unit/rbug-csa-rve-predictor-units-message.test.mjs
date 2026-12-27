// rve-meta: a predictor far from zero or in very large units is not "collinear".
// robumeta 2.1 stops with "system is computationally singular" for corrdat with males/10 + 1e5 (and for
// males x 1e6); the page refuses the same designs, but its message blamed collinearity and told the user to
// remove a predictor, although the page's own "Centre predictors" option fits the model.
// R (robumeta 2.1 source in webR, R 4.5.1; csmed-evidence/csa/csa_ref1_webr.out):
//   effectsize ~ I(males/10) + binge, rho 0.8, small = TRUE: slope SE 0.0410240959144, df 15.4702194354, p 0.771831506419.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage, text } from './helpers/page-vm.mjs';

const fx = JSON.parse(readFileSync(new URL('./rve-hier-r-validation.json', import.meta.url), 'utf8'));
const corrdat = fx.cases.find(c => c.name === 'corrdat-two-moderators').rows;      // X = [1, males, binge]
const csv = f => corrdat.map(r => ['s' + r.cluster, r.yi, r.vi, f(r.X[1]), r.X[2]].join(',')).join('\n');
async function page() {
  const p = loadPage('rve-meta/index.html', {
    shared: ['shared/stats-qt.js', 'shared/rve-eigen.js', 'shared/rve.js', 'shared/rve-extras.js'],
    globals: { WebAssembly, atob }
  });
  await p.ctx.AlmRVEEigen.ready;
  p.el('f-names').value = 'males10, binge'; p.el('f-model').value = 'CORR'; p.el('f-rho').value = '0.8';
  return p;
}

test('a predictor far from zero: the refusal names the cause and the remedy, and the remedy gives the R slope', async () => {
  const p = await page();
  p.el('src').value = csv(x => x / 10 + 1e5);
  p.el('f-centre').checked = false;
  p.fire('fit-form', 'submit');
  const msg = text(p.el('meta-row').innerHTML);
  assert.match(msg, /Fit failed/);
  assert.match(msg, /not because they are collinear/);
  assert.match(msg, /far from zero or in very large units/);
  assert.match(msg, /Centre predictors/);
  assert.doesNotMatch(msg, /Remove or recode a predictor/);
  assert.equal(p.ctx.__almLastRVE, null, 'no result is left behind');
  p.el('f-centre').checked = true;
  p.fire('fit-form', 'submit');
  const slope = p.ctx.__almLastRVE().coefficients[1];
  assert.ok(Math.abs(slope.se / 0.0410240959144 - 1) < 1e-6, 'SE ' + slope.se);
  assert.ok(Math.abs(slope.df / 15.4702194354 - 1) < 1e-6, 'df ' + slope.df);
  assert.ok(Math.abs(slope.p - 0.771831506419) < 1e-6, 'p ' + slope.p);
});

test('a predictor in very large units (x 1e6): same message; centring fits it', async () => {
  const p = await page();
  p.el('src').value = csv(x => x * 1e6);
  p.el('f-centre').checked = false;
  p.fire('fit-form', 'submit');
  assert.match(text(p.el('meta-row').innerHTML), /far from zero or in very large units/);
  p.el('f-centre').checked = true;
  p.fire('fit-form', 'submit');
  const slope = p.ctx.__almLastRVE().coefficients[1];
  assert.ok(Math.abs(slope.se * 1e6 / 0.00410240959144 - 1) < 1e-6 && Math.abs(slope.df / 15.4702194354 - 1) < 1e-6);
});

test('control: truly collinear predictors keep the collinearity message', async () => {
  const p = await page();
  p.el('src').value = corrdat.map(r => ['s' + r.cluster, r.yi, r.vi, r.X[1], 2 * r.X[1]].join(',')).join('\n');
  p.el('f-centre').checked = false;
  p.fire('fit-form', 'submit');
  const msg = text(p.el('meta-row').innerHTML);
  assert.match(msg, /predictors are collinear/);
  assert.match(msg, /Remove or recode a predictor/);
  assert.doesNotMatch(msg, /not because they are collinear/);
});
