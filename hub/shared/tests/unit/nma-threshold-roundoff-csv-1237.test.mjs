import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const input = 'study,treat1,treat2,TE,seTE\ns1,B,A,-0.25,0.3\ns2,C,B,-0.25,0.4\ns3,D,C,0.75,0.2\ns4,E,C,0,0.2\ns5,B,E,-0.5,0.1';

for (const [name, file] of [['NMA', 'nma/threshold.js'], ['HTA', 'HTA/src/engine/nmaThreshold.js']]) {
  const T = require('../../../../' + file);
  for (const optMax of [true, false]) for (const scale of [1, 1e-6, 1e6]) {
    test(`${name}: accumulated MCID roundoff excludes exiting D (${optMax}, ${scale})`, () => {
      // Constructed review network, not clinical data. At shift x of s4:
      // D=23/28-16x/21 and E=3/14+x/21. Both reach MCID=1/4 at x=3/4;
      // D exits reference eligibility as E enters. Negation mirrors the decision.
      const sign = optMax ? 1 : -1, side = optMax ? 'hi' : 'lo';
      const rows = T.parse(input).rows.map(r => ({ ...r, te: sign * scale * r.te, se: scale * r.se }));
      const opts = { reference: 'A', optMax, tau2: 0, mcid: scale * 0.25, mcidType: 'decision' };
      const result = T.analyse(rows, opts), p = result.points.find(p => p.study === 's4');
      assert.deepEqual(result.kstar, ['D']);
      assert.ok(Math.abs(p[side] / scale - sign * 0.75) < 1e-12);
      for (const [shift, expected] of [[0.749999, ['D']], [0.750001, ['E']]]) {
        const moved = rows.map(r => ({ ...r, te: r.te + (r.study === 's4' ? sign * scale * shift : 0) }));
        assert.deepEqual(T.analyse(moved, opts).kstar, expected);
      }
      assert.deepEqual(p[side + 'NewKstar'], ['E']);
      const csv = T.csv(result).trim().split('\n').map(line => line.split(','));
      assert.equal(csv.find(row => row[0] === 's4')[csv[0].indexOf('new_choice_' + (optMax ? 'upper' : 'lower'))], 'E');
    });
  }

  for (const optMax of [true, false]) for (const offset of [-1e-10, 1e-10]) {
    test(`${name}: nearby distinct five-treatment MCID boundaries survive (${optMax}, ${offset})`, () => {
      const sign = optMax ? 1 : -1, side = optMax ? 'hi' : 'lo';
      const rows = T.parse(input).rows.map(r => ({ ...r, te: sign * (r.te + (r.study === 's3' ? offset : 0)) }));
      const opts = { reference: 'A', optMax, tau2: 0, mcid: 0.25, mcidType: 'decision' };
      const p = T.analyse(rows, opts).points.find(p => p.study === 's4');
      const expected = offset > 0 ? ['D', 'E'] : [];
      const moved = rows.map(r => ({ ...r, te: r.te + (r.study === 's4' ? p[side] + sign * 1e-11 : 0) }));
      assert.deepEqual(T.analyse(moved, opts).kstar, expected);
      assert.deepEqual(p[side + 'NewKstar'], expected);
    });
  }

  for (const sep of [',', ';', '\t']) {
    test(`${name}: refuses quoted labels before silently splitting treatments (${JSON.stringify(sep)})`, () => {
      const parsed = T.parse(['study,treat1,treat2,TE,seTE', 's1,"A",B,1,1', 's2,A,B,-2,0.1'].map(line => line.replaceAll(',', sep)).join('\n'));
      assert.match(parsed.error || '', /quoted fields.*not supported.*line 2/i);
      assert.deepEqual(parsed.rows, [], 'a failed import cannot expose a partial network');
      const valid = T.parse(['study,treat1,treat2,TE,seTE', 's1,A,B,1,1', 's2,A,B,-2,0.1'].map(line => line.replaceAll(',', sep)).join('\n'));
      assert.equal(valid.error, null);
      assert.deepEqual(valid.rejected, []);
      const result = T.analyse(valid.rows, { reference: 'B', optMax: true, tau2: 0 });
      assert.equal(result.fit.K, 2);
      assert.ok(Math.abs(result.estimates.find(e => e.treatment === 'A').d - (-199 / 101)) < 1e-12);
      assert.deepEqual(result.kstar, ['B']);
    });
  }

  for (const [label, text, line] of [
    ['quoted heading', '"study",treat1,treat2,TE,seTE\ns1,A,B,1,1', 1],
    ['embedded separator', 'study,treat1,treat2,TE,seTE\ns1,"A,B",C,1,1', 2],
    ['escaped quote', 'study,treat1,treat2,TE,seTE\ns1,"A""B",C,1,1', 2],
    ['multiline label', 'study,treat1,treat2,TE,seTE\ns1,"A\nB",C,1,1', 2],
    ['unclosed quote after a valid row', 'study,treat1,treat2,TE,seTE\ns1,A,B,1,1\ns2,"A,B,-2,0.1', 3],
  ]) {
    test(`${name}: explicitly refuses ${label}`, () => {
      const parsed = T.parse(text);
      assert.match(parsed.error || '', new RegExp(`quoted fields.*not supported.*line ${line}`, 'i'));
      assert.deepEqual(parsed.rows, []);
    });
  }
}

test('1237: copyable PR correction covers coincident eligibility and quoted-field refusal', () => {
  const doc = fs.readFileSync(new URL('../../../../nma/validate/README-threshold.md', import.meta.url), 'utf8');
  const replacement = doc.split('## PR description correction')[1].split('\n').filter(line => line.startsWith('> ')).join(' ');
  assert.match(replacement, /coincident MCID entry and exit/);
  assert.match(replacement, /rejects double-quoted fields before calculation/);
});
