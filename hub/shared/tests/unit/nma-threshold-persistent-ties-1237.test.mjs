import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const [name, file] of [['NMA', 'nma/threshold.js'], ['HTA', 'HTA/src/engine/nmaThreshold.js']]) {
  const T = require('../../../../' + file);
  for (const optMax of [true, false]) {
    for (const [se2, se3] of [[0.1, 0.3], [0.2, 0.2]]) {
      test(`${name}: persistent B/C tie cannot create a zero threshold (${optMax ? 'largest' : 'smallest'}, SEs ${se2}/${se3})`, () => {
        // Constructed review network, not clinical observations. Analytically,
        // shifting s1 by x gives B=C=sign+x and D=sign/2+x relative to A=0.
        const sign = optMax ? 1 : -1;
        const rows = T.parse(`study,treat1,treat2,TE,seTE\ns1,B,A,1,0.1\ns2,C,B,0,${se2}\ns3,D,B,-0.5,${se3}`).rows
          .map(row => ({ ...row, te: sign * row.te }));
        const opts = { optMax, trtRank: 1, tau2: 0, mcid: 0 };
        const result = T.analyse(rows, opts), p = result.points[0];
        const side = optMax ? 'lo' : 'hi', other = optMax ? 'hi' : 'lo';
        assert.deepEqual(result.kstar, ['B']);
        assert.ok(Math.abs(p[side] + sign) < 1e-12, `expected shift ${-sign}, got ${p[side]}`);
        assert.deepEqual(p[side + 'NewKstar'], ['A']);
        assert.equal(p[other], sign * Infinity);
        assert.equal(p[other + 'NewKstar'], null);
        assert.equal(p.sensitive, false);
        assert.ok(p.coverage > 1, 'the threshold is outside the study 95% interval');
        for (const shift of [-0.9, 0, 1, 100]) {
          const inside = rows.map(row => ({ ...row, te: row.te + (row.study === 's1' ? sign * shift : 0) }));
          assert.deepEqual(T.analyse(inside, opts).kstar, ['B'], 'persistent ties retain treatment-code order inside the interval');
        }
        const beyond = rows.map(row => ({ ...row, te: row.te + (row.study === 's1' ? -sign * 1.000001 : 0) }));
        assert.deepEqual(T.analyse(beyond, opts).kstar, ['A']);
        // A different study really can separate B and C: preserve its zero threshold.
        assert.equal(result.points[1][other], 0);
        assert.deepEqual(result.points[1][other + 'NewKstar'], ['C']);
      });
    }
  }
}
