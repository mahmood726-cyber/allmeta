// RoBMA 5.0.0 fault-register benchmark, lane B, fault class F3 (factor levels in a no-intercept design), neighbouring
// fault found on the everything-model page (`~ 0 + outcome + factor(time)`): a level whose label is empty is
// dropped without a word.
//  * Page: a row with an empty time, study or outcome field ("S1,,pain,2.1,0.02") was read, then removed inside the
//    engine. With four of ten rows like that the page reported "Time periods 1", pain 2.5500, func 1.5000 and no
//    message, although the page states that every line that is not analysed is named.
//  * Engine: a numeric time (or study, or outcome) code of 0 was dropped the same way (`r.study && r.outcome && r.time`),
//    so the reference period silently became the next one and every outcome mean moved by that period's effect.
// Independent reference (python 3 + numpy, 24 Dec 2026): ML-GLS by hand on the 10 rows with the first period given a
// label ("0"): design [pain, func, period 1], V = diag(v) + tau2 * J within study, tau2 by golden-section search on
// the profile -2 log-likelihood (it rises from tau2 = 0, so tau2 = 0): pain 2.0170053476 (SE 0.0916865154), func 0.9629946524 (SE 0.0916865154),
// period 1 effect 0.5348663102 (SE 0.1000534616).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';

const EM = createRequire(import.meta.url)('../../../../shared/everything-model.js');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: page ${a}, reference ${b}`);
const DATA = [['S1', '0', 'pain', 2.1, 0.02], ['S1', '1', 'pain', 2.6, 0.02], ['S2', '0', 'pain', 1.9, 0.03], ['S2', '1', 'pain', 2.4, 0.02], ['S3', '0', 'func', 1.0, 0.02],
  ['S3', '1', 'func', 1.5, 0.02], ['S4', '0', 'func', 0.9, 0.03], ['S4', '1', 'func', 1.6, 0.03], ['S5', '1', 'pain', 2.7, 0.03], ['S5', '1', 'func', 1.4, 0.03]];
const REF = { pain: [2.0170053476, 0.0916865154], func: [0.9629946524, 0.0916865154], gamma1: [0.5348663102, 0.1000534616] };
const page = () => { const p = loadPage('everything-model/index.html', { shared: ['shared/everything-model.js'], pick: (s) => /AlmEverythingModel\.fit/.test(s) }); p.el('f-bias-scale').value = '0'; return p; };
const fit = (p, text) => { p.el('src').value = text; p.fire('btn-run'); };
const csv = (emptyTime) => 'study,time,outcome,yi,vi\n' + DATA.map(r => [r[0], emptyTime && r[1] === '0' ? '' : r[1], r[2], r[3], r[4]].join(',')).join('\n');

test('page: rows with an empty time label are named as not analysed, not dropped in silence', () => {
  const p = page();
  fit(p, csv(true));
  const t = p.el('input-issues').textContent;
  for (const n of [2, 4, 6, 8]) assert.match(t, new RegExp('line ' + n + ': no time label'), 'line ' + n + ' is named; issues shown: "' + t + '"');
  assert.doesNotMatch(t, /line (3|5|7|9|10|11):/);
});

test('page: an empty study or outcome label is named too', () => {
  const p = page();
  fit(p, csv(false) + '\n,1,pain,2.5,0.02\nS6,1,,2.5,0.02');
  const t = p.el('input-issues').textContent;
  assert.match(t, /line 12: no study label/); assert.match(t, /line 13: no outcome label/);
  assert.equal(p.ctx.__almLastEverything(), null);
  assert.equal(p.el('qs:#mu tbody').innerHTML, '');
});

test('page: with the first period labelled, the fit equals the hand ML-GLS reference', () => {
  const p = page();
  fit(p, csv(false));
  assert.equal(p.el('input-issues').textContent, '');
  const r = p.ctx.__almLastEverything();
  near(r.mu.pain.estimate, REF.pain[0], 5e-7, 'pain'); near(r.mu.pain.se, REF.pain[1], 5e-7, 'SE pain');
  near(r.mu.func.estimate, REF.func[0], 5e-7, 'func'); near(r.mu.func.se, REF.func[1], 5e-7, 'SE func');
  near(r.gamma['1'].estimate, REF.gamma1[0], 5e-7, 'period 1'); near(r.gamma['1'].se, REF.gamma1[1], 5e-7, 'SE period 1');
});

test('engine: a numeric code 0 for time, study or outcome is a label, not a missing value', () => {
  const rows = DATA.map(r => ({ study: r[0], time: +r[1], outcome: r[2], yi: r[3], vi: r[4] }));
  for (const f of [EM.fit(rows, {}), EM.fitOutcomeVar(rows, {})]) {
    assert.equal(f.ok, true);
    assert.deepEqual(f.times.map(String), ['0', '1'], 'both periods are kept');
    assert.equal(String(f.ref_time), '0');
  }
  const f = EM.fit(rows, {});
  near(f.mu.pain.estimate, REF.pain[0], 5e-7, 'pain'); near(f.mu.func.estimate, REF.func[0], 5e-7, 'func'); near(f.gamma['1'].estimate, REF.gamma1[0], 5e-7, 'period 1');
  const g = EM.fit(DATA.map((r, i) => ({ study: +r[0].slice(1) - 1, time: r[1], outcome: r[2] === 'pain' ? 0 : 1, yi: r[3], vi: r[4] })), {});
  assert.equal(g.studies.length, 5); assert.deepEqual(Object.keys(g.mu), ['0', '1']);
  near(g.mu['0'].estimate, REF.pain[0], 5e-7, 'outcome coded 0');
  // a missing label is still not a level
  assert.equal(EM.fit(rows.concat([{ study: 'S9', time: null, outcome: 'pain', yi: 9, vi: 0.01 }, { study: 'S9', time: '', outcome: 'pain', yi: 9, vi: 0.01 }]), {}).times.length, 2);
});
