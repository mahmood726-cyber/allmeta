// Copas page: results that stay on screen after the study list is edited must be marked as belonging to
// the earlier list.
//
// Fault class: state (results that persist after inputs change; found while checking the page against
// fault classes seen in publication-bias R packages). The page refits only when "Fit" is pressed or an
// option changes (a fit takes seconds), so after an edit of the study list the adjusted estimate, the
// table, the plot and the export all still describe the previous list, and nothing said so. The
// outcome-reporting-bias panel on the same page already clears itself on such an edit.
//
// The real page script is run in node (helpers/page-vm.mjs) with timers made immediate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

// shared/copas-input.js is left out: its conversion form empties a <select> child by child at load, which the stub DOM cannot model.
const SHARED = ['shared/ma-core.js', 'shared/copas-core.js', 'copas/copas-advanced.js'];
const A = '0.25, 0.08\n0.18, 0.10\n0.40, 0.15\n0.30, 0.09\n0.12, 0.07\n0.55, 0.20';
const B = '0.1, 0.05\n0.9, 0.3\n0.5, 0.2\n-0.2, 0.1\n0.3, 0.15\n0.05, 0.08';

function page() {
  const live = { on: false };
  const p = loadPage('copas/index.html', { shared: SHARED, pick: s => s.includes('AlmCopasCore'),
    globals: { setTimeout: fn => { if (live.on) fn(); return 0; }, performance: { now: () => 0 } } });
  // the stub DOM has no child lists: an element the page empties child by child must report none
  ['par-unadj', 'par-summary', 'par-labels', 'par-titles', 'conv-out'].forEach(id => { p.el(id).firstChild = null; });
  p.el('opt-ngrid').value = '10'; p.el('opt-tau').value = 'REML'; p.el('opt-signrsb').value = '0.1'; p.el('opt-level').value = '0.95';
  p.el('opt-left').value = 'auto';
  live.on = true;
  return p;
}

test('an edited study list marks the displayed results as belonging to the earlier list', () => {
  const p = page();
  p.el('src').value = A; p.fire('btn-run');
  const shown = text(p.el('summary').innerHTML);
  assert.match(shown, /Copas-adjusted effect/);
  assert.notEqual(p.el('stale-note').style.display, 'block', 'no note right after a fit');

  p.el('src').value = B; p.fire('src', 'input');
  assert.equal(text(p.el('summary').innerHTML), shown, 'the numbers themselves are not touched');
  assert.equal(p.el('stale-note').style.display, 'block');
  assert.match(p.el('stale-note').textContent, /edited/i);
  assert.match(p.el('stale-note').textContent, /earlier|previous/i);

  // typing the fitted list back removes the note
  p.el('src').value = A; p.fire('src', 'input');
  assert.notEqual(p.el('stale-note').style.display, 'block');

  // and so does a new fit
  p.el('src').value = B; p.fire('src', 'input'); p.fire('btn-run');
  assert.notEqual(p.el('stale-note').style.display, 'block');
  assert.notEqual(text(p.el('summary').innerHTML), shown);
});

test('the export says so too', () => {
  const p = page();
  p.el('src').value = A; p.fire('btn-run');
  assert.equal(p.ctx._almLastCopas().input_edited_since_fit, false);
  p.el('src').value = B; p.fire('src', 'input');
  assert.equal(p.ctx._almLastCopas().input_edited_since_fit, true);
});

test('the page has the note element', () => {
  assert.match(page().html, /id="stale-note"/);
});
