import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const [name, file] of [['NMA', 'nma/threshold.js'], ['HTA', 'HTA/src/engine/nmaThreshold.js']]) {
  const T = require('../../../../' + file);
  for (const optMax of [true, false]) for (const scale of [1, 1e-6, 1e6]) {
    test(`${name}: MCID roundoff preserves threshold, replacement and sensitivity (${optMax}, ${scale})`, () => {
      // Constructed analytic network, not clinical data. For largest effect,
      // B=0.2 and C=0.7+x: B joins C at x=-0.3 and remains reference-eligible.
      // Negating effects mirrors the decision for smallest-effect selection.
      const sign = optMax ? 1 : -1;
      const rows = T.parse('study,treat1,treat2,TE,seTE\ns1,B,A,0.2,0.5\ns2,C,B,0.5,0.2').rows
        .map(r => ({ ...r, te: sign * scale * r.te, se: scale * r.se }));
      const opts = { reference: 'A', optMax, tau2: 0, mcid: 0.2 * scale, mcidType: 'decision' };
      const result = T.analyse(rows, opts), p = result.points[1];
      const side = optMax ? 'lo' : 'hi';
      assert.deepEqual(result.kstar, ['C']);
      assert.ok(Math.abs(p[side] / scale + sign * 0.3) < 1e-12, `unexpected shift ${p[side]}`);
      assert.deepEqual(p[side + 'NewKstar'], ['B', 'C']);
      assert.equal(p.sensitive, true);
      assert.ok(Math.abs(p.coverage - 0.3 / (1.959963984540054 * 0.2)) < 1e-12);
      for (const [shift, expected] of [[-0.29, ['C']], [-0.31, ['B', 'C']]]) {
        const moved = rows.map(r => ({ ...r, te: r.te + (r.study === 's2' ? sign * scale * shift : 0) }));
        assert.deepEqual(T.analyse(moved, opts).kstar, expected, 'refitted recommendation agrees on each side');
      }
    });
  }

  test(`${name}: a genuinely sub-MCID treatment remains ineligible`, () => {
    const result = T.analyse(T.parse('study,treat1,treat2,TE,seTE\ns1,B,A,0.199999,0.5\ns2,C,B,0.5,0.2').rows,
      { reference: 'A', optMax: true, tau2: 0, mcid: 0.2, mcidType: 'decision' });
    assert.ok(Math.abs(result.points[1].lo + 0.499999) < 1e-12);
    assert.deepEqual(result.points[1].loNewKstar, []);
    assert.equal(result.points[1].sensitive, false);
  });

  for (const [label, prefix, suffix] of [['trailing', '', '\t'], ['leading', '\t', ''], ['two trailing', '', '\t\t']]) {
    test(`${name}: refuses ${label} empty TSV heading columns`, () => {
      const parsed = T.parse(`${prefix}study\ttreat1\ttreat2\tTE\tseTE${suffix}\ns1\tB\tA\t0.5\t0.2\t`);
      assert.ok(parsed.error, 'extra empty columns must not be trimmed away');
      assert.deepEqual(parsed.rows, []);
    });
    test(`${name}: rejects ${label} empty TSV row columns`, () => {
      const parsed = T.parse(`study\ttreat1\ttreat2\tTE\tseTE\n${prefix}s1\tB\tA\t0.5\t0.2${suffix}`);
      assert.equal(parsed.error, null);
      assert.deepEqual(parsed.rows, []);
      assert.equal(parsed.rejected.length, 1);
      assert.equal(parsed.rejected[0].line, 2);
      assert.match(parsed.rejected[0].reason, /expected 5 values, found [67]/);
    });
  }

  test(`${name}: valid TSV retains field whitespace and blank-line support`, () => {
    const parsed = T.parse('\n  study\ttreat1\ttreat2\tTE\tseTE  \r\n s1 \t B \t A \t 0.5 \t 0.2 \r\n\n');
    assert.equal(parsed.error, null);
    assert.deepEqual(parsed.rejected, []);
    assert.deepEqual(parsed.rows, [{ study: 's1', t1: 'B', t2: 'A', te: 0.5, se: 0.2 }]);
  });
}

test('1237: copyable PR replacement discloses numerical and input-contract changes', () => {
  const doc = fs.readFileSync(new URL('../../../../nma/validate/README-threshold.md', import.meta.url), 'utf8');
  const correction = doc.split('## PR description correction')[1]?.split('\n## ')[0] || '';
  const replacement = correction.split('\n').filter(line => line.startsWith('> ')).join(' ');
  assert.match(replacement, /changes the numerical engine/);
  assert.match(replacement, /MCID.*roundoff/);
  assert.match(replacement, /study confidence intervals.*exclude tau2/i);
  assert.match(replacement, /extra empty TSV columns/);
  assert.match(replacement, /No fresh nmathresh execution is claimed/);
});
