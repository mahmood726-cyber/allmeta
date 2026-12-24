// Copas page: a residual-bias level (sign.rsb) that is out of range must not be replaced by 0.1 in silence.
//
// Fault class: options silently ignored / range checks that never run (found while checking the page
// against fault classes seen in publication-bias R packages; metasens::copas never runs its rho.bound
// range check). The page read sign.rsb with
//   Number.isFinite(v) && v > 0 && v < 1 ? v : 0.1
// so a typed 5, 0, 1 or -0.2 gave a fit at 0.1 with nothing on screen naming the level used.
// metasens itself stops on such a value (chklevel: "must be a numeric between 0 and 1").
// A blank field keeps the documented default 0.1.
//
// The real page script is run in node (helpers/page-vm.mjs) with timers made immediate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

// shared/copas-input.js is left out: its conversion form empties a <select> child by child at load, which the stub DOM cannot model.
const SHARED = ['shared/ma-core.js', 'shared/copas-core.js', 'copas/copas-advanced.js'];
const A = '0.25, 0.08\n0.18, 0.10\n0.40, 0.15\n0.30, 0.09\n0.12, 0.07\n0.55, 0.20\n0.22, 0.08\n0.32, 0.12\n0.45, 0.17\n0.28, 0.10';

function page(signRsb) {
  const live = { on: false };
  const p = loadPage('copas/index.html', { shared: SHARED, pick: s => s.includes('AlmCopasCore'),
    globals: { setTimeout: fn => { if (live.on) fn(); return 0; }, performance: { now: () => 0 } } });
  ['par-unadj', 'par-summary', 'par-labels', 'par-titles', 'conv-out'].forEach(id => { p.el(id).firstChild = null; });
  p.el('opt-ngrid').value = '10'; p.el('opt-tau').value = 'REML'; p.el('opt-level').value = '0.95'; p.el('opt-left').value = 'auto';
  p.el('opt-signrsb').value = signRsb; p.el('src').value = A;
  live.on = true;
  p.fire('btn-run');
  return p;
}

for (const bad of ['5', '0', '1', '-0.2', 'abc', '0.1x']) {
  test(`sign.rsb typed as "${bad}" is refused, not fitted at 0.1`, () => {
    const p = page(bad), shown = text(p.el('summary').innerHTML);
    assert.match(shown, /^No fit/);
    assert.match(shown, /sign\.rsb/);
    assert.match(shown, /between 0 and 1/);
    assert.equal(p.ctx._almLastCopas(), null);
  });
}

test('a blank field uses the default 0.1; a valid value is used and named', () => {
  const blank = page(''), dflt = page('0.1'), half = page('0.5');
  assert.equal(blank.ctx._almLastCopas().sign_rsb, 0.1);
  assert.equal(text(blank.el('summary').innerHTML), text(dflt.el('summary').innerHTML));
  assert.equal(half.ctx._almLastCopas().sign_rsb, 0.5);
  // the level in force is shown beside the residual-bias p-value it is compared with
  assert.match(text(half.el('summary').innerHTML), /sign\.rsb 0\.5/);
  assert.match(text(dflt.el('summary').innerHTML), /sign\.rsb 0\.1/);
});
