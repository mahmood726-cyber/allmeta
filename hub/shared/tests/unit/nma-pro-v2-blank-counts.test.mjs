// nma-pro-v2: a trial whose group sizes were cleared in the study table entered the network as log OR 0 with variance 0 and outweighed
// every other trial, and a blank number of events was read as 0. Such a row is now left out and named, as the page's own CSV import and
// netmeta do. Reference: R, metafor 4.8, rma(measure = "OR", ai, n1i, ci, n2i, method = "DL") on the three complete trials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro, countsRow } from './helpers/nma-pro-vm.mjs';

const F = loadNmaPro()('FrequentistNMA');
const FULL = [countsRow('S1', 'A', 15, 100, 'B', 25, 100), countsRow('S2', 'A', 12, 90, 'B', 10, 95), countsRow('S3', 'A', 30, 150, 'B', 41, 148)];
const run = (rows, effectMeasure = 'OR') => F.analyze(rows, { reference: 'B', effectMeasure, estimator: 'DL', smallStudyCorrection: 'none' });
const est = r => r.effects.effects.A;

test('a trial with cleared numbers does not change the result of the others', () => {
  for (const measure of ['OR', 'RR', 'RD']) {
    const want = est(run(FULL, measure));
    for (const cleared of [['n1', 'n2'], ['n1'], ['n2'], ['events1'], ['events1', 'n1', 'events2', 'n2']]) for (const blank of ['', null, undefined, ' ']) {
      const row = { ...countsRow('S4', 'A', 40, 120, 'B', 20, 120), ...Object.fromEntries(cleared.map(k => [k, blank])) };
      const [e] = F.calcEffects([row], measure);
      assert.ok(!Number.isFinite(e.yi) && !Number.isFinite(e.vi), `${measure}, ${cleared} cleared: effect ${e.yi}, variance ${e.vi}`);
      assert.equal(e.notComputableReason, 'missing ' + ['events1', 'n1', 'events2', 'n2'].filter(k => cleared.includes(k)).join(', '));
      const got = est(run([...FULL, row], measure));
      assert.ok(Math.abs(got.estimate - want.estimate) < 1e-12 && Math.abs(got.se - want.se) < 1e-12);
    }
  }
});

test('0 events typed as 0 is still a number, and a direct effect needs no counts', () => {
  assert.ok(Number.isFinite(F.calcEffects([countsRow('Z', 'A', 0, 50, 'B', 4, 50)], 'OR')[0].yi));
  assert.equal(F.calcEffects([{ name: 'D', treatment1: 'A', treatment2: 'B', events1: '', n1: '', events2: '', n2: '', yi: -0.2, se: 0.1 }], 'OR')[0].yi, -0.2);
});

// R: meta::pairwise and metafor::escalc(measure = "OR", ai = 20, n1i = 100, ci = 30, n2i = 110) give -0.4054651 (no 0.5 added).
test('a blank count in one arm is not a zero cell: the complete rows of that trial get no 0.5', () => {
  for (const blank of ['', null, undefined]) {
    const rows = [countsRow('M', 'A', 20, 100, 'B', 30, 110), countsRow('M', 'A', 20, 100, 'C', blank, 90), countsRow('M', 'B', 30, 110, 'C', blank, 90)];
    const e = F.calcEffects(rows, 'OR');
    assert.ok(Math.abs(e[0].yi - Math.log((20 / 80) / (30 / 80))) < 1e-12, `${e[0].yi}`);
    assert.ok(!Number.isFinite(e[1].yi) && !Number.isFinite(e[2].yi));
  }
  // a real 0 still corrects every row of the trial, as netmeta does
  const z = F.calcEffects([countsRow('M', 'A', 20, 100, 'B', 30, 110), countsRow('M', 'A', 20, 100, 'C', 0, 90), countsRow('M', 'B', 30, 110, 'C', 0, 90)], 'OR');
  assert.ok(Math.abs(z[0].yi - Math.log((20.5 / 80.5) / (30.5 / 80.5))) < 1e-12);
});

// R: metafor rma.mh(measure = "OR") on the three complete trials.
test('the Mantel-Haenszel panel leaves out a trial with a cleared count', () => {
  const MH = loadNmaPro()('MantelHaenszelNMA'), or = rows => MH.analyze(rows, { effectMeasure: 'OR', reference: 'B' });
  const mh = r => r.mhResults[0];
  const want = mh(or(FULL));
  assert.ok(Math.abs(want.mhEstimate - 0.698865349887) < 1e-6, `${want.mhEstimate}`);
  for (const k of ['events1', 'n1', 'events2', 'n2']) for (const blank of ['', ' ', null]) {
    const got = mh(or([...FULL, { ...countsRow('S4', 'A', 40, 120, 'B', 20, 120), [k]: blank }]));
    assert.deepEqual([got.mhEstimate, got.nStudies], [want.mhEstimate, 3], `${k} = ${JSON.stringify(blank)}`);
  }
});

test('the feasibility check does not call a blank count, or data without counts, a zero-event study', () => {
  const G = loadNmaPro()('NetworkGuardian');
  assert.equal(G.checkRareEvents([...FULL, { ...countsRow('S4', 'A', 40, 120, 'B', 20, 120), events1: '' }]).zeroCount, 0);
  assert.equal(G.checkRareEvents([{ name: 'D', treatment1: 'A', treatment2: 'B', yi: 0.2, se: 0.1 }]).hasRare, false);
  assert.equal(G.checkRareEvents([countsRow('Z', 'A', 0, 50, 'B', 4, 50), countsRow('Y', 'A', '0', 50, 'B', 4, 50)]).zeroCount, 2);
});

test('the zero-cell options do not refuse a multi-arm trial for a blank count, in either arm of a row', () => {
  const rows = c => [countsRow('M', 'A', 20, 100, 'B', 30, 110), countsRow('M', 'A', 20, 100, 'C', c, 90), countsRow('M', 'C', c, 90, 'B', 30, 110)];
  for (const option of ['tacc', 'reciprocal', 'sweeting']) {
    for (const blank of ['', ' ', null, undefined]) assert.deepEqual([...F.zeroCellOptionProblems(rows(blank), 'OR', option)], [], `${option}, ${JSON.stringify(blank)}`);
    assert.deepEqual([...F.zeroCellOptionProblems(rows(0), 'OR', option)], ['M']);
  }
});
