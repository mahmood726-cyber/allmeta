// HTA frontierMeta.js DataFabricationDetection against R.
// Reference values: hta-frontier-fabrication-r-validation.R (rsprite2 0.2.1 GRIM_test and
// GRIMMER_test; an exact base-R dynamic programme, checked against full enumeration, for
// the SPRITE question; stats::pt / stats::pf for the statcheck p values).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const ref = JSON.parse(readFileSync(path.join(here, 'hta-frontier-fabrication-r-validation.json'), 'utf8'));
const det = new F.DataFabricationDetection();

test('GRIM agrees with rsprite2::GRIM_test on 600 cases', () => {
  const g = ref.grim; const bad = [];
  for (let i = 0; i < g.n.length; i++) {
    const out = det.grim([{ id: 's', mean: g.mean[i], n: g.n[i] }], { decimals: g.decimals[i] });
    if (out.results[0].isPossible !== g.ok[i]) bad.push([g.mean[i], g.n[i], g.decimals[i], g.ok[i]]);
  }
  assert.equal(bad.length, 0, `${bad.length} disagreements, first: ${JSON.stringify(bad.slice(0, 5))}`);
});

test('GRIM: 10/3 reported as 3.33 is consistent, 2.53 with n = 10 is not', () => {
  const out = det.grim([{ id: 'a', mean: 3.33, n: 3 }, { id: 'b', mean: 2.53, n: 10 }], { decimals: 2 });
  assert.deepEqual(out.results.map(r => r.flag), ['OK', 'INCONSISTENT']);
});

test('GRIMMER agrees with rsprite2::GRIMMER_test on 900 cases', () => {
  const g = ref.grimmer; const bad = []; let fails = 0;
  for (let i = 0; i < g.n.length; i++) {
    const out = det.grimmer([{ id: 's', mean: g.mean[i], sd: g.sd[i], n: g.n[i] }], { decimals: g.decimals[i] });
    const ok = out.results[0].flag === 'OK';
    if (!ok) fails++;
    if (g.real[i]) assert.equal(ok, true, `real data flagged: ${g.mean[i]}, ${g.sd[i]}, n ${g.n[i]}`);
    if (ok !== g.ok[i]) bad.push([g.mean[i], g.sd[i], g.n[i], g.decimals[i], g.ok[i]]);
  }
  assert.ok(fails > 100, `GRIMMER flagged only ${fails} cases`);
  assert.equal(bad.length, 0, `${bad.length} disagreements, first: ${JSON.stringify(bad.slice(0, 5))}`);
});

test('SPRITE possible / impossible agrees with the exact R answer on 720 cases', () => {
  const s = ref.sprite; const bad = [];
  for (let i = 0; i < s.n.length; i++) {
    const out = det.sprite([{ id: 's', mean: s.mean[i], sd: s.sd[i], n: s.n[i] }],
      { minValue: s.min[i], maxValue: s.max[i], decimals: s.decimals[i] });
    const r = out.results[0];
    if (r.isPossible !== s.ok[i]) { bad.push([s.mean[i], s.sd[i], s.n[i], s.min[i], s.max[i], s.decimals[i], s.ok[i]]); continue; }
    if (r.isPossible) {
      // the returned data set must itself reproduce the reported numbers
      const x = Array.from(r.reconstructedDistribution);
      assert.equal(x.length, s.n[i]);
      assert.ok(x.every(v => Number.isInteger(v) && v >= s.min[i] && v <= s.max[i]));
      const m = x.reduce((a, b) => a + b, 0) / x.length;
      const sd = Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / (x.length - 1));
      const half = 0.5 / 10 ** s.decimals[i] + 1e-9;
      assert.ok(Math.abs(m - s.mean[i]) <= half && Math.abs(sd - s.sd[i]) <= half, `bad reconstruction case ${i}`);
      // GRIMMER is a necessary condition, so it may never flag a possible data set
      const gm = det.grimmer([{ id: 's', mean: s.mean[i], sd: s.sd[i], n: s.n[i] }], { decimals: s.decimals[i] });
      assert.equal(gm.results[0].flag, 'OK', `GRIMMER flagged a possible data set, case ${i}`);
    }
  }
  assert.equal(bad.length, 0, `${bad.length} disagreements, first: ${JSON.stringify(bad.slice(0, 5))}`);
});

test('statcheck p values agree with stats::pt and stats::pf', () => {
  let worst = 0;
  for (let i = 0; i < ref.t.t.length; i++) {
    const out = det.statcheck([{ id: 's', t: ref.t.t[i], df: ref.t.df[i], p: ref.t.p[i] }]);
    const c = out.results[0].checks.find(k => k.type === 't-to-p');
    worst = Math.max(worst, Math.abs(c.expected - ref.t.p[i]));
  }
  for (let i = 0; i < ref.F.F.length; i++) {
    const out = det.statcheck([{ id: 's', F: ref.F.F[i], df1: ref.F.df1[i], df2: ref.F.df2[i], p: ref.F.p[i] }]);
    const c = out.results[0].checks.find(k => k.type === 'F-to-p');
    worst = Math.max(worst, Math.abs(c.expected - ref.F.p[i]));
  }
  assert.ok(worst < 1e-8, `largest p difference ${worst}`);
});

test('statcheck flags a negative t that does not match d', () => {
  // d = -0.5, n1 = n2 = 20 gives t = -1.58; a reported t of -5 is inconsistent
  const out = det.statcheck([
    { id: 'bad', d: -0.5, n1: 20, n2: 20, t: -5 },
    { id: 'good', d: -0.5, n1: 20, n2: 20, t: -1.58 }
  ]);
  assert.deepEqual(out.results.map(r => r.flag), ['INCONSISTENT', 'OK']);
});
