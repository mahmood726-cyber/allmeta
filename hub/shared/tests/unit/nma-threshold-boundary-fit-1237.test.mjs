import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// Constructed adversarial network, not clinical data. With s3 shifted by x,
// Exact rational WLS gives B=1/4 and C=221/228 + (16/57)x.
// C-B=1/4 at x=-107/64; D simultaneously leaves the within-MCID set.
const input = 'study,treat1,treat2,TE,seTE\ns0,B,A,0.25,0.5\ns1,C,B,1,0.4\ns2,D,C,0.5,0.4\ns3,E,B,0.25,0.4\ns4,F,B,-0.75,0.1\ns5,E,D,-0.25,0.3';

for (const [name, file] of [['NMA', 'nma/threshold.js'], ['HTA', 'HTA/src/engine/nmaThreshold.js']]) {
  const T = require('../../../../' + file);
  for (const optMax of [true, false]) {
    test(`${name}: refuses MCID decisions when residual refinement does not stabilize (${optMax})`, () => {
      const rows = T.parse(input).rows.map(r => ({ ...r, te: (optMax ? 1 : -1) * r.te,
        se: r.study === 's4' ? 1e-8 : r.se }));
      assert.throws(() => T.analyse(rows, { reference: 'A', optMax, mcid: 0.25, mcidType: 'decision' }),
        error => /MCID decision analysis is unavailable.*did not stabilize.*No decision thresholds/.test(error.userMessage));
    });
  }
  for (const optMax of [true, false]) for (const scale of [1, 1e-6, 1e6]) {
    test(`${name}: six-treatment MCID boundary preserves B (${optMax}, ${scale})`, () => {
      const sign = optMax ? 1 : -1, side = optMax ? 'lo' : 'hi';
      const rows = T.parse(input).rows.map(r => ({ ...r, te: sign * scale * r.te, se: scale * r.se }));
      const opts = { reference: 'A', optMax, tau2: 0, mcid: scale / 4, mcidType: 'decision' };
      const result = T.analyse(rows, opts), p = result.points.find(p => p.study === 's3');
      assert.ok(Math.abs(p[side] / scale + sign * 1.671875) < 1e-10);
      assert.deepEqual(p[side + 'NewKstar'], ['B', 'C']);
      assert.deepEqual(T.analyse(rows, { ...opts, trtSub: ['B'] }).kstar, ['B']);
      for (const [shift, expected] of [[-1.671874, ['C', 'D']], [-1.671876, ['B', 'C']], [-1.68, ['B', 'C']]]) {
        const moved = rows.map(r => ({ ...r, te: r.te + (r.study === 's3' ? sign * scale * shift : 0) }));
        assert.deepEqual(T.analyse(moved, opts).kstar, expected);
      }
    });
  }
}
