// Related-package register, lane dta: neighbour found while probing zero cells (not a register row).
//
// A study with no diseased participants (TP = 0 and FN = 0) has no information on sensitivity. mada's checkdata()
// stops only at three or more zero cells, so reitsma() adds 0.5 to the cells and pools a "sensitivity" of
// 0.5/1 = 0.5 with variance 1/0.5 + 1/0.5 = 4 on the logit scale. shared/dta-bivariate.js does the same (as do
// dta-sroc, hsroc and the HTA module, which use it). The same holds for a study with no non-diseased participants
// (FP = 0 and TN = 0) and specificity.
// Decision (24 Dec 2026): the page copies mada on purpose, so the numbers are KEPT; the fit reports the studies in
<<<<<<< Updated upstream
// fit.emptyGroupStudies and hsroc shows a note that names them. dta-sroc refuses such a row at input (main page and
// extras panel), so it has nothing to note; dta-glmm uses the exact binomial likelihood and no correction.
=======
// fit.emptyGroupStudies and dta-sroc and hsroc show a note that names them.
>>>>>>> Stashed changes
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const BASE = [[80, 40, 20, 160], [95, 5, 5, 95], [60, 30, 40, 170], [88, 12, 12, 88], [70, 50, 30, 150], [92, 8, 8, 192]].map((a) => ({ tp: a[0], fp: a[1], fn: a[2], tn: a[3] }));
const CASES = [['no diseased participants', { tp: 0, fp: 3, fn: 0, tn: 20 }, 'diseased', 'sensitivity'], ['no non-diseased participants', { tp: 12, fp: 0, fn: 3, tn: 0 }, 'non-diseased', 'specificity']];

for (const [what, extra, group, measure] of CASES) {
  test(`a study with ${what} is reported in fit.emptyGroupStudies`, () => {
    for (const method of ['reml', 'ml', 'fixed', 'mm', 'vc']) for (const correctionControl of ['all', 'single']) {
      const f = B.fit([...BASE.slice(0, 2), extra, ...BASE.slice(2)], { method, correctionControl });
      assert.deepEqual(JSON.parse(JSON.stringify(f.emptyGroupStudies)), [{ index: 2, group, measure }], method + ' ' + correctionControl);
    }
  });
}

test('the numbers are kept: the empty group is still pooled as 0.5, as mada::reitsma does', () => {
  // values of main before this change (PR #1651 body): six studies, then the same six plus TP 0, FP 3, FN 0, TN 20
  const without = B.fit(BASE), f = B.fit([CASES[0][1], ...BASE]);
  assert.ok(Math.abs(without.sens - 0.8367) < 5e-5 && Math.abs(without.spec - 0.8829) < 5e-5, `${without.sens} ${without.spec}`);
  assert.ok(Math.abs(f.sens - 0.8254) < 5e-5 && Math.abs(f.spec - 0.8754) < 5e-5, `${f.sens} ${f.spec}`);
  // what the correction makes of the empty group, by hand: (0 + 0.5) / (0 + 0.5 + 0 + 0.5) = 0.5, logit 0,
  // variance 1/0.5 + 1/0.5 = 4. A fixed-effect fit of four such studies and nothing else pools exactly 0.5.
  const four = B.fit(Array.from({ length: 4 }, (_, i) => ({ tp: 0, fn: 0, fp: 10 + i, tn: 90 })), { method: 'fixed' });
  assert.ok(Math.abs(four.sens - 0.5) < 1e-12 && Math.abs(four.vcov[0][0] - 4 / 4) < 1e-12);
  assert.equal(four.emptyGroupStudies.length, 4);
});

test('no flag without an empty group: zero cells alone, and the mada example data sets', () => {
  assert.deepEqual(B.fit(BASE).emptyGroupStudies.length, 0);
  assert.equal(B.fit([{ tp: 0, fp: 3, fn: 5, tn: 20 }, { tp: 9, fp: 0, fn: 1, tn: 30 }, ...BASE]).emptyGroupStudies.length, 0, 'a zero cell is not an empty group');
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(readFileSync(new URL('../../../../dta-sroc/example-datasets.js', import.meta.url), 'utf8'), ctx);
  for (const [name, ex] of Object.entries(ctx.window.DTA_EXAMPLES)) {
    const rows = ex.data.split('\n').map((l) => { const p = l.split(',').map((v) => v.trim()); return { tp: +p[1], fp: +p[2], fn: +p[3], tn: +p[4] }; });
    assert.equal(B.fit(rows).emptyGroupStudies.length, 0, name);
  }
});

test('the note names the studies, says there is no information, and says mada pools it the same way', () => {
  assert.equal(B.emptyGroupNote([], []), '');
  const rows = [CASES[0][1], ...BASE, CASES[1][1]], labels = ['Alpha 2001', 'b', 'c', 'd', 'e', 'f', 'g', 'Omega 2020'];
  const note = B.emptyGroupNote(B.fit(rows).emptyGroupStudies, labels);
  assert.match(note, /This study has no diseased participants \(TP \+ FN = 0\): Alpha 2001\./);
  assert.match(note, /This study has no non-diseased participants \(FP \+ TN = 0\): Omega 2020\./);
  assert.match(note, /carries no information on sensitivity/); assert.match(note, /carries no information on specificity/);
  assert.match(note, /mada::reitsma pools it the same way/);
  assert.match(B.emptyGroupNote([{ index: 3, group: 'diseased', measure: 'sensitivity' }], []), /: study 4\./, 'falls back to the row number');
});

const csv = (rows) => rows.map((r, i) => `${r.label || 'S' + (i + 1)}, ${r.tp}, ${r.fp}, ${r.fn}, ${r.tn}`).join('\n');

test('hsroc page shows the note for such data only (bivariate fit and the 3-study fallback)', () => {
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: (s) => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data: csv(BASE), title: 't' });
  assert.doesNotMatch(p.el('summary-wrap').innerHTML, /empty-group-note|carries no information/);
  p.ctx.__almRestore({ data: csv([{ label: 'Empty 2019', ...CASES[0][1] }, ...BASE]), title: 't' });
  const t = text(p.el('summary-wrap').innerHTML);
  assert.match(p.el('summary-wrap').innerHTML, /id="empty-group-note"/);
  assert.match(t, /no diseased participants \(TP \+ FN = 0\): Empty 2019\..*carries no information on sensitivity.*mada::reitsma pools it the same way/);
  p.ctx.__almRestore({ data: csv([{ label: 'Empty 2019', ...CASES[1][1] }, ...BASE.slice(0, 2)]), title: 't' });
  assert.match(text(p.el('summary-wrap').innerHTML), /no non-diseased participants \(FP \+ TN = 0\): Empty 2019\./);
});

<<<<<<< Updated upstream
test('dta-sroc already refuses such a row before any fit (main page and extras panel), so it needs no note', () => {
  const html = readFileSync(new URL('../../../../dta-sroc/index.html', import.meta.url), 'utf8');
  assert.match(html, /TP \+ FN and FP \+ TN must both be positive safe-integer denominators/);
  assert.match(readFileSync(new URL('../../../../dta-sroc/plus-ui.js', import.meta.url), 'utf8') + readFileSync(new URL('../../../../dta-sroc/plus.js', import.meta.url), 'utf8'), /Each study needs diseased and non-diseased participants/);
});

test('dta-glmm does not share the path: exact binomial likelihood, an empty group adds nothing to that measure', () => {
  const G = require('../../../../shared/dta-glmm.js');
  const a = G.fit(BASE), b = G.fit([CASES[0][1], ...BASE]);
  assert.equal(b.nobs, a.nobs + 1, 'the empty diseased group is not counted as an observation; the non-diseased group is');
  // the study still enters through its specificity; sensitivity moves only through the between-study correlation
  assert.ok(Math.abs(b.sens.estimate - a.sens.estimate) < 0.002, `${a.sens.estimate} -> ${b.sens.estimate}`);
  const src = readFileSync(new URL('../../../../shared/dta-glmm.js', import.meta.url), 'utf8');
  assert.match(src, /no continuity correction, zero cells are kept/);
=======
test('dta-sroc page puts the note in its Notes list (and in the exported warnings) through the engine flag', () => {
  const html = readFileSync(new URL('../../../../dta-sroc/index.html', import.meta.url), 'utf8');
  assert.match(html, /if \(b && b\.emptyGroupStudies && b\.emptyGroupStudies\.length\) out\.warnings\.push\(B\.emptyGroupNote\(b\.emptyGroupStudies, studies\.map\(s => s\.label\)\)\);/);
  assert.match(html, /extras\.push\(\.\.\.a\.warnings\);/); assert.match(html, /warnings: a\.warnings,/);
>>>>>>> Stashed changes
});
