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
