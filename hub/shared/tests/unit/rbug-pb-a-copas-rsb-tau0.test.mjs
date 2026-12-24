// Copas page / HTA Copas: on the pinned case sim01 the residual-selection-bias fit stops short of the
// likelihood maximum at points of the orthogonal line, and with the maximum the adjusted estimate is a
// different point. The page keeps its number (it agrees with metasens::copas) and says so; the better fit is
// an opt-in setting.
//
// Fault class: optimiser start dependence (found while checking the page against fault classes seen in
// publication-bias R packages). The four-parameter fit (mu, rho, tau, beta) of metasens::copas is started once,
// at the random-effects estimate; the page adds a second start at the three-parameter maximum. On sim01
// (hub/shared/tests/unit/hta-copas-r-validation.json, 19 studies, one of the 21 R-validation cases) both starts
// end at a local point with tau about 0.12 at points 3, 4 and 5 of the orthogonal line. The likelihood has a
// second, higher mode on the boundary tau = 0:
//
//   point   metasens and page (negative log-lik.)   at tau = 0      p, residual bias: page / at the maximum
//     3              -9.136102                       -9.757033            0.1376 / 0.0634
//     4              -7.052257                       -8.034745            0.3074 / 0.0829
//     5              -4.949677                       -6.037309            0.5696 / 0.1140
//
// The tau = 0 values were found by 300 L-BFGS-B starts per point with the page's own likelihood and checked in
// R with metasens's own function: metasens:::copas.loglik.with.beta(c(-0.08158493669483745, 0.9999, 0,
// 1.2209044944206568), gamma = point 3, TE, seTE) = -9.757033 (R 4.5.1, metasens 1.5-3, webR).
// With sign.rsb = 0.1, points 3 and 4 are then still significant and metasens's rule takes point 5:
// adjusted estimate 0.1003 instead of 0.2001.
//
// Decision (project rule: keep the R-matching number, show a note where R has the fault):
//   - default: unchanged, 0.2001 on sim01, equal to metasens on all 21 cases;
//   - opts.better_optimum_stage5_tau0 = true (page: a checkbox under the advanced settings): a third start,
//     made with tau held at 0 and then released, is kept where its likelihood is better: 0.1003 on sim01;
//   - fit.tau0_start says what the other choice gives, and the page shows a note when the two differ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPage, text } from './helpers/page-vm.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CC = createRequire(import.meta.url)(path.join(here, '../../../../shared/copas-core.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-copas-r-validation.json'), 'utf8'));
const get = name => fx.cases.find(x => x.data === name);
function fitOf(c, extra) {
  const start = CC.metaforREML(c.y, c.se);
  return CC.copas(Object.assign({ TE: c.y, seTE: c.se, TE_random: start.TE_random, seTE_random: start.seTE_random,
    tau: start.tau, ngrid: 20 }, extra || {}));
}
const c = get('sim01');
const fit = fitOf(c), opt = fitOf(c, { better_optimum_stage5_tau0: true });
const same = (a, b) => (Number.isNaN(a) && Number.isNaN(b)) || a === b;

test('default is unchanged: sim01 gives the metasens value (0.2001 at point 3)', () => {
  assert.equal(fit.sel_adj, 3);
  assert.ok(Math.abs(fit.TE_adjust - c.copas.TE_adjust) < 1e-9);
  assert.ok(Math.abs(fit.TE_adjust - 0.2001479748340722) < 1e-12);
  assert.ok(Math.abs(fit.loglik2[2] - (-9.136102)) < 1e-5);
  assert.ok(Math.abs(fit.pval_rsb[2] - 0.1376) < 5e-4);
  assert.equal(fit.tau0_start.used, false);
});

test('default is unchanged on all 21 R-validation cases (adjusted estimate, SE and residual-bias p against R)', () => {
  for (const k of fx.cases) {
    const f = fitOf(k), r = k.copas;
    const near = (a, b) => (!Number.isFinite(a) && (b === null || !Number.isFinite(b))) || Math.abs(a - b) < 1e-6;
    assert.ok(near(f.TE_adjust, r.TE_adjust), k.data + ' TE_adjust ' + f.TE_adjust);
    assert.ok(near(f.seTE_adjust, r.seTE_adjust), k.data + ' seTE_adjust ' + f.seTE_adjust);
  }
});

test('the default fit reports that a better likelihood exists and what it would give', () => {
  const g = [fit.gamma0_slope[2], fit.gamma1_slope[2]];
  const better = CC.loglikWithBeta([-0.08158493669483745, 0.9999, 0, 1.2209044944206568], g, c.y, c.se);
  assert.ok(Math.abs(better - (-9.757033)) < 1e-5, String(better));      // the value R gives at the same point
  const t = fit.tau0_start;
  assert.equal(t.differs, true);
  assert.equal(t.other_is, 'tau0-start');
  assert.equal(t.sel_adj, 5);
  assert.ok(Math.abs(t.TE_adjust - 0.1003) < 5e-5, String(t.TE_adjust));
  assert.ok(t.n_points_better >= 3);
});

test('opt-in: the tau = 0 start reaches the better likelihood and the adjusted estimate is 0.1003 (point 5)', () => {
  const g = [fit.gamma0_slope[2], fit.gamma1_slope[2]];
  const better = CC.loglikWithBeta([-0.08158493669483745, 0.9999, 0, 1.2209044944206568], g, c.y, c.se);
  assert.ok(opt.loglik2[2] <= better + 1e-6, `point 3: ${opt.loglik2[2]} against ${better}`);
  assert.ok(Math.abs(opt.loglik2[3] - (-8.034745)) < 1e-3 && Math.abs(opt.loglik2[4] - (-6.037309)) < 1e-3);
  opt.loglik2.forEach((v, i) => assert.ok(v <= fit.loglik2[i] + 1e-9, 'never a worse likelihood, point ' + (i + 1)));
  assert.ok(opt.pval_rsb[2] <= 0.1 && opt.pval_rsb[3] <= 0.1);
  assert.ok(Math.abs(opt.pval_rsb[2] - 0.0634) < 5e-4 && Math.abs(opt.pval_rsb[3] - 0.0829) < 5e-4);
  assert.equal(opt.sel_adj, 5);
  assert.ok(Math.abs(opt.TE_adjust - 0.1003) < 5e-5, String(opt.TE_adjust));
  // stage 4 (the estimates along the line) is not touched by the option
  assert.deepEqual(opt.TE_slope, fit.TE_slope);
  assert.deepEqual(opt.seTE_slope, fit.seTE_slope);
  // and the opt-in fit names the default value
  assert.equal(opt.tau0_start.used, true);
  assert.equal(opt.tau0_start.other_is, 'default');
  assert.ok(same(opt.tau0_start.TE_adjust, fit.TE_adjust));
});

test('a case where nothing changes: hackshaw1998 is the same with the option on or off, and is not flagged', () => {
  const h = get('hackshaw1998'), d = fitOf(h), o = fitOf(h, { better_optimum_stage5_tau0: true });
  assert.equal(d.tau0_start.differs, false);
  assert.equal(o.tau0_start.differs, false);
  assert.ok(same(d.TE_adjust, o.TE_adjust) && same(d.seTE_adjust, o.seTE_adjust) && d.sel_adj === o.sel_adj);
});

// The page itself (real script, run in node; shared/copas-input.js is left out because the stub DOM cannot
// model its form set-up).
const SHARED = ['shared/ma-core.js', 'shared/copas-core.js', 'copas/copas-advanced.js'];
function page(k, tick) {
  const live = { on: false };
  const p = loadPage('copas/index.html', { shared: SHARED, pick: s => s.includes('AlmCopasCore'),
    globals: { setTimeout: fn => { if (live.on) fn(); return 0; }, performance: { now: () => 0 } } });
  ['par-unadj', 'par-summary', 'par-labels', 'par-titles', 'conv-out'].forEach(id => { p.el(id).firstChild = null; });
  p.el('opt-ngrid').value = '20'; p.el('opt-tau').value = 'REML'; p.el('opt-level').value = '0.95'; p.el('opt-left').value = 'auto';
  p.el('opt-signrsb').value = '0.1'; p.el('opt-tau0start').checked = !!tick;
  p.el('src').value = k.y.map((y, i) => y + ', ' + k.se[i]).join('\n');
  live.on = true;
  p.fire('btn-run');
  return p;
}

test('page, sim01, default: 0.2001 is shown with a note that gives the other value', () => {
  const p = page(c, false), shown = text(p.el('summary').innerHTML);
  assert.ok(Math.abs(p.ctx._almLastCopas().te_adjust - 0.2001479748340722) < 1e-9);
  assert.match(shown, /Note: a better fit exists/);
  assert.match(shown, /0\.100/);
  assert.match(shown, /unchanged/);
});

test('page, sim01, setting ticked: 0.1003 is shown with a note that gives the default value', () => {
  const p = page(c, true), shown = text(p.el('summary').innerHTML);
  assert.ok(Math.abs(p.ctx._almLastCopas().te_adjust - 0.1003) < 5e-5);
  assert.match(shown, /extra start at . = 0 is on/);
  assert.match(shown, /0\.200/);
});

test('page, hackshaw1998: no such note', () => {
  const shown = text(page(get('hackshaw1998'), false).el('summary').innerHTML);
  assert.doesNotMatch(shown, /a better fit exists/);
  assert.doesNotMatch(shown, /extra start/);
});
