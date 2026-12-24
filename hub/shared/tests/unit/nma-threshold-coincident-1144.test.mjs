import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

for (const [name, file] of [['NMA', 'nma/threshold.js'], ['HTA', 'HTA/src/engine/nmaThreshold.js']]) {
  const T = require('../../../../' + file);
  for (const optMax of [false, true]) {
    const sign = optMax ? -1 : 1, side = optMax ? 'hi' : 'lo';
    test(`${name}: coincident MCID entry and exit name C (${side})`, () => {
      // Constructed regression networks, not clinical observations. Scaling tests
      // roundoff handling without an absolute tolerance tied to the effect units.
      for (const scale of [1, 1e-6, 1e6]) {
        const rows = T.parse('study,treat1,treat2,TE,seTE\ns1,B,A,-0.4,1\ns2,C,A,0,1\ns3,C,B,0,1').rows
          .map(r => ({ ...r, te: r.te * sign * scale, se: scale }));
        const opts = { reference: 'A', optMax, trtRank: 1, mcid: 0.2 * scale, mcidType: 'decision', tau2: 0 };
        const result = T.analyse(rows, opts), p = result.points[2];
        const refit = shift => T.analyse(rows.map(r => ({ ...r, te: r.te + (r.study === 's3' ? shift : 0) })), opts).kstar;
        assert.deepEqual(result.kstar, ['B']);
        assert.ok(Math.abs(p[side] / scale + sign * 0.2) < 1e-12);
        assert.deepEqual(refit(-sign * 0.199999 * scale), ['B']);
        assert.deepEqual(refit(-sign * 0.200001 * scale), ['C']);
        assert.deepEqual(p[side + 'NewKstar'], ['C'], `scale ${scale}`);
        const csv = T.csv(result).trim().split('\n').map(line => line.split(','));
        assert.equal(csv.find(row => row[0] === 's3')[csv[0].indexOf('new_choice_' + (optMax ? 'upper' : 'lower'))], 'C');
      }
    });

    test(`${name}: nearby distinct MCID boundaries retain their intervening recommendation (${side})`, () => {
      // A real gap or overlap must not be collapsed into one simultaneous event.
      for (const offset of [-1e-10, 1e-10]) {
        const rows = [
          { study: 's1', t1: 'B', t2: 'A', te: sign * (-0.4 + offset), se: 1 },
          { study: 's2', t1: 'C', t2: 'A', te: 0, se: 1 },
          { study: 's3', t1: 'C', t2: 'B', te: 0, se: 1 },
        ];
        const opts = { reference: 'A', optMax, mcid: 0.2, mcidType: 'decision', tau2: 0 };
        const result = T.analyse(rows, opts), p = result.points[2];
        const beyond = rows.map(r => ({ ...r, te: r.te + (r.study === 's3' ? p[side] - sign * 1e-11 : 0) }));
        const expected = offset < 0 ? ['B', 'C'] : [];
        assert.deepEqual(T.analyse(beyond, opts).kstar, expected);
        assert.deepEqual(p[side + 'NewKstar'], expected);
      }
    });
  }
}
