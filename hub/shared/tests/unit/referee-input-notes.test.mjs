// Inputs that were read one way without saying so: each page now says how it read them. No computed number changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);

test('rve-meta: a headerless third column is read as a variance, and the result says so', () => {
  require('../../../../shared/stats-qt.js'); require('../../../../shared/rve.js');
  const E = require('../../../../shared/rve-extras.js');
  assert.match(E.parseStudies('A,0.1,0.2\nB,0.2,0.2').columnNote, /column 3 was read as the sampling variance/);
  assert.equal(E.parseStudies('study,yi,vi\nA,0.1,0.2\nB,0.2,0.2').columnNote, null);
  assert.equal(E.parseStudies('study,yi,se\nA,0.1,0.2\nB,0.2,0.2').columnNote, null);
});

test('umbrella-overlap: ids that look the same but are written differently are named', () => {
  const U = require('../../../../shared/umbrella-overlap-v1.js');
  const look = t => U.lookAlikes(U.parseReviews(t));
  assert.deepEqual(look('A: NCT001, 10.1/AbC, Smith 2010\nB: nct001, https://doi.org/10.1/abc, smith 2010'),
    [['NCT001', 'nct001'], ['10.1/AbC', 'https://doi.org/10.1/abc'], ['Smith 2010', 'smith 2010']]);
  assert.deepEqual(look('A: PMID: 101, 102\nB: 103'.replace('PMID: 101', 'PMID 101') + ', 101'), [['PMID 101', '101']]);
  assert.deepEqual(look('A: 101, 102\nB: 101, 1020, constructor, __proto__'), []);
  const p = loadPage('umbrella-overlap/index.html', { shared: ['shared/umbrella-overlap-v1.js', 'umbrella-overlap/matrix-view.js'] });
  p.el('f-data').value = 'A: X1, X2\nB: x1, X3'; p.fire('f-data', 'input');
  assert.match(p.el('result').innerHTML, /X1 \/ x1/);
});

const transit = src => {
  const p = loadPage('transitivity/index.html', { shared: ['shared/transitivity-v1.js'] });
  p.el('f-transit').value = src; p.fire('f-transit', 'input');
  return p.el('header-note');
};
test('transitivity: a first line that is a trial is reported, a header is not', () => {
  assert.match(transit('A1, sema, 57, 46\nA2, tirz, 58, 45\nA3, tirz, 58, 45').textContent, /looks like a trial, not a header/);
  assert.equal(transit('trial, node, age, bmi\nA1, sema, 57, 46\nA2, tirz, 58, 45').hidden, true);
});

test('tsa: a negative target effect is refused with the reason', () => {
  const p = loadPage('tsa/index.html', { shared: ['shared/ma-core.js', 'shared/sequential-ma.js', 'shared/upper-tail.js'] });
  const set = d => {
    for (const [k, v] of Object.entries({ 'f-data': 'A, -0.3, 0.1\nB, -0.2, 0.1', 'f-delta': d, 'f-alpha': '0.05', 'f-power': '0.8', 'f-ris-mode': 'auto', 'f-diversity': '1', 'f-model': 'FE' })) p.el(k).value = v;
    p.fire('f-delta', 'input'); return p.el('warn-banner').innerHTML;
  };
  assert.match(set('-0.29'), /must be above 0.*enter 0\.29/);
  assert.doesNotMatch(set('0.29'), /must be above 0/);
});

test('km-reconstructor: "survival, time" columns are refused, a normal curve is not', () => {
  const p = loadPage('km-reconstructor/index.html', { shared: ['shared/km-guyot-v1.js'], pick: s => s.includes('function parseCurve') });
  const run = curve => p.ctx.__almKM(curve, '0,100\n6,60', undefined, 'heuristic');
  assert.throws(() => run('1,0\n0.9,3\n0.7,6\n0.5,12'), /survival, time/);
  assert.doesNotThrow(() => run('0,1\n3,0.9\n6,0.7\n12,0.5'));
  assert.doesNotThrow(() => p.ctx.__almKM('0,100\n0.25,80\n0.5,40\n1,0', '0,100\n0.5,40', undefined, 'heuristic'), 'time in years, survival in percent, down to 0');
  assert.doesNotThrow(() => p.ctx.__almKM('0.1,90\n0.25,80\n0.5,40\n1,0', '0,100\n0.5,40', undefined, 'heuristic'), 'the same without a row at time 0');
});

test('tsa: one render solves the boundaries once, not once for the numbers and again for the plot', () => {
  const p = loadPage('tsa/index.html', { shared: ['shared/ma-core.js', 'shared/sequential-ma.js', 'shared/upper-tail.js'] });
  const S = p.ctx.AlmSequentialMA, solve = S.computeBoundary; let n = 0;
  S.computeBoundary = (...a) => { n++; return solve(...a); };
  for (const [k, v] of Object.entries({ 'f-data': 'A, -0.3, 0.2\nB, -0.2, 0.2\nC, -0.25, 0.2', 'f-delta': '0.29', 'f-alpha': '0.05', 'f-power': '0.8', 'f-ris-mode': 'auto', 'f-diversity': '1', 'f-model': 'FE' })) p.el(k).value = v;
  p.fire('f-delta', 'input');
  assert.equal(n, 1);
});

test('examples that carry real trial or drug names say that the numbers are illustrative', () => {
  const p = loadPage('transportability/index.html', { shared: ['shared/ma-core.js', 'shared/transportability-v1.js', 'transportability/page-plot.js', 'transportability/page-export.js'] });
  p.el('example-note').hidden = true; p.fire('btn-example');
  assert.equal(p.el('example-note').hidden, false);
  assert.match(p.html, /id="example-note"[^>]*>Illustrative numbers.*not the published results of those trials/);
  assert.match(loadPage('grade-sof/index.html').html, /id="example-note"[^>]*>Illustrative numbers.*not taken from a published review/);
});

test('the example label follows the data on screen, not the last button pressed', () => {
  const t = loadPage('transportability/index.html', { shared: ['shared/ma-core.js', 'shared/transportability-v1.js', 'transportability/page-plot.js', 'transportability/page-export.js'] });
  t.fire('btn-example'); assert.equal(t.el('example-note').hidden, false);
  t.el('f-data').value = 'A, -1, 0.5, 30\nB, -2, 0.5, 33\nC, -3, 0.4, 37'; t.fire('f-data', 'input');
  assert.equal(t.el('example-note').hidden, true, 'own rows are not called illustrative');
  // grade-sof opens with the example on the first visit; a saved table of one's own is not the example.
  const g = storage => { const p = loadPage('grade-sof/index.html', { storage }); return p.el('example-note').hidden; };
  assert.equal(g({}), false, 'first visit');
  const key = /LS_KEY\s*=\s*["']([^"']+)/.exec(loadPage('grade-sof/index.html').html)[1];
  assert.equal(g({ [key]: JSON.stringify({ title: 'Mine', outcomes: [{ outcome: 'Death', effect: '0.9', ciLo: '0.7', ciHi: '1.2' }] }) }), true, 'own table');
});

test('cross-design: the page advises choosing the method before seeing the results', () => {
  const html = loadPage('cross-design/index.html', { shared: ['shared/ma-core.js', 'shared/cross-design.js'] }).html;
  assert.match(html, /choose the main method before you see the results/);
  assert.doesNotMatch(html, /use the most efficient/);
});
