// Copas page: the exported publication-probability grid must be fitted with the rho.bound and the side
// (left) that the displayed fit used.
//
// Fault class: options silently ignored (found while checking the page against fault classes seen in
// publication-bias R packages). The JSON export carries two sets of fits: `orthogonal_line` (what the
// page shows) and `sensitivity_grid` (profile fits at publication probabilities 1.0 ... 0.3). The second
// was always fitted with rho.bound = 0.9999 and the automatic starting side, whatever was entered under
// "Advanced selection-model settings", while the same export reported the entered `rho_bound` beside it.
// With rho.bound = 0.3 the grid's fitted rho came out at 0.9999.
//
// Reference: the engine itself. Each grid point must equal AlmCopasCore.profileMLE at that (gamma0,
// gamma1) with the bound and start of the displayed fit; with default settings nothing may change.
// The real page script is run in node (helpers/page-vm.mjs) with timers made immediate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPage } from './helpers/page-vm.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CC = createRequire(import.meta.url)(path.join(here, '../../../../shared/copas-core.js'));
// shared/copas-input.js is left out: its conversion form empties a <select> child by child at load, which the stub DOM cannot model.
const SHARED = ['shared/ma-core.js', 'shared/copas-core.js', 'copas/copas-advanced.js'];
const TE = [0.1, 0.9, 0.5, -0.2, 0.3, 0.05], SE = [0.05, 0.3, 0.2, 0.1, 0.15, 0.08];
const SRC = TE.map((t, i) => t + ', ' + SE[i]).join('\n');

function exported(rhoBound, left) {
  const live = { on: false };
  const p = loadPage('copas/index.html', { shared: SHARED, pick: s => s.includes('AlmCopasCore'),
    globals: { setTimeout: fn => { if (live.on) fn(); return 0; }, performance: { now: () => 0 } } });
  ['par-unadj', 'par-summary', 'par-labels', 'par-titles', 'conv-out'].forEach(id => { p.el(id).firstChild = null; });
  p.el('opt-ngrid').value = '10'; p.el('opt-tau').value = 'REML'; p.el('opt-level').value = '0.95'; p.el('opt-signrsb').value = '0.1';
  p.el('opt-left').value = left; p.el('opt-rhobound').value = rhoBound; p.el('src').value = SRC;
  live.on = true;
  p.fire('btn-run');
  return JSON.parse(JSON.stringify(p.ctx._almLastCopas()));
}

test('with rho.bound = 0.3 no exported fit has |rho| above 0.3', () => {
  const r = exported('0.3', 'auto');
  assert.equal(r.rho_bound, 0.3);
  assert.ok(r.orthogonal_line.every(x => Math.abs(x.rho) <= 0.3 + 1e-12), 'the displayed line honours it');
  const worst = Math.max(...r.sensitivity_grid.map(x => Math.abs(x.rho)));
  assert.ok(worst <= 0.3 + 1e-12, `largest |rho| on the exported grid: ${worst}`);
});

test('each grid point is the engine fit with the bound and starting side of the displayed fit', () => {
  for (const [bound, left] of [['0.3', 'auto'], ['0.5', 'false'], ['', 'false']]) {
    const r = exported(bound, left);
    const start = CC.metaforREML(TE, SE), b = r.rho_bound;
    const rho0 = r.left ? b / 2 : -b / 2;
    r.sensitivity_grid.forEach(g => {
      const f = CC.profileMLE(TE, SE, [g.gamma0, g.gamma1], [start.TE_random, rho0, start.tau], b);
      assert.equal(g.te_adj, f.par[0], `rho.bound ${bound || 'default'}, left ${left}, publprob ${g.publprob}`);
      assert.equal(g.rho, f.par[1]);
    });
  }
});

test('default settings: the exported grid is what it was', () => {
  const r = exported('', 'auto');
  const start = CC.metaforREML(TE, SE);
  const rho0 = Math.sign(CC.eggerEstimate(TE, SE)) === 1 ? 0.9999 / 2 : -0.9999 / 2;
  r.sensitivity_grid.forEach(g => {
    const f = CC.profileMLE(TE, SE, [g.gamma0, g.gamma1], [start.TE_random, rho0, start.tau], 0.9999);
    assert.equal(g.te_adj, f.par[0]); assert.equal(g.rho, f.par[1]); assert.equal(g.tau, f.par[2]);
  });
});
