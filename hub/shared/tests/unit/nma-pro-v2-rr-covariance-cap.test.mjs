import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadNmaPro } from './helpers/nma-pro-vm.mjs';

const R = JSON.parse(readFileSync(new URL('../../../../nma-pro-v2/tests/fixtures/rr-covariance-cap.json', import.meta.url), 'utf8'));
const F = loadNmaPro()('FrequentistNMA');
const options = { reference: 'A', effectMeasure: 'RR', estimator: 'REML', smallStudyCorrection: 'none', zeroCellCorrection: 'haldane' };
const close = (a, b, label, tol = 1e-6) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${label}: page ${a}, R ${b}`);

test('RR zero-event multi-arm covariance equals corrected arm variances, including correlation > .99', () => {
  const m = F.buildMatrices(F.calcEffects(R.input, 'RR', 'haldane'), 'A', options);
  assert.ok(R.correlations.S1 > .99 && R.correlations.S5 < .99);
  for (let i = 0; i < R.yi.length; i++) {
    close(m.y[i], R.yi[i], `y[${i}]`, 1e-12);
    for (let j = 0; j < R.yi.length; j++) close(m.V[i][j], R.V[i][j], `V[${i},${j}]`, 1e-12);
  }
  assert.deepEqual(Array.from(m.keep, (v,i) => v ? i : -1).filter(i => i >= 0), R.keep);
});

test('RR REML agrees with independent stored netmeta and exact-covariance rma.mv at 1e-6', () => {
  const r = F.analyze(R.input, options);
  for (const [name, expected] of Object.entries({ netmeta: R.netmeta, metafor: R.metafor })) {
    close(r.tau2, expected.tau2, `${name} tau2`);
    close(r.heterogeneity.Q, expected.Q, `${name} Q`);
    for (const t of ['B', 'C']) {
      close(r.effects.effects[t].estimate, expected.TE[t], `${name} ${t} TE`);
      close(r.effects.effects[t].se, expected.seTE[t], `${name} ${t} SE`);
    }
  }
});

test('RR exact covariance is invariant to contrast direction and study pivot', () => {
  const reversed = R.input.map(s => ({...s, treatment1:s.treatment2, events1:s.events2,n1:s.n2,
    treatment2:s.treatment1,events2:s.events1,n2:s.n1})).reverse();
  // Relabelling changes the alphabetically selected pivot of each complete study.
  const rename = { A:'Z', B:'B', C:'C' };
  const relabelled = R.input.map(s => ({...s,treatment1:rename[s.treatment1],treatment2:rename[s.treatment2]}));
  for (const [input, reference] of [[reversed,'A'],[relabelled,'Z']]) {
    const r = F.analyze(input,{...options,reference});
    close(r.heterogeneity.Q,R.netmeta.Q,'pivot Q');
    for(const t of ['B','C']) close(r.effects.effects[t].estimate,R.netmeta.TE[t],`pivot ${t}`);
  }
});

test('non-positive-definite kept covariance is refused with the study named, never clipped', () => {
  const rows = F.calcEffects(R.input, 'RR', 'haldane').filter(s => s.name === 'S1' && s.treatment1 === 'A');
  // Check both an indefinite block and an exactly singular block. The old cap
  // silently replaced each with an invertible, but different, sampling model.
  for (const vi of [0.1, 1/0.5 - 1/37.5]) {
    rows.forEach(s => { s.vi = vi; s.se = Math.sqrt(s.vi); });
    assert.throws(() => F.buildMatrices(rows, 'A', options), /S1.*positive.definite/i);
  }
});

test('one study name used for the same two treatments twice is explained, not called non-positive-definite', () => {
  const rows = [{name:'S',treatment1:'A',treatment2:'B',events1:10,n1:50,events2:20,n2:50},{name:'S',treatment1:'A',treatment2:'B',events1:12,n1:60,events2:25,n2:60},{name:'T',treatment1:'A',treatment2:'B',events1:5,n1:40,events2:9,n2:40},{name:'U',treatment1:'A',treatment2:'B',events1:8,n1:40,events2:9,n2:41}];
  assert.throws(() => F.analyze(rows, options), e => e.name === 'InvalidStudyCovariance' && e.study === 'S' && /compares the same two treatments twice/.test(e.message) && /separate trials need separate names/.test(e.message) && !/positive definite/.test(e.message));
});
