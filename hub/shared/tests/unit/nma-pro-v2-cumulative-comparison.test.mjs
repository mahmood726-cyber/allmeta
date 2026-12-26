// nma-pro-v2 (NMA Pro v8.0): the cumulative analysis must estimate ONE comparison and must not depend on the
// direction a row is typed in. Runs the page's own CumulativeNMA (main inline script, node:vm).
// Reference values: R 4.5.1, common-effect network GLS written out in base R (solve(t(X) W X) t(X) W y on the rows
// up to each year, treatment contrasts against A).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro, effectRow } from './helpers/nma-pro-vm.mjs';

const get = loadNmaPro();
const Cum = get('CumulativeNMA');
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b}`);

const RAW = [['ab1','B','A',-0.42,0.12,1991],['ab2','B','A',-0.01,0.15,1993],['ab3','B','A',-0.53,0.10,1995],['ab4','B','A',0.25,0.14,1997],
  ['ab5','B','A',-0.02,0.11,1999],['ab6','B','A',0.41,0.13,2001],['ac1','C','A',-0.95,0.13,1992],['ac2','C','A',-0.51,0.12,1994],
  ['ac3','C','A',-1.0,0.16,1996],['ac4','C','A',-0.44,0.11,1998],['ac5','C','A',-0.3,0.14,2000],['ac6','C','A',-0.3,0.12,2002],
  ['bc1','C','B',-0.52,0.12,2003],['bc2','C','B',-0.2,0.15,2004],['bc3','C','B',-0.81,0.13,2005],['dc1','D','C',0.35,0.14,2006],
  ['dc2','D','C',0.0,0.12,2007],['da1','D','A',-0.4,0.15,2008],['da2','D','A',0.15,0.13,2009]];
const rows = (flip = () => false) => RAW.map(([name, t1, t2, yi, se, year], i) =>
  flip(i) ? effectRow(name, t2, t1, -yi, se, { year }) : effectRow(name, t1, t2, yi, se, { year }));
const run = (data, opts = {}) => Cum.analyze(data, { effectMeasure: 'SMD', reference: 'A', ...opts });

// R: year, B vs A estimate, SE (steps where B vs A is estimable: every year from 1991)
const R_B = [[1991,-0.42,0.12],[1992,-0.42,0.12],[1993,-0.26,0.0937042571332],[1994,-0.26,0.0937042571332],[1995,-0.386233766234,0.0683763458758],
  [1996,-0.386233766234,0.0683763458758],[1997,-0.263697838648,0.0614400272844],[1998,-0.263697838648,0.0614400272844],
  [1999,-0.205749083689,0.0536400163033],[2000,-0.205749083689,0.0536400163033],[2001,-0.116168137862,0.0495848823335],
  [2002,-0.116168137862,0.0495848823335],[2003,-0.10508422849,0.0463631496519],[2004,-0.122646275562,0.0449988265548],
  [2005,-0.0925274324403,0.0436554018843],[2006,-0.0925274324403,0.0436554018843],[2007,-0.0925274324403,0.0436554018843],
  [2008,-0.0920526211702,0.0435269163634],[2009,-0.0822157678371,0.0434441038138]];
// R: C vs A at selected years
const R_C = { 1992: [-0.95, 0.13], 1994: [-0.712428115016, 0.0881764133553], 2002: [-0.548009277749, 0.0519322514764],
  2003: [-0.560167461284, 0.0482184113536], 2005: [-0.573941286554, 0.0450747041636], 2009: [-0.539395221246, 0.0427219704458] };

test('each step is the common-effect network estimate of B vs A from the studies so far (R reference)', () => {
  const r = run(rows(), { treatment: 'B' });
  assert.equal(r.comparison, 'B vs A');
  const byYear = Object.fromEntries(r.cumulative.map(c => [c.year, c]));
  for (const [year, est, se] of R_B) {
    assert.ok(byYear[year], `a step for ${year}`);
    close(byYear[year].estimate, est, 1e-9, `B vs A in ${year}`);
    close(byYear[year].se, se, 1e-9, `SE in ${year}`);
  }
});

test('the default comparison is the treatment with the most rows against the reference, and is named', () => {
  const r = run(rows());
  assert.equal(r.treatment, 'C');
  assert.equal(r.reference, 'A');
  assert.match(r.interpretation, /C vs A/);
  assert.equal(r.cumulative[0].year, 1992, 'no step before C vs A is estimable');
  const byYear = Object.fromEntries(r.cumulative.map(c => [c.year, c]));
  for (const [year, [est, se]] of Object.entries(R_C)) {
    close(byYear[year].estimate, est, 1e-9, `C vs A in ${year}`);
    close(byYear[year].se, se, 1e-9, `SE in ${year}`);
  }
});

test('the curve does not change when rows are typed the other way round or in another order', () => {
  const base = run(rows(), { treatment: 'B' });
  for (const [what, data] of Object.entries({ 'every row reversed': rows(() => true), 'odd rows reversed': rows(i => i % 2 === 1), 'rows in reverse order': rows().reverse() })) {
    const r = run(data, { treatment: 'B' });
    assert.equal(r.cumulative.length, base.cumulative.length, what);
    r.cumulative.forEach((c, i) => {
      assert.equal(c.year, base.cumulative[i].year, what);
      close(c.estimate, base.cumulative[i].estimate, 1e-9, `estimate ${c.year}, ${what}`);
      close(c.se, base.cumulative[i].se, 1e-9, `SE ${c.year}, ${what}`);
    });
  }
});

test('a comparison of two other treatments does not move the first steps of B vs A (it was averaged in)', () => {
  // main: B vs A (-0.5) and D vs C (+2.0) were averaged to +0.75 and shown as "the" effect
  const data = [effectRow('s1', 'B', 'A', -0.5, 0.1, { year: 2001 }), effectRow('s2', 'D', 'C', 2.0, 0.1, { year: 2002 }),
    effectRow('s3', 'B', 'A', -0.5, 0.1, { year: 2003 })];
  const r = run(data);
  assert.equal(r.comparison, 'B vs A');
  r.cumulative.forEach(c => close(c.estimate, -0.5, 1e-9, `B vs A in ${c.year}`));
  assert.equal(r.cumulative.at(-1).nStudiesUsed, 2, 'the D vs C study is not connected to the reference and is not used');
});

test('the rows of a three-arm study enter together', () => {
  const data = [effectRow('two', 'B', 'A', -0.4, 0.2, { year: 2000 }),
    effectRow('three', 'B', 'A', -0.6, 0.2, { year: 2005 }), effectRow('three', 'C', 'A', -1.0, 0.2, { year: 2005 }), effectRow('three', 'C', 'B', -0.4, 0.2, { year: 2005 })];
  const r = run(data, { treatment: 'B' });
  assert.equal(r.cumulative.length, 2);
  assert.equal(r.cumulative[1].nStudies, 2);
  const full = get('FrequentistNMA').analyze(data, { reference: 'A', effectMeasure: 'SMD', estimator: 'FE', smallStudyCorrection: 'none', predictionIntervals: false });
  close(r.cumulative[1].estimate, full.effects.effects.B.estimate, 1e-12, 'last step = the full common-effect network estimate');
});
