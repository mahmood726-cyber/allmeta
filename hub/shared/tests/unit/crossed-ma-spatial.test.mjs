import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);

// ---- spatial-blockers ----
{

const S = require('../../../../crossed-ma/struct.js');
// Synthetic adversarial-review fixtures, not study data.
const ridge = { yi: [0, 1, 2, 3], vi: Array(4).fill(0.05),
  inner: ['a', 'b', 'c', 'd'], outer: Array(4).fill('study'),
  coords: [[0], [1], [2], [3]], struct: 'SPLIN', method: 'REML' };
const ridgeError = /variance and range.*not identifiable.*REML.*largest within-study distance/i;
const reverse = (input, order) => Object.fromEntries(Object.entries(input).map(([k, v]) =>
  [k, ['yi', 'vi', 'inner', 'outer', 'coords'].includes(k) ? order.map(i => v[i]) : v]));

test('SPLIN REML likelihood is constant along tau2/rho beyond the largest distance', () => {
  const ll = [3, 10, 100].map(rho => S.logLikAt(ridge, [0.5 * rho], [rho]).logLik);
  ll.forEach(value => assert.ok(Math.abs(value - ll[0]) < 1e-10));
});

test('SPLIN refuses inference on the single-study REML ridge, including the cutoff', () => {
  for (const start of [undefined, [1.5, 3], [50, 100]]) {
    assert.throws(() => S.fit({ ...ridge, start }), ridgeError);
  }
});

test('SPLIN ridge detection is invariant to distance units and row order', () => {
  for (const scale of [1e-10, 1, 1e10]) {
    const input = { ...ridge, coords: ridge.coords.map(([x]) => [x * scale]) };
    assert.throws(() => S.fit(reverse(input, [3, 1, 0, 2])), ridgeError);
  }
});

test('SPLIN ridge detection uses observed distances, excluding unused matrix labels', () => {
  const positions = [0, 1, 2, 3, 1e6];
  assert.throws(() => S.fit({ ...ridge, coords: undefined,
    dist: { labels: [...ridge.inner, 'unused'],
      matrix: positions.map(a => positions.map(b => Math.abs(a - b))) } }), ridgeError);
});

test('SPLIN keeps identifiable short-range REML, ML and independent-study fits', () => {
  const short = S.fit({ ...ridge, yi: [0, 1, 0, -1] });
  assert.ok(short.rho[0] < 3 && short.tau2[0] > 0);
  assert.ok(Number.isFinite(short.se[0]));
  assert.ok(Number.isFinite(S.fit({ ...ridge, method: 'ML' }).se[0]));
  assert.ok(Number.isFinite(S.fit({ ...ridge, outer: ['x', 'x', 'y', 'y'] }).se[0]));
});

test('the panel clears results and disables downloads when SPLIN inference is unidentified', () => {
  const source = readFileSync(new URL('../../../../crossed-ma/struct-panel.js', import.meta.url), 'utf8');
  const status = source.slice(source.indexOf('  function setStatus('), source.indexOf('  // Estimates with intervals'));
  const runner = source.slice(source.indexOf('  function run()'), source.indexOf('  $("almst-run").addEventListener'));
  const elements = { 'almst-out': { innerHTML: 'previous result' } };
  let rendered = false;
  const context = vm.createContext({ G: S, window: { __almStruct: {} }, last: {},
    $: id => elements[id] ||= {}, readInputs: () => ({ input: ridge, issues: [] }),
    render() { rendered = true; } });
  vm.runInContext(status + runner, context);
  assert.equal(vm.runInContext('run()', context), false);
  assert.match(elements['almst-status'].textContent, ridgeError);
  assert.equal(rendered, false);
  assert.equal(elements['almst-out'].innerHTML, '');
  assert.equal(elements['almst-csv'].disabled, true);
  assert.equal(elements['almst-r'].disabled, true);
  assert.equal(context.window.__almStruct, null);
});

const distances = { yi: [0, 0.2, 0.4, 1, 1.2, 1.4], vi: Array(6).fill(0.05),
  inner: ['a', 'b', 'c', 'a', 'b', 'c'], outer: ['x', 'x', 'x', 'y', 'y', 'y'],
  struct: 'SPEXP', method: 'REML' };
const matrixInput = (matrix, scale) => ({ ...distances,
  dist: { labels: ['a', 'b', 'c'], matrix: matrix.map(row => row.map(x => x * scale)) } });

for (const scale of [1e-10, 1, 1e10]) {
  for (const entry of ['fit', 'logLikAt']) {
    test(`${entry} rejects asymmetric distances at scale ${scale} in either row order`, () => {
      const input = matrixInput([[0, 1, 2], [1.9, 0, 1], [2, 1, 0]], scale);
      for (const order of [[0, 1, 2, 3, 4, 5], [2, 1, 0, 5, 4, 3]]) {
        assert.throws(() => S[entry](reverse(input, order), [0.3], [scale]), /not symmetric/i);
      }
    });
  }
}

test('valid symmetric distances retain the same likelihood across units and row orders', () => {
  const expected = S.logLikAt(matrixInput([[0, 1, 2], [1, 0, 1], [2, 1, 0]], 1), [0.3], [1]);
  for (const scale of [1e-10, 1, 1e10]) {
    const input = matrixInput([[0, 1, 2], [1, 0, 1], [2, 1, 0]], scale);
    for (const order of [[0, 1, 2, 3, 4, 5], [2, 1, 0, 5, 4, 3]]) {
      const actual = S.logLikAt(reverse(input, order), [0.3], [scale]);
      assert.ok(Math.abs(actual.logLik - expected.logLik) < 1e-10);
    }
  }
});

test('symmetry validation allows relative roundoff at small distance scales', () => {
  const input = matrixInput([[0, 1, 2], [1 + 1e-12, 0, 1], [2, 1, 0]], 1e-10);
  assert.ok(Number.isFinite(S.logLikAt(input, [0.3], [1e-10]).logLik));
});

}

// ---- spatial-profile ----
{

const S = require('../../../../crossed-ma/struct.js');

// Synthetic adversarial-review fixture, seed 13 (repro-spgau.csv), not study data.
// Independent matrix-form REML profiling in R 4.6.0, checked with metafor 5.2.1:
// maximize over log(range) on [-12, 12], refining each grid-local maximum with
// optimize(), then uniroot(2 * (maxLL - profileLL(tau2)) - qchisq(.95, 1)).
const rows = [
  ['g0', 4.820601333049126, 2.6132645801408216, -1.6763, 0.11215451620635576],
  ['g0', 1.0489837947534397, 0.9303329529939219, 0.9104, 0.03647088497062213],
  ['g0', 2.839561810833402, 2.8025484521640465, 0.5134, 0.17771487971884198],
  ['g0', 3.184837832232006, 3.3720669633476064, -1.2468, 0.12952943858806976],
  ['g1', 4.13823121052701, 0.4850734554929659, 0.4583, 0.15377401430276222],
  ['g1', 4.2179478268371895, 0.7858371565816924, -0.5821, 0.043009315385716035],
  ['g1', 2.2024512832285836, 1.4015870419098064, 0.2802, 0.07844103174400516],
  ['g1', 1.4581606566207483, 1.0463326348690316, 0.4067, 0.0919162946299184],
  ['g2', 0.1899998151930049, 0.6217551202280447, 0.4967, 0.17806662097689696],
  ['g2', 4.25542329729069, 4.6432937699137256, 1.7934, 0.040191092110471796],
  ['g2', 0.4325437528314069, 1.0695526812924072, 0.685, 0.14097351683420128],
  ['g2', 4.282985947211273, 3.363152827951126, 0.5123, 0.06662732889060863],
];
const input = {
  yi: rows.map(r => r[3]), vi: rows.map(r => r[4]),
  outer: rows.map(r => r[0]), inner: rows.map((_, i) => String(i)),
  coords: rows.map(r => r.slice(1, 3)), struct: 'SPGAU', method: 'REML', level: 0.95,
};
const fit = S.fit(input);
const cutoff = 3.841458820694124;

test('SPGAU variance profile searches beyond a converged short-range plateau', () => {
  const tau2 = 2.3202676560769744, range = 1.783103447412;
  const alternative = S.logLikAt(input, [tau2], [range]).logLik;
  assert.ok(Math.abs(alternative - (-16.282699620938)) < 1e-6, 'metafor fixed-parameter likelihood');
  const profiled = fit.profileLogLik(0, tau2);
  assert.ok(profiled >= alternative - 1e-6, `profile ${profiled} is below feasible likelihood ${alternative}`);
  assert.ok(2 * (fit.logLik - profiled) < cutoff, 'the old upper endpoint belongs inside the interval');
});

for (const distanceScale of [1, 1000]) {
  test(`SPGAU variance interval agrees with independent R profiling (distance scale ${distanceScale})`, () => {
    const f = distanceScale === 1 ? fit : S.fit({ ...input,
      coords: input.coords.map(c => c.map(x => x * distanceScale)) });
    const ci = f.profileInterval(0);
    assert.equal(f.converged, true);
    assert.equal(ci.unreliable, false);
    assert.ok(Math.abs(ci.upper - 3.613970212056) < 1e-6, `upper ${ci.upper}, R 3.613970212056`);
    assert.ok(Math.abs(ci.lower - 0.35141181507037184) < 1e-6, `lower ${ci.lower}`);
    for (const edge of [ci.lower, ci.upper]) {
      assert.ok(Math.abs(2 * (f.logLik - f.profileLogLik(0, edge)) - cutoff) < 1e-6,
        `profile deviance at ${edge} must reach the cutoff`);
    }
  });
}

}

// ---- spatial-review ----
{

const S = require('../../../../crossed-ma/struct.js');
const ref = JSON.parse(readFileSync(new URL('../../../../crossed-ma/validate/spatial-reference.json', import.meta.url), 'utf8'));
function plane(struct, translated = false) {
  const d = ref.sets.plane3, regions = [...new Set(d.region)];
  return { yi: d.yi, vi: d.vi, inner: d.site, outer: d.region, struct, method: 'REML',
    coords: d.x.map((x, i) => [x + (translated ? regions.indexOf(d.region[i]) * 1e6 : 0), d.y[i]]) };
}
function near(a, b, what) { assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} vs ${b}`); }

test('SPSPH joint fit is invariant to independent translations of its regions', () => {
  const input = plane('SPSPH', true), original = S.fit(plane('SPSPH')), moved = S.fit(input);
  const gradient = S.logLikAt(input, moved.tau2, moved.rho).gradient;
  assert.equal(moved.converged, true);
  assert.ok(Math.abs(gradient[1]) < 1e-6, `joint convergence with range gradient ${gradient[1]}`);
  near(moved.rho[0], original.rho[0], 'range');
  near(moved.logLik, original.logLik, 'log-likelihood');
  near(moved.se[0], original.se[0], 'SE');
  const reference = ref.cases.find(c => c.id === 'plane3-SPSPH-REML-euclidean-z');
  near(moved.rho[0], reference.exact.rho, 'R optimum range');
  assert.equal(moved.atKink, false, 'SPSPH has a continuous first derivative at the cutoff');
});

test('a fixed-range candidate cannot supply a joint convergence flag after a distant start', () => {
  const input = { ...plane('SPSPH'), start: [0.5, 1e6] };
  const fit = S.fit(input), at = S.logLikAt(input, fit.tau2, fit.rho);
  assert.ok(!fit.converged || Math.abs(at.gradient[1]) < 1e-6,
    `converged=${fit.converged}, range gradient=${at.gradient[1]}`);
  assert.equal(fit.atKink, false);
});

test('SPLIN retains a genuine corner maximum with opposing one-sided slopes', () => {
  const input = { ...plane('SPLIN', true), method: 'ML' }, fit = S.fit(input);
  const original = S.fit({ ...plane('SPLIN'), method: 'ML' });
  assert.equal(fit.converged, true);
  assert.equal(fit.atKink, true);
  near(fit.logLik, original.logLik, 'corner log-likelihood');
  const h = fit.rho[0] * 1e-7;
  const left = S.logLikAt(input, fit.tau2, [fit.rho[0] - h]).gradient[1];
  const right = S.logLikAt(input, fit.tau2, [fit.rho[0] + h]).gradient[1];
  assert.ok(left >= -1e-6 && right <= 1e-6, `corner slopes ${left}, ${right}`);
});

}

// ---- spatial-ridge ----
{

const S = require('../../../../crossed-ma/struct.js');
// Synthetic adversarial-review fixture, not study data.
const input = { yi: [1.1, 0.9, 3.1, 2.9], vi: Array(4).fill(0.1),
  inner: ['0', '0', '1', '1'], outer: Array(4).fill('study'),
  coords: [[0], [0], [1], [1]], struct: 'SPEXP', method: 'REML' };
const ridgeError = /variance and range.*not identifiable.*REML.*one study.*one distinct positive distance/i;

test('the reported REML ridge has equal likelihood but different mean precision', () => {
  const points = [0.01, 100].map(rho => {
    const correlation = Math.exp(-1 / rho), tau2 = 1.95 / -Math.expm1(-1 / rho);
    return { ll: S.logLikAt(input, [tau2], [rho]).logLik,
      // Balanced four-row GLS: Var(mean) = vi/4 + tau2*(1 + correlation)/2.
      se: Math.sqrt(0.1 / 4 + tau2 * (1 + correlation) / 2) };
  });
  assert.ok(Math.abs(points[0].ll - points[1].ll) < 1e-10);
  assert.ok(Math.abs(points[0].se - 1) < 1e-10);
  assert.ok(points[1].se > 13, 'the common likelihood does not identify mean precision');
});

for (const struct of ['SPEXP', 'SPGAU', 'SPLIN', 'SPRAT', 'SPSPH']) {
  test(`${struct} refuses the single-study REML ridge before reporting inference`, () => {
    assert.throws(() => S.fit({ ...input, struct }), ridgeError);
  });
}

test('the ridge guard handles row order, coordinate scale, unequal variances and correlated sampling errors', () => {
  const order = [3, 0, 2, 1];
  for (const scale of [1e-8, 1, 1e8]) {
    assert.throws(() => S.fit({ ...input, yi: order.map(i => input.yi[i]),
      coords: order.map(i => [input.coords[i][0] * scale]),
      vi: [0.1, 0.2, 0.15, 0.3], rhoW: 0.2, test: 't', start: [195, 100 * scale] }), ridgeError);
  }
});

test('the ridge guard covers distance matrices with repeated locations and unused labels', () => {
  const labels = ['a', 'b', 'c', 'd', 'unused'];
  const position = [0, 0, 1, 1, 9];
  assert.throws(() => S.fit({ ...input, coords: undefined, inner: labels.slice(0, 4),
    dist: { labels, matrix: position.map(a => position.map(b => Math.abs(a - b))) } }), ridgeError);
});

test('three equidistant locations in one study have the same REML confounding', () => {
  assert.throws(() => S.fit({ ...input, coords: [[0, 0], [0, 0], [1, 0], [0, 1]],
    distance: 'maximum' }), ridgeError);
});

test('the structural REML guard does not reject ML or independent study replication', () => {
  assert.ok(Number.isFinite(S.fit({ ...input, method: 'ML' }).se[0]));
  const replicated = { ...input, yi: [...input.yi, 1.4, 1.2, 2.8, 2.6],
    vi: [...input.vi, ...input.vi], inner: [...input.inner, ...input.inner],
    coords: [...input.coords, ...input.coords], outer: [...input.outer, ...Array(4).fill('second')] };
  assert.ok(Number.isFinite(S.fit(replicated).se[0]));
});

test('one study with distinct positive distances is not rejected by the structural guard', () => {
  assert.ok(Number.isFinite(S.fit({ ...input, coords: [[0], [0], [1], [3]] }).se[0]));
});

}
