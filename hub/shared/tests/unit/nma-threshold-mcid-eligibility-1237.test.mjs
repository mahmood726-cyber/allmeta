import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const input = 'study,treat1,treat2,TE,seTE\ns0,B,A,0,0.4\ns1,C,B,-1,0.2\ns2,D,A,-0.25,0.5\ns3,E,C,-1,0.6\ns4,B,E,0.75,0.3\ns5,E,B,-0.25,0.5\ns6,A,C,-0.25,0.3';

for (const [name, file] of [['NMA', 'nma/threshold.js'], ['HTA', 'HTA/src/engine/nmaThreshold.js']]) {
  const T = require('../../../../' + file);
  for (const optMax of [true, false]) {
    test(`${name}: MCID eligibility tolerance does not broaden ranked change ties (${optMax})`, () => {
      const sign = optMax ? 1 : -1, gap = 96 * Number.EPSILON;
      const rows = [
        { study: 'b', t1: 'B', t2: 'A', te: sign, se: 1 },
        { study: 'c', t1: 'C', t2: 'A', te: sign * (1 + gap), se: 1 },
      ];
      const result = T.analyse(rows, { optMax, mcid: 0.2, mcidType: 'change' });
      const p = result.points[1], side = optMax ? 'lo' : 'hi';
      assert.deepEqual(result.kstar, ['C']);
      assert.ok(Math.abs(p[side] + sign * (0.2 + gap)) < 1e-15);
      assert.deepEqual(p[side + 'NewKstar'], ['B']);
    });
  }
  for (const optMax of [true, false]) for (const scale of [1, 1e-6, 1e6]) {
    test(`${name}: zero-slope reference eligibility survives fitted MCID roundoff (${optMax}, ${scale})`, () => {
      // Constructed review network, not clinical data. Exact rational WLS with D=0
      // gives A=1/4 (slope 0), B=160189/181684 + (20061/45421)*x for s0.
      // A joins B when B-A=1/4: x=-69347/80244. Negation mirrors minimisation.
      const sign = optMax ? 1 : -1, side = optMax ? 'lo' : 'hi';
      const rows = T.parse(input).rows.map(r => ({ ...r, te: sign * scale * r.te, se: scale * r.se }));
      const opts = { reference: 'D', optMax, trtRank: 1, tau2: 0, mcid: scale / 4, mcidType: 'decision' };
      const result = T.analyse(rows, opts), p = result.points.find(p => p.study === 's0');
      const boundary = -69347 / 80244;
      assert.deepEqual(result.kstar, ['B']);
      assert.ok(Math.abs(p[side] / scale - sign * boundary) < 1e-10,
        `expected ${sign * boundary}, got ${p[side] / scale}`);
      assert.deepEqual(p[side + 'NewKstar'], ['A', 'B']);
      // Initial eligibility must use the same policy as the zero-slope constraint.
      assert.deepEqual(T.analyse(rows, { ...opts, trtSub: ['A'] }).kstar, ['A']);
      for (const [shift, expected] of [[boundary + 1e-6, ['B']], [boundary - 1e-6, ['A', 'B']], [-0.87, ['A', 'B']]]) {
        const moved = rows.map(r => ({ ...r, te: r.te + (r.study === 's0' ? sign * scale * shift : 0) }));
        assert.deepEqual(T.analyse(moved, opts).kstar, expected);
      }
    });
  }

  for (const optMax of [true, false]) for (const offset of [-1e-10, 1e-10]) {
    test(`${name}: genuine reference-MCID gaps remain distinct (${optMax}, ${offset})`, () => {
      const sign = optMax ? 1 : -1;
      const rows = T.parse(input).rows.map(r => ({ ...r, te: sign * (r.study === 's0' ? -0.87 : r.te) }));
      const opts = { reference: 'D', optMax, tau2: 0, mcid: 0.25 + offset, mcidType: 'decision' };
      assert.deepEqual(T.analyse(rows, opts).kstar, offset < 0 ? ['A', 'B'] : ['B']);
      assert.deepEqual(T.analyse(rows, { ...opts, trtSub: ['A'] }).kstar, offset < 0 ? ['A'] : []);
    });
  }
}

test('1237: numerical-change disclosure includes the zero-slope MCID repair', () => {
  const doc = fs.readFileSync(new URL('../../../../nma/validate/README-threshold.md', import.meta.url), 'utf8');
  const replacement = doc.split('## PR description correction')[1].split('\n').filter(line => line.startsWith('> ')).join(' ');
  assert.match(replacement, /zero-slope reference eligibility/);
  assert.match(doc, /-0\.864201685/);
  assert.match(doc, /-1\.430237775/);
});
