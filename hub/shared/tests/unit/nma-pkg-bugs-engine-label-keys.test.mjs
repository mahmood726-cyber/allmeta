// The shared multi-arm NMA engine (shared/nma-multiarm-v1.js, used by the nma page) must treat any string as a
// treatment label.
//
// Class: treatment names with special characters break an analysis (reported for multinma, rows 13 and 43-47 of
// the 23 Dec 2026 audit). Two faults of that kind in the engine, both refusals with a misleading message:
//   - pairs of arms were keyed by the two names joined with "|": in a four-arm study with arms "A", "A|B", "B|C"
//     and "C" the pairs ("A", "B|C") and ("A|B", "C") had one key, and the study was refused as holding
//     "a duplicated comparison";
//   - a treatment called "__proto__" was not counted as an arm (a plain object was the set of arms), so every
//     study with it was refused as "an incomplete set of comparisons (1 of 0 for 1 arms)".
// Reference: the same network with plain names, which is the same data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const NM = createRequire(import.meta.url)('../../../../shared/nma-multiarm-v1.js');

// four-arm study with independent arms (variances 0.02, 0.03, 0.04, 0.05) and effects from arm means 0, 0.4, 0.7, 0.9
const V = [0.02, 0.03, 0.04, 0.05], MU = [0, 0.4, 0.7, 0.9];
function network(names) {
  const rows = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) rows.push({ study: 'm1', t1: names[i], t2: names[j], est: MU[j] - MU[i], se: Math.sqrt(V[i] + V[j]) });
  rows.push({ study: 's1', t1: names[0], t2: names[1], est: 1.1, se: 0.2 }, { study: 's2', t1: names[1], t2: names[2], est: -0.4, se: 0.25 },
    { study: 's3', t1: names[2], t2: names[3], est: 0.1, se: 0.3 }, { study: 's4', t1: names[0], t2: names[3], est: 1.1, se: 0.3 },
    { study: 's5', t1: names[0], t2: names[1], est: 0.1, se: 0.25 });
  return rows;
}
function same(plain, odd, map, what) {
  assert.equal(odd.ok, true, `${what}: ${odd.error}`);
  for (const model of ['common', 'random']) for (const a of plain.treatments) for (const b of plain.treatments) {
    const i = plain.treatments.indexOf(a), j = plain.treatments.indexOf(b), i2 = odd.treatments.indexOf(map[a]), j2 = odd.treatments.indexOf(map[b]);
    assert.ok(i2 >= 0 && j2 >= 0, `${what}: treatment ${map[a]} / ${map[b]} present`);
    assert.ok(Math.abs(plain[model].TE[i][j] - odd[model].TE[i2][j2]) < 1e-10, `${what} ${model} TE ${a} v ${b}`);
    assert.ok(Math.abs(plain[model].seTE[i][j] - odd[model].seTE[i2][j2]) < 1e-10, `${what} ${model} seTE ${a} v ${b}`);
  }
  assert.ok(Math.abs(plain.Q - odd.Q) < 1e-9 && plain.df === odd.df, `${what}: Q and df`);
  assert.ok(Math.abs(plain.tau2 - odd.tau2) < 1e-10, `${what}: tau2`);
}
const PLAIN = ['A', 'B', 'C', 'D'], plain = NM.analyse(network(PLAIN));

test('control: the plain-name network is analysed, with heterogeneity', () => {
  assert.equal(plain.ok, true);
  assert.deepEqual(plain.multiArmStudies, ['m1']);
  assert.ok(plain.tau2 > 0 && plain.df === 5);
});

test('a four-arm study with "|" in its arm names is not refused as a duplicated comparison', () => {
  const names = ['A', 'A|B', 'B|C', 'C'];
  same(plain, NM.analyse(network(names)), Object.fromEntries(PLAIN.map((t, i) => [t, names[i]])), '"|" names');
});

for (const odd of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
  test(`a treatment called "${odd}" is an arm like any other`, () => {
    for (let pos = 0; pos < 4; pos++) {
      const names = PLAIN.slice(); names[pos] = odd;
      same(plain, NM.analyse(network(names)), Object.fromEntries(PLAIN.map((t, i) => [t, names[i]])), `${odd} in place of ${PLAIN[pos]}`);
      const f = NM.fit(network(names), { ref: odd, model: 're' });
      assert.equal(f.ok, true, f.error); assert.equal(f.refTreat, odd);
    }
  });
}

test('a reference that is not in the network is still replaced by the first treatment, also when it names an Object.prototype member', () => {
  for (const ref of ['Q', 'toString', 'constructor']) {
    const f = NM.fit(network(PLAIN), { ref });
    assert.equal(f.ok, true); assert.equal(f.refTreat, 'A', `ref ${ref}`);
  }
});

test('a real duplicated comparison is still refused', () => {
  const rows = network(PLAIN).concat([{ study: 's1', t1: 'B', t2: 'A', est: -1.1, se: 0.2 }]);
  const a = NM.analyse(rows);
  assert.equal(a.ok, false); assert.match(a.error, /duplicated comparison/);
});
