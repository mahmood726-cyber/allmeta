import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const [name, file] of [['NMA', 'nma/threshold.js'], ['HTA', 'HTA/src/engine/nmaThreshold.js']]) {
  const T = require('../../../../' + file);
  for (const optMax of [true, false]) {
    test(`${name}: positive change margin follows initial rounded ties (${optMax ? 'largest' : 'smallest'})`, () => {
      // Constructed review network, not clinical observations. Relative to A=0,
      // B=sign, C=sign+x and D=sign/2. The B/C change margin is reached at
      // x=sign*0.2; fitting the network introduces roundoff in their initial tie.
      const sign = optMax ? 1 : -1;
      const rows = T.parse('study,treat1,treat2,TE,seTE\ns1,B,A,1,0.1\ns2,C,B,0,0.2\ns3,D,B,-0.5,0.3').rows
        .map(row => ({ ...row, te: sign * row.te }));
      const opts = { optMax, trtRank: 1, tau2: 0, mcid: 0.2, mcidType: 'change' };
      const result = T.analyse(rows, opts), p = result.points.find(p => p.study === 's2');
      const side = optMax ? 'hi' : 'lo', other = optMax ? 'lo' : 'hi';
      assert.deepEqual(result.kstar, ['B']);
      assert.ok(Math.abs(p[side] - sign * 0.2) < 1e-12, `expected shift ${sign * 0.2}, got ${p[side]}`);
      assert.deepEqual(p[side + 'NewKstar'], ['C']);
      assert.equal(p[other], -sign * Infinity);
      assert.equal(p[other + 'NewKstar'], null);
      assert.ok(p.ciLo < p[side] && p[side] < p.ciHi, 'margin crossing lies within the study interval');
      assert.equal(p.sensitive, true);
      assert.ok(Math.abs(p.coverage - 0.2 / (1.959963984540054 * 0.2)) < 1e-12);
      for (const shift of [0.199, 0.201]) {
        const moved = T.analyse(rows.map(row => ({ ...row, te: row.te + (row.study === 's2' ? sign * shift : 0) })), opts);
        const b = moved.estimates.find(e => e.treatment === 'B').d;
        const c = moved.estimates.find(e => e.treatment === 'C').d;
        assert.equal(sign * (c - b) > opts.mcid, shift > 0.2, 'refitted contrast crosses the margin at 0.2');
        if (shift > 0.2) assert.deepEqual(moved.kstar, ['C']);
      }
    });
  }

  test(`${name}: a genuine nonzero contrast retains its change-margin direction`, () => {
    const rows = T.parse('study,treat1,treat2,TE,seTE\ns1,B,A,1,0.1\ns2,C,B,0.000001,0.2\ns3,D,B,-0.5,0.3').rows;
    const result = T.analyse(rows, { optMax: true, tau2: 0, mcid: 0.2, mcidType: 'change' });
    assert.deepEqual(result.kstar, ['C']);
    assert.ok(Math.abs(result.points[1].lo + 0.200001) < 1e-12);
    assert.deepEqual(result.points[1].loNewKstar, ['B']);
  });
}

test('1237: copyable PR correction includes the reproduced numerical change and rounded ties', () => {
  const doc = fs.readFileSync(new URL('../../../../nma/validate/README-threshold.md', import.meta.url), 'utf8');
  const correction = doc.split('## PR description correction')[1]?.split('\n## ')[0] || '';
  const replacement = correction.split('\n').filter(line => line.startsWith('> ')).join(' ');
  assert.match(replacement, /rounded treatment ties/);
  assert.match(replacement, /B-A=0, SE=0\.2, MCID=0\.2.*base.*infinite upper threshold.*0\.2, then B/);
});
