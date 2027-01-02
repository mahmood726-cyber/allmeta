import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const api = require('../../../../shared/nma-network-structure.js');
const folder = new URL('../../../../validation/nma-network-structure/', import.meta.url);
const reference = JSON.parse(readFileSync(new URL('reference.json', folder), 'utf8'));
const source = readFileSync(new URL('../../../../shared/nma-network-structure.js', import.meta.url), 'utf8');
const fixture = id => reference.fixtures.find(f => f.id === id).trials;
const tolerance = 1e-10;
function close(actual, expected, path = '') {
  if (typeof expected === 'number') {
    assert.equal(typeof actual, 'number', path);
    assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
      `${path}: ${actual} versus ${expected}`);
  } else if (expected === null || typeof expected !== 'object') {
    assert.equal(actual, expected, path);
  } else if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), path);
    assert.equal(actual.length, expected.length, path);
    expected.forEach((v, i) => close(actual[i], v, `${path}[${i}]`));
  } else {
    assert.ok(actual && typeof actual === 'object', path);
    for (const key of Object.keys(expected)) {
      assert.ok(Object.hasOwn(actual, key), `${path}.${key} missing`);
      close(actual[key], expected[key], `${path}.${key}`);
    }
  }
}

function checkFigure1(module) {
  const { unipartite: u, bipartite: b, summary: s } = module.analyse(fixture('figure1'));
  assert.deepEqual(u.treatments, ['A', 'B', 'C', 'D']);
  assert.deepEqual(u.degrees, [3, 2, 2, 1]);
  assert.deepEqual(u.weightedDegrees, [3, 3, 3, 1]);
  assert.deepEqual(u.edges, [
    { t1: 'A', t2: 'B', multiplicity: 1 }, { t1: 'A', t2: 'C', multiplicity: 1 },
    { t1: 'A', t2: 'D', multiplicity: 1 }, { t1: 'B', t2: 'C', multiplicity: 2 }
  ]);
  assert.deepEqual(u.distances, [[0, 1, 1, 1], [1, 0, 1, 2], [1, 1, 0, 2], [1, 2, 2, 0]]);
  assert.equal(u.distances[2][3], 2);
  assert.deepEqual(b.trialDegrees, [3, 2, 2]);
  assert.deepEqual(b.treatmentDegrees, [2, 2, 2, 1]);
  assert.equal(s.arms, 7); assert.equal(s.trials, 3); assert.equal(s.treatments, 4);
  assert.equal(s.distinctComparisons, 4); assert.equal(s.inconsistencyDf, 1);
  assert.equal(s.trialContrastDf, 1);
  assert.equal(u.density, 2 / 3); assert.equal(b.density, 7 / 12);
  assert.equal(u.triangles, 1); assert.equal(u.connectedTriples, 5);
  assert.equal(u.clustering, 3 / 5);
  assert.equal(u.averagePathLength, 4 / 3); // AB,AC,AD,BC,BD,CD = 1,1,1,1,2,2.
  assert.equal(u.degreeIrregularity, 3 / 4);
  assert.equal(u.normalisedDegreeIrregularity, 3 / 25);
  close(u.assortativity, -5 / 7); close(b.assortativity, 1 / Math.sqrt(8));
  assert.deepEqual(u.multiplicityDistribution, [
    { multiplicity: 1, count: 3, proportion: 3 / 4 },
    { multiplicity: 2, count: 1, proportion: 1 / 4 }
  ]);
}

test('Figure 1 hand derivation, all graph facts and metrics', () => checkFigure1(api));
test('four-leaf star has assortativity exactly -1 and the stated endpoint vectors', () => {
  const p = api.analyse(fixture('star4'));
  assert.equal(p.summary.shape, 'star');
  assert.equal(p.unipartite.assortativity, -1);
  assert.deepEqual(p.unipartite.endpointDegrees, {
    first: [4, 1, 4, 1, 4, 1, 4, 1], second: [1, 4, 1, 4, 1, 4, 1, 4]
  }); // Same pairs as the paper, interleaved rather than concatenated.
  const order = [0, 2, 4, 6, 1, 3, 5, 7];
  assert.deepEqual(order.map(i => p.unipartite.endpointDegrees.first[i]), [4, 4, 4, 4, 1, 1, 1, 1]);
  assert.deepEqual(order.map(i => p.unipartite.endpointDegrees.second[i]), [1, 1, 1, 1, 4, 4, 4, 4]);
  assert.equal(p.bipartite.assortativity, null);
});
test('shape uses the simple graph cycle test, including multi-arm and disconnected cycles', () => {
  for (const [id, shape] of [['nonstar_tree', 'tree'], ['single_triangle', 'looped'],
    ['square', 'looped'], ['disconnected_cycle', 'looped'], ['disconnected', null],
    ['singleton', 'tree'], ['two_treatments', 'star']]) {
    assert.equal(api.analyse(fixture(id)).summary.shape, shape, id);
  }
  assert.equal(api.analyse(fixture('single_triangle')).summary.inconsistencyDf, 0);
  assert.equal(api.analyse(fixture('square')).unipartite.triangles, 0);
});
test('repeating AB leaves design df zero while trialContrastDf becomes one', () => {
  const one = api.analyse([{ study: 'one', treatments: ['A', 'B'] }]);
  const two = api.analyse(fixture('repeated_ab'));
  assert.equal(one.summary.inconsistencyDf, 0); assert.equal(two.summary.inconsistencyDf, 0);
  assert.equal(one.summary.trialContrastDf, 0); assert.equal(two.summary.trialContrastDf, 1);
  assert.equal(two.summary.hasCycle, false);
  assert.deepEqual(two.unipartite.weightedDegrees, [2, 2]);
  for (const key of ['density', 'clustering', 'averagePathLength', 'assortativity'])
    assert.equal(one.unipartite[key], two.unipartite[key]);
  assert.match(two.summary.notes.inconsistencyDfDefinition, /distinct designs/);
  assert.match(two.summary.notes.trialContrastDfDefinition, /sum over trials/);
  assert.match(two.summary.notes.trialContrastDfDefinition, /not the design-based inconsistency df/);
});
test('a single ABC design has zero df despite its projected triangle', () => {
  const p = api.analyse(fixture('single_triangle'));
  assert.equal(p.summary.hasCycle, true);
  assert.equal(p.summary.independentContrasts, 2);
  assert.equal(p.summary.inconsistencyDf, 0); // (3 - 1) - (3 - 1).
  assert.equal(p.summary.trialContrastDf, 0);
});
test('two distinct overlapping designs ABC and ABD give one inconsistency df', () => {
  const p = api.analyse(fixture('two_design_loop'));
  assert.equal(p.summary.hasCycle, true);
  assert.equal(p.summary.inconsistencyDf, 1); // (2 + 2) - (4 - 1).
  assert.equal(p.summary.trialContrastDf, 1);
});
test('multi-arm designs count arms minus one once per distinct treatment set', () => {
  const p = api.analyse(fixture('multiarm'));
  assert.equal(p.summary.inconsistencyDf, 1); // ABCD, CE, DEF: (3 + 1 + 2) - 5.
  assert.equal(p.summary.trialContrastDf, 1);
  const repeated = api.analyse(fixture('repeated_multiarm'));
  assert.equal(repeated.summary.independentContrasts, 6);
  assert.equal(repeated.summary.inconsistencyDf, 0); // ABCD counted once: 3 - 3.
  assert.equal(repeated.summary.trialContrastDf, 3); // Both trials: (3 + 3) - 3.
});
test('distinct-design keys preserve treatment label boundaries', () => {
  const p = api.analyse([
    { study: 'one', treatments: ['A', 'B|C', 'X'] },
    { study: 'two', treatments: ['A|B', 'C', 'X'] },
    { study: 'three', treatments: ['C', 'X', 'A|B'] }
  ]);
  assert.equal(p.summary.treatments, 5);
  assert.equal(p.summary.inconsistencyDf, 0); // Two designs: (2 + 2) - 4.
  assert.equal(p.summary.trialContrastDf, 2);
});
test('single-arm isolated treatment disconnects the projection but retains every arm and trial', () => {
  const p = api.analyse(fixture('single_arm_isolate'));
  assert.equal(p.summary.components, 2); assert.equal(p.summary.trials, 4);
  assert.equal(p.summary.arms, 6); assert.equal(p.summary.singleArmTrials, 2);
  assert.deepEqual(p.unipartite.degrees, [1, 2, 1, 0]);
  assert.deepEqual(p.bipartite.trialDegrees, [2, 2, 1, 1]);
  assert.deepEqual(p.bipartite.treatmentDegrees, [2, 2, 1, 1]);
  assert.equal(p.unipartite.averagePathLength, null); assert.equal(p.summary.inconsistencyDf, null);
  assert.equal(p.summary.trialContrastDf, null);
  assert.equal(p.unipartite.distances[0][3], null);
  assert.ok(p.warnings.some(w => /disconnected/.test(w)));
  assert.ok(p.warnings.some(w => /single-arm/.test(w)));
  const connected = api.analyse(fixture('single_arm_connected'));
  assert.equal(connected.summary.connected, true);
  assert.equal(connected.summary.inconsistencyDf, 0); // AB, BC, A: (1 + 1 + 0) - 2.
  assert.equal(connected.summary.trialContrastDf, 0);
  assert.match(connected.summary.notes.inconsistencyDfDefinition, /single-arm designs contribute 0/);
  assert.match(connected.summary.notes.trialContrastDfDefinition, /single-arm trials contribute 0/);
  assert.ok(connected.warnings.some(w => /single-arm designs contribute 0/.test(w)));
  const singleton = api.analyse(fixture('singleton'));
  assert.equal(singleton.summary.inconsistencyDf, 0);
  assert.equal(singleton.summary.trialContrastDf, 0);
});
test('undefined metrics are null with reasons; no nonfinite or undefined values anywhere', () => {
  function finite(value) {
    assert.notEqual(value, undefined);
    if (typeof value === 'number') assert.ok(Number.isFinite(value));
    if (value && typeof value === 'object') Object.values(value).forEach(finite);
  }
  for (const f of reference.fixtures) {
    const p = api.analyse(f.trials); finite(p);
    for (const section of [p.unipartite, p.bipartite, p.summary]) {
      for (const [key, value] of Object.entries(section)) if (value === null)
        assert.ok(typeof section.notes[key] === 'string' && section.notes[key].length > 0, f.id + ':' + key);
    }
  }
  const singleton = api.analyse(fixture('singleton'));
  for (const key of ['density', 'clustering', 'averagePathLength', 'normalisedDegreeIrregularity', 'assortativity'])
    assert.equal(singleton.unipartite[key], null);
  assert.equal(singleton.unipartite.degreeIrregularity, 0);
  assert.equal(api.analyse(fixture('constant_treatment_degree')).bipartite.assortativity, null);
});

// The unit-test runner on GitHub has neither R with igraph nor Python with networkx. The values those engines gave are
// stored and always compared; only running the engines again is skipped where they are missing.
const R_CMD = process.env.R_SCRIPT || 'Rscript', PY_CMD = process.env.PYTHON || 'python';
function missing(command, args, name) {
  const probe = spawnSync(command, args, { encoding: 'utf8', timeout: 60000, windowsHide: true });
  return !probe.error && probe.status === 0 ? false : `${name} is not installed here; the stored values are compared instead`;
}
const NO_LIVE = { igraph: missing(R_CMD, ['-e', 'library(igraph);library(jsonlite)'], 'R with igraph and jsonlite'),
  networkx: missing(PY_CMD, ['-I', '-c', 'import networkx'], 'Python with networkx') };
for (const engine of ['igraph', 'networkx']) {
  for (const f of reference.fixtures) test(`${engine} stored oracle: ${f.id}`, () => {
    const expected = reference.oracles[engine].cases.find(c => c.id === f.id);
    assert.ok(expected, 'oracle case is present');
    close(api.analyse(f.trials), expected.profile, `${engine}:${f.id}`);
  });
  test(`${engine} live oracle independently reproduces stored values and agrees with JS`, { skip: NO_LIVE[engine] }, () => {
    const script = fileURLToPath(new URL(engine === 'igraph' ? 'oracle.R' : 'oracle.py', folder));
    const command = engine === 'igraph' ? (process.env.R_SCRIPT || 'Rscript') : (process.env.PYTHON || 'python');
    const result = spawnSync(command, engine === 'igraph' ? [script] : ['-I', script],
      { encoding: 'utf8', timeout: 90000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    const fresh = JSON.parse(result.stdout);
    assert.equal(fresh.engine, engine);
    assert.equal(fresh.cases.length, reference.fixtures.length);
    fresh.cases.forEach((c, i) => {
      assert.equal(c.id, reference.fixtures[i].id);
      close(c.profile, reference.oracles[engine].cases[i].profile, `${engine} reproducibility ${c.id}`);
      close(api.analyse(reference.fixtures[i].trials), c.profile, `${engine} live ${c.id}`);
    });
  });
}

test('invariant under trial ordering', () => {
  for (const f of reference.fixtures) assert.deepEqual(api.analyse([...f.trials].reverse()), api.analyse(f.trials));
});
test('invariant under treatment ordering within each trial', () => {
  for (const f of reference.fixtures) assert.deepEqual(api.analyse(f.trials.map(t =>
    ({ ...t, treatments: [...t.treatments].reverse() }))), api.analyse(f.trials));
});
test('invariant under treatment and study relabelling, including permuted label sorting', () => {
  for (const f of reference.fixtures) {
    const a = api.analyse(f.trials), map = new Map(a.unipartite.treatments.map((t, i, all) =>
      [t, 'renamed-' + String(all.length - i).padStart(3, '0')]));
    const b = api.analyse(f.trials.map((t, i) => ({ study: 'new-' + (f.trials.length - i),
      treatments: t.treatments.map(x => map.get(x)) })));
    close(b.summary, a.summary);
    for (const key of ['density', 'assortativity', 'clustering', 'averagePathLength', 'triangles',
      'connectedTriples', 'meanWeightedDegree', 'degreeIrregularity', 'normalisedDegreeIrregularity'])
      close(b.unipartite[key], a.unipartite[key], `${f.id}:${key}`);
    close(b.bipartite.density, a.bipartite.density); close(b.bipartite.assortativity, a.bipartite.assortativity);
    const permutation = a.unipartite.treatments.map(x => b.unipartite.treatments.indexOf(map.get(x)));
    for (let i = 0; i < permutation.length; i++) {
      for (const key of ['degrees', 'weightedDegrees'])
        assert.equal(b.unipartite[key][permutation[i]], a.unipartite[key][i]);
      assert.equal(b.bipartite.treatmentDegrees[permutation[i]], a.bipartite.treatmentDegrees[i]);
      for (let j = 0; j < permutation.length; j++)
        assert.equal(b.unipartite.distances[permutation[i]][permutation[j]], a.unipartite.distances[i][j]);
    }
    for (const edge of a.unipartite.edges) {
      const [x, y] = [map.get(edge.t1), map.get(edge.t2)].sort();
      assert.equal(b.unipartite.edges.find(e => e.t1 === x && e.t2 === y).multiplicity, edge.multiplicity);
    }
  }
});
test('seeded30 fixture regenerates exactly from the disclosed PRNG without targets', () => {
  let state = reference.randomGenerator.seed;
  const index = n => { state = (1664525 * state + 1013904223) >>> 0; return Math.floor(state * n / 4294967296); };
  const labels = Array.from({ length: 30 }, (_, i) => 'T' + String(i).padStart(2, '0'));
  const arms = labels.slice(0, -1).map((x, i) => [x, labels[i + 1]]);
  for (let i = 0; i < 75; i++) {
    const size = 2 + index(4), pool = [...labels], chosen = [];
    for (let j = 0; j < size; j++) chosen.push(pool.splice(index(pool.length), 1)[0]);
    arms.push(chosen);
  }
  assert.deepEqual(fixture('seeded30').map(t => t.treatments), arms);
});
test('does not mutate frozen input or options', () => {
  const input = Object.freeze(fixture('figure1').map(t => Object.freeze({
    study: t.study, treatments: Object.freeze([...t.treatments])
  })));
  checkFigure1({ analyse: () => api.analyse(input, Object.freeze({})) });
});
test('prototype-like and Unicode labels are preserved without object-key collisions', () => {
  const p = api.analyse([
    { study: '__proto__', treatments: ['__proto__', 'constructor', 'α'] },
    { study: 'constructor', treatments: ['α', 'toString'] }
  ]);
  assert.equal(p.summary.treatments, 4); assert.equal(p.summary.distinctComparisons, 4);
  assert.deepEqual(p.unipartite.weightedDegrees, [2, 2, 1, 3]);
});

const refusalCases = [
  ['non-array', {}], ['null', null], ['string', 'AB'], ['empty', []], ['sparse trials', Array(1)],
  ['null trial', [null]], ['missing study', [{ treatments: ['A'] }]],
  ['numeric study', [{ study: 1, treatments: ['A'] }]], ['empty study', [{ study: '', treatments: ['A'] }]],
  ['blank study', [{ study: '  ', treatments: ['A'] }]], ['missing treatments', [{ study: 'a' }]],
  ['non-array treatments', [{ study: 'a', treatments: 'AB' }]], ['empty treatments', [{ study: 'a', treatments: [] }]],
  ['duplicate treatment', [{ study: 'a', treatments: ['A', 'A'] }]],
  ['prototype duplicate', [{ study: 'a', treatments: ['__proto__', '__proto__'] }]],
  ['empty label', [{ study: 'a', treatments: [''] }]], ['blank label', [{ study: 'a', treatments: [' \t'] }]],
  ['numeric label', [{ study: 'a', treatments: [1] }]], ['null label', [{ study: 'a', treatments: [null] }]],
  ['undefined label', [{ study: 'a', treatments: [undefined] }]], ['sparse treatments', [{ study: 'a', treatments: Array(1) }]],
  ['boxed string label', [{ study: 'a', treatments: [new String('A')] }]],
  ['duplicate study', [{ study: 'a', treatments: ['A'] }, { study: 'a', treatments: ['B'] }]]
];
for (const [name, trials] of refusalCases) test('refuses ' + name, () => {
  assert.throws(() => api.analyse(trials), error => error instanceof RangeError && !!error.message);
});
test('options are reserved: accepts an empty object, refuses unsupported options', () => {
  for (const opts of [null, [], 'x', 1, { weights: true }])
    assert.throws(() => api.analyse(fixture('figure1'), opts), RangeError);
  assert.deepEqual(api.analyse(fixture('figure1'), {}), api.analyse(fixture('figure1')));
});

test('contrast adapter groups complete multi-arm rows, ignoring outcome fields', () => {
  const converted = api.fromContrastRows([
    { study: 's001', t1: 'B', t2: 'C', yi: 4 }, { study: 's001', t1: 'A', t2: 'B' },
    { study: 's001', t1: 'C', t2: 'A' }, { study: 's002', t1: 'D', t2: 'A' },
    { study: 's003', t1: 'C', t2: 'B' }
  ]);
  assert.deepEqual(converted, { trials: fixture('figure1'), warnings: [] });
});
test('contrast adapter permits missing pairs with a warning and completes the trial clique', () => {
  const rows = [{ study: 'x', t1: 'A', t2: 'B' }, { study: 'x', t1: 'A', t2: 'C' }];
  const c = api.fromContrastRows(rows);
  assert.deepEqual(c.trials, [{ study: 'x', treatments: ['A', 'B', 'C'] }]);
  assert.equal(c.warnings.length, 1); assert.match(c.warnings[0], /incomplete pair coverage/);
  assert.equal(api.analyse(c.trials).unipartite.triangles, 1);
  assert.deepEqual(api.fromContrastRows([...rows].reverse()), c);
});
test('contrast adapter uses collision-safe study and pair keys', () => {
  const c = api.fromContrastRows([
    { study: '__proto__', t1: '__proto__', t2: 'constructor' },
    { study: 'constructor', t1: 'A|B', t2: 'C' }, { study: 'constructor', t1: 'A', t2: 'B|C' }
  ]);
  assert.equal(c.trials.length, 2); assert.equal(c.trials[1].treatments.length, 4);
});
test('contrast adapter refuses malformed, duplicate, reversed-duplicate and self-comparison rows', () => {
  const row = { study: 's', t1: 'A', t2: 'B' };
  for (const rows of [null, {}, [], Array(1), [null], [{}], [{ ...row, study: 1 }],
    [{ ...row, t1: '' }], [{ ...row, t2: null }], [{ ...row, t2: 'A' }],
    [row, row], [row, { ...row, t1: 'B', t2: 'A' }]])
    assert.throws(() => api.fromContrastRows(rows), RangeError);
});

test('browser global works without modern collection or globalThis dependencies', () => {
  const context = vm.createContext({ Map: undefined, Set: undefined, globalThis: undefined, Promise: undefined });
  vm.runInContext(source, context);
  const output = context.AlmNmaNetworkStructure.analyse(fixture('figure1'));
  assert.equal(output.unipartite.averagePathLength, 4 / 3);
  assert.equal(output.unipartite.assortativity, -5 / 7);
});
test('UMD supports self and AMD without installing another global', () => {
  const browser = { self: {} }; vm.runInNewContext(source, browser);
  assert.equal(browser.self.AlmNmaNetworkStructure.analyse(fixture('star4')).unipartite.assortativity, -1);
  let exported;
  function define(deps, factory) { assert.equal(deps.length, 0); exported = factory(); }
  define.amd = {};
  const context = { define }; vm.runInNewContext(source, context);
  assert.equal(exported.analyse(fixture('figure1')).summary.arms, 7);
  assert.equal(context.AlmNmaNetworkStructure, undefined);
});
test('fail-first guard kills an ordered-pair APL mutant with the unchanged hand-derived assertion', () => {
  const u = api.analyse(fixture('figure1')).unipartite;
  const orderedDistanceSum = u.distances.flat().reduce((sum, d) => sum + d, 0);
  assert.equal(2 * orderedDistanceSum / (4 * 3), 2 * u.averagePathLength);
  const marker = '2 * distanceSum / (n * (n - 1))';
  assert.equal(source.split(marker).length, 2);
  const mutant = source.replace(marker, '4 * distanceSum / (n * (n - 1))');
  const sandbox = { module: { exports: {} } }; vm.runInNewContext(mutant, sandbox);
  // JSON crosses VM realms so deep equality cannot fail merely because of realm identity.
  const broken = { analyse: trials => JSON.parse(JSON.stringify(sandbox.module.exports.analyse(trials))) };
  assert.equal(broken.analyse(fixture('figure1')).unipartite.averagePathLength, 8 / 3);
  assert.throws(() => checkFigure1(broken), error => error.code === 'ERR_ASSERTION' && error.actual === 8 / 3 && error.expected === 4 / 3);
  checkFigure1(api);
});

// Independent review fixtures and exact integer/Fraction moments: the output of review-oracle.py, stored.
// Renew with: python -I validation/nma-network-structure/review-oracle.py > validation/nma-network-structure/review-reference.json
let independentReview;
function reviewCases() {
  if (!independentReview) {
    independentReview = JSON.parse(readFileSync(new URL('review-reference.json', folder), 'utf8')).cases;
    assert.equal(independentReview.length, 18);
  }
  return independentReview;
}
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}
function checkNullContract(profile) {
  function walk(value) {
    assert.notEqual(value, undefined);
    if (typeof value === 'number') assert.ok(Number.isFinite(value));
    if (value && typeof value === 'object') Object.values(value).forEach(walk);
  }
  walk(profile);
  for (const section of [profile.unipartite, profile.bipartite, profile.summary]) {
    for (const [key, value] of Object.entries(section)) if (value === null)
      assert.ok(typeof section.notes[key] === 'string' && section.notes[key].length > 0, key);
  }
  if (profile.unipartite.distances.some(row => row.includes(null)))
    assert.match(profile.unipartite.notes.distances, /unreachable/);
}
for (const id of ['star7', 'path6', 'cycle7', 'complete5', 'bridge_triangles',
  'multiarm_repeats', 'single_multiarm5', 'single_arm_repeats', 'only_single_arms',
  'single_arm_connected', 'single_arm_only_treatment', 'disconnected_forest',
  'disconnected_cycle', 'disjoint_complete', 'weighted_star7', 'weighted_complete5',
  'seeded60', 'prototype_labels']) {
  test('independent adversarial oracle, frozen input and null contract: ' + id, () => {
    const f = reviewCases().find(c => c.id === id);
    assert.ok(f);
    const before = JSON.stringify(f.trials);
    const actual = api.analyse(deepFreeze(f.trials), Object.freeze({}));
    close(actual, f.expected, id);
    assert.equal(JSON.stringify(f.trials), before);
    checkNullContract(actual);
  });
}
test('review hand derivations: seven-leaf star, six-node path, bridged triangles, K5', () => {
  const expected = {
    // densityU, densityB, variance, CV^2, rU, clustering, APL, designDf
    star7: [1/4, 1/4, 63/16, 9/7, -1, 0, 7/4, 0],
    path6: [1/3, 1/3, 2/9, 2/25, -1/4, 0, 7/3, 0],
    bridge_triangles: [7/15, 1/3, 2/9, 2/49, -1/6, 3/5, 9/5, 2],
    complete5: [1, 2/5, 0, 0, null, 1, 1, 6]
  };
  for (const [id, values] of Object.entries(expected)) {
    const p = api.analyse(reviewCases().find(f => f.id === id).trials);
    const u = p.unipartite;
    close([u.density, p.bipartite.density, u.degreeIrregularity,
      u.normalisedDegreeIrregularity, u.assortativity, u.clustering,
      u.averagePathLength, p.summary.inconsistencyDf], values, id);
    assert.equal(p.bipartite.assortativity, null); // All trials have two arms.
    assert.equal(p.summary.trialContrastDf, values[7]);
    assert.equal(p.summary.components, 1);
  }
});
test('the stored review values are what review-oracle.py gives', { skip: NO_LIVE.networkx }, () => {
  const run = spawnSync(PY_CMD, ['-I', fileURLToPath(new URL('review-oracle.py', folder))],
    { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  assert.equal(run.status, 0, run.error?.message || run.stderr);
  const fresh = JSON.parse(run.stdout).cases;
  assert.deepEqual(fresh.map(c => [c.id, c.trials]), reviewCases().map(c => [c.id, c.trials]));
  fresh.forEach((c, i) => close(c.expected, reviewCases()[i].expected, 'review reproducibility ' + c.id));
});
test('independent review igraph incidence-matrix oracle agrees on all 18 new fixtures', { skip: NO_LIVE.igraph }, () => {
  const fixtures = reviewCases().map(({ id, trials }) => ({ id, trials }));
  const run = spawnSync(process.env.R_SCRIPT || 'Rscript',
    [fileURLToPath(new URL('review-oracle.R', folder))],
    { input: JSON.stringify({ cases: fixtures }), encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  assert.equal(run.status, 0, run.error?.message || run.stderr);
  const cases = JSON.parse(run.stdout).cases;
  assert.equal(cases.length, fixtures.length);
  for (const [i, f] of cases.entries()) {
    assert.equal(f.id, fixtures[i].id);
    close(api.analyse(fixtures[i].trials), f.expected, 'review igraph ' + f.id);
    close(reviewCases()[i].expected, f.expected, 'review oracle agreement ' + f.id);
  }
});
test('large-N star variance retains absolute 1e-10 precision and label-order invariance', () => {
  const n = 2500;
  const make = hub => Array.from({ length: n - 1 }, (_, i) =>
    ({ study: 'large-' + i, treatments: [hub, 'leaf-' + i] }));
  const expected = (n - 1) * (n - 2) ** 2 / n ** 2;
  for (const hub of ['aaa-hub', 'zzz-hub']) {
    const p = api.analyse(make(hub)), u = p.unipartite;
    close(u.degreeIrregularity, expected, hub);
    close(u.normalisedDegreeIrregularity, (n - 2) ** 2 / (4 * (n - 1)), hub);
    close(u.averagePathLength, 2 * (n - 1) / n);
    assert.equal(u.assortativity, -1);
    assert.equal(p.summary.shape, 'star');
  }
});
test('review adapter: frozen incomplete and disjoint pairs disclose clique completion', () => {
  for (const pairs of [[['a', 'b'], ['b', 'c']], [['a', 'b'], ['c', 'd']]]) {
    const rows = deepFreeze(pairs.map(([t1, t2]) => ({ study: '__proto__', t1, t2 })));
    const before = JSON.stringify(rows), result = api.fromContrastRows(rows);
    assert.equal(JSON.stringify(rows), before);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /union as one multi-arm trial implies all pairs/);
    const p = api.analyse(result.trials), n = result.trials[0].treatments.length;
    assert.equal(p.summary.distinctComparisons, n * (n - 1) / 2);
    assert.equal(p.summary.inconsistencyDf, 0);
  }
});
test('review adapter: inconsistent outcomes ignored, reversed and self pairs refused', () => {
  const rows = deepFreeze([
    { study: 'constructor', t1: '__proto__', t2: 'a', yi: 1 },
    { study: 'constructor', t1: 'a', t2: 'b', yi: 1 },
    { study: 'constructor', t1: '__proto__', t2: 'b', yi: 99 }
  ]);
  assert.equal(api.fromContrastRows(rows).warnings.length, 0);
  assert.throws(() => api.fromContrastRows([...rows, { ...rows[0], t1: 'a', t2: '__proto__' }]), RangeError);
  assert.throws(() => api.fromContrastRows([{ study: 'x', t1: 'a', t2: 'a' }]), RangeError);
});
test('review rejects non-string types, duplicate arms and empty or sparse arrays', () => {
  for (const value of [false, 0n, Symbol('x'), {}, [], new String('x')]) {
    assert.throws(() => api.analyse([{ study: 'x', treatments: [value] }]), RangeError);
    assert.throws(() => api.fromContrastRows([{ study: 'x', t1: 'a', t2: value }]), RangeError);
  }
  for (const treatments of [[], Array(2), ['constructor', 'constructor'], ['x', 'x']])
    assert.throws(() => api.analyse([{ study: 'review', treatments }]), RangeError);
  assert.throws(() => api.analyse([]), RangeError);
  assert.throws(() => api.fromContrastRows([]), RangeError);
});
