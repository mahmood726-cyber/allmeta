import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ref = JSON.parse(fs.readFileSync(new URL('../../../../nma/validate/threshold-reference.json', import.meta.url), 'utf8'));
// Constructed review networks, not clinical observations.
const triangle = [
  { study: 's1', t1: 'B', t2: 'A', te: 2, se: 1 },
  { study: 's2', t1: 'C', t2: 'A', te: 1, se: 1 },
  { study: 's3', t1: 'C', t2: 'B', te: -1, se: 1 },
];
const moved = (rows, study, shift) => rows.map(r => ({ ...r, te: r.te + (r.study === study ? shift : 0) }));

for (const [name, file] of [['NMA', 'nma/threshold.js'], ['HTA', 'HTA/src/engine/nmaThreshold.js']]) {
  const T = require('../../../../' + file);
  test(`${name}: positive change margin skips crossings that preserve the requested rank`, () => {
    for (const optMax of [true, false]) {
      const opts = { optMax, trtRank: 2, mcid: 0.2, mcidType: 'change' };
      const r = T.analyse(triangle, opts);
      for (const shift of [-3.59, -3.61, -100]) {
        assert.deepEqual(T.analyse(moved(triangle, 's1', shift), opts).kstar, ['C']);
      }
      assert.equal(r.points[0].lo, -Infinity);
      assert.equal(r.points[0].loNewKstar, null);
    }
  });

  test(`${name}: after skipping a positive-margin crossing, find a later real rank change`, () => {
    const rows = triangle.concat({ study: 's4', t1: 'D', t2: 'A', te: -2, se: 1 });
    const opts = { optMax: true, trtRank: 2, mcid: 0.2, mcidType: 'change' };
    const r = T.analyse(rows, opts), p = r.points[0];
    assert.ok(Math.abs(p.lo + 9.6) < 1e-12, `lower shift ${p.lo}`);
    assert.deepEqual(p.loNewKstar, ['D']);
    assert.deepEqual(T.analyse(moved(rows, 's1', p.lo - 1e-5), opts).kstar, p.loNewKstar);
    const f = T.fit(moved(rows, 's1', p.lo + 1e-5), {});
    assert.ok(f.meanDk[2] - f.meanDk[1] < opts.mcid, 'margin not yet reached');
    assert.equal(T.analyse(rows, { ...opts, trtSub: ['A', 'B', 'C'] }).points[0].lo, -Infinity);
  });

  test(`${name}: Senn2013 MCID export explicitly discloses saved-R threshold divergence`, () => {
    const s = ref.sets.find(s => s.name === 'Senn2013');
    const c = ref.th.find(c => c.set === s.name && c.tau2 === 0 && c.opts.optMax && c.opts.trtRank === 1
      && c.opts.mcid === 0.5 && c.opts.mcidType === 'decision' && !c.opts.trtSub);
    const rows = s.study.map((study, i) => ({ study, t1: s.t1[i], t2: s.t2[i], te: s.te[i], se: s.se[i] }));
    const r = T.analyse(rows, { ...c.opts, tau2: 0, reference: 'acar' });
    const i = r.points.findIndex(p => p.study === 'DeFronzo1995');
    assert.ok(i >= 0);
    assert.ok(Math.abs(r.points[i].lo - c.lo[i]) > 1, 'confirm material divergence from the saved package output');
    const code = T.rCode(r);
    assert.match(code, /# LIMITATION:.*MCID decision.*does not reproduce/i);
    assert.match(code, /warning\(".*MCID decision.*does not reproduce/i);
    assert.match(code, /mcid = 0\.5, mcid.type = "decision"/);
  });

  test(`${name}: subsets reject unknown, repeated or absent treatments before ranking`, () => {
    for (const trtSub of [['B', 'missing'], ['B', 'B'], [], ['missing']]) {
      assert.throws(() => T.analyse(triangle.slice(0, 1), { trtSub, trtRank: trtSub.length || 1 }), /trt.sub/);
    }
    assert.deepEqual(T.analyse(triangle.slice(0, 1), { trtSub: ['B'] }).kstar, ['B']);
  });

  test(`${name}: point-only MCID eligibility does not create a then-unchanged threshold`, () => {
    for (const optMax of [true, false]) {
      const sign = optMax ? 1 : -1;
      const rows = triangle.map((r, i) => ({ ...r, te: sign * [0.125, 0.25, 0.125][i] }));
      const opts = { optMax, reference: 'A', mcid: 0.25 };
      const r = T.analyse(rows, opts), side = optMax ? 'hi' : 'lo';
      assert.deepEqual(r.kstar, ['C']);
      for (const shift of [0.375 - 1e-5, 0.375 + 1e-5, 10]) {
        assert.deepEqual(T.analyse(moved(rows, 's2', sign * shift), opts).kstar, ['C']);
      }
      assert.equal(r.points[1][side], sign * Infinity);
      assert.equal(r.points[1][side + 'NewKstar'], null);
    }
  });
}
