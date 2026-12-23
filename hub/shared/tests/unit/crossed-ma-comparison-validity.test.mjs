import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const G = require('../../../../crossed-ma/struct.js');
const K = require('../../../../crossed-ma/page-kit.js');
const panel = readFileSync(new URL('../../../../crossed-ma/struct-panel.js', import.meta.url), 'utf8');
const render = panel.slice(panel.indexOf('  function render('), panel.indexOf('  function rName('));
const actions = panel.slice(panel.indexOf('  function csv('), panel.indexOf('  $("almst-run").addEventListener'));

// Synthetic review reproduction, not study data. Execute the actual panel run,
// renderer and exporter with the real engine and only the DOM/input plumbing stubbed.
function run(struct = 'SPEXP', distance = 'manhattan', compare = true) {
  const coords = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const input = {
    yi: [.2, .9, 1.1, 2, 0, 1.1, .9, 2.2], vi: Array(8).fill(.1),
    coords: [...coords, ...coords], inner: ['a', 'b', 'c', 'd', 'a', 'b', 'c', 'd'],
    outer: ['s1', 's1', 's1', 's1', 's2', 's2', 's2', 's2'],
    struct, distance, method: 'REML', fixed: 'intercept',
    innerName: 'x, y', outerName: 'study', coordNames: ['x', 'y'],
  };
  const elements = {}, status = {};
  const $ = id => elements[id] ||= { checked: id === 'almst-compare' && compare };
  const context = vm.createContext({
    K, G, $, window: {}, last: null,
    SPATIAL: ['SPEXP', 'SPGAU', 'SPLIN', 'SPRAT', 'SPSPH'],
    readInputs: () => ({ input, issues: [], notes: [] }), rScript: () => '',
    setStatus: (kind, text) => Object.assign(status, { kind, text }),
    clearOut: message => assert.fail(message),
  });
  vm.runInContext(render + actions + '\nrun();', context);
  return { ...context.window.__almStruct, status, html: $('almst-out').innerHTML,
    csv: vm.runInContext('csv()', context) };
}

const compared = run();
test('comparison preserves the invalid covariance flag even when the selected fit is valid', () => {
  assert.equal(compared.fit.indefiniteG, false);
  const gaussian = compared.comp.find(c => c.struct === 'SPGAU');
  assert.ok(gaussian.AIC < compared.fit.AIC, 'the invalid candidate appears preferable by AIC');
  assert.equal(gaussian.indefiniteG, true);
  assert.equal(compared.comp.find(c => c.struct === 'SPEXP').indefiniteG, false);
});

test('invalid comparison covariance changes the overall status to a warning', () => {
  assert.equal(compared.status.kind, 'warn');
  assert.match(compared.status.text, /comparison.*invalid/i);
});

test('comparison table labels the invalid row and restricts AIC interpretation to valid models', () => {
  const row = compared.html.match(/<tr[^>]*>\s*<t[dh][^>]*>SPGAU[\s\S]*?<\/tr>/)?.[0];
  assert.ok(row, 'SPGAU comparison row exists');
  assert.match(row, /invalid covariance.*not positive semidefinite/i);
  assert.match(compared.html, /Lower AIC or BIC is better only among valid covariance models/i);
});

test('CSV flags invalid comparison rows alongside their fit statistics', () => {
  const row = compared.csv.split(/\r?\n/).find(line => line.startsWith('structure comparison,SPGAU,'));
  assert.ok(row, 'SPGAU export row exists');
  assert.match(row, /invalid covariance.*not positive semidefinite/i);
});

test('the selected invalid model retains its validity flag in the comparison and warning', () => {
  const selected = run('SPGAU');
  assert.equal(selected.comp.find(c => c.struct === 'SPGAU').indefiniteG, true);
  assert.equal(selected.status.kind, 'warn');
  assert.match(selected.html, /id="almst-indefinite"/);
});

for (const compare of [false, true]) {
  test(`CSV preserves selected-model invalidity with comparison ${compare ? 'enabled' : 'disabled'}`, () => {
    const selected = run('SPGAU', 'manhattan', compare);
    assert.equal(selected.fit.indefiniteG, true);
    assert.equal(selected.cis, null, 'profiles are disabled');
    if (!compare) assert.equal(selected.comp, null);
    assert.equal(selected.status.kind, 'warn');
    assert.match(selected.html, /id="almst-indefinite"/);
    assert.ok(Math.abs(selected.fit.beta[0] - 1.05) < 1e-6);
    assert.ok(Math.abs(selected.fit.se[0] - 0.527684244) < 1e-6);
    assert.ok(Math.abs(selected.fit.AIC - 16.613430011) < 1e-6);
    const row = selected.csv.split(/\r?\n/).find(line => line.startsWith('fit,indefiniteG,'));
    assert.ok(row, 'CSV must preserve the selected fit validity independently of comparison rows');
    assert.match(row, /^fit,indefiniteG,true,/);
    assert.match(row, /invalid covariance.*not positive semidefinite/i);
    assert.match(row, /do not use for inference or model selection/i);
  });
}

test('valid comparisons and a valid fit without comparisons keep the success status', () => {
  const valid = run('SPEXP', 'euclidean');
  assert.ok(valid.comp.every(c => !c.indefiniteG));
  assert.equal(valid.status.kind, 'ok');
  assert.doesNotMatch(valid.csv, /invalid covariance/i);
  const alone = run('SPEXP', 'manhattan', false);
  assert.equal(alone.comp, null);
  assert.equal(alone.status.kind, 'ok');
});
