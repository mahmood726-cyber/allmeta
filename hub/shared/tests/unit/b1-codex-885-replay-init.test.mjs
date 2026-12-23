// Codex #885 (third round): the generated R replay ran rma(method = "ML") from metafor's own start, and Fisher scoring
// climbed to the boundary mode tau^2 = 0 while the panel (shared ma-core global search) shows the higher maximum.
// yi 6.8, -1.3, 0.3, 0.1; SE 5.43, 0.574, 0.088, 8.13; ML, 95%.
//   panel: tau^2 0.396791187, estimate -0.210221946, CI -1.203021707 to 0.782577816
//   emitted replay at be92acfa, R 4.6.0 / metafor 5.2-1: tau^2 0, estimate 0.264915321, CI 0.094462015 to 0.435368627
//   with tau2.init = the panel's tau^2 (this commit's replay): R gives the panel's fit (see the PR body).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const R = require('../../../../influence/radial-re.js');

const rows = [[6.8, 5.43, 'A'], [-1.3, 0.574, 'B'], [0.3, 0.088, 'C'], [0.1, 8.13, 'D']].map(([te, se, label]) => ({ te, se, label }));

test('ML replay starts R at the panel\'s tau^2 (it stopped at the tau^2 = 0 mode)', () => {
  const rad = R.radial(rows, { model: 'ML', level: 95 });
  assert.ok(Math.abs(rad.tau2 - 0.396791187) < 1e-8, 'panel tau2 ' + rad.tau2);
  assert.ok(Math.abs(rad.beta - -0.210221946) < 1e-8, 'panel estimate ' + rad.beta);
  const code = R.rCall(rows, { model: 'ML', level: 95 });
  const m = /tau2\.init = ([0-9.e+-]+)/.exec(code);
  assert.ok(m, code);
  assert.ok(Math.abs(Number(m[1]) - rad.tau2) < 1e-12);
  for (const model of ['REML', 'EB']) assert.match(R.rCall(rows, { model, level: 95 }), /tau2\.init = /, model);
  for (const model of ['DL', 'PM', 'FE', 'HE', 'HS', 'SJ']) assert.doesNotMatch(R.rCall(rows, { model, level: 95 }), /tau2\.init/, model);
});
