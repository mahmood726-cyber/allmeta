import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const K = require('../../../../crossed-ma/page-kit.js');
const G = require('../../../../shared/crossed-ma.js');
const S = require('../../../../crossed-ma/struct.js');
const read = name => readFileSync(new URL('../../../../crossed-ma/' + name, import.meta.url), 'utf8');
const html = read('index.html'), panel = read('struct-panel.js');
const known = JSON.parse(html.match(/var EX = (.*);/)[1]).known;
const spatial = JSON.parse(panel.match(/\/\*SPATIAL-EXAMPLES\*\/([\s\S]+?)\/\*END-SPATIAL-EXAMPLES\*\//)[1]).spatial;
const plain = value => JSON.parse(JSON.stringify(value));

function inputs(source, end, prefix, values, extra = {}) {
  const elements = Object.fromEntries(Object.entries(values).map(([id, value]) => [prefix + id, { value }]));
  const code = source.slice(source.indexOf('var SPEC ='), source.indexOf(end));
  return plain(vm.runInNewContext(code + '\nreadInputs()', {
    K, G, $: id => elements[id], ...extra,
  }));
}

function knownInput(terms, matrix = known.known) {
  return inputs(html, '    function clearOutputs(', 'f-', {
    data: known.text, terms, known: matrix, mods: '', method: 'REML', test: 'z', level: '0.95', profile: 'no',
  });
}

function spatialInput(data = spatial.text, coords = spatial.coords, struct = 'SPEXP') {
  return inputs(panel, '  function setStatus(', 'almst-', {
    data, coords, struct, outer: 'region', inner: 'x', fixed: 'intercept',
    method: 'REML', test: 'z', level: '0.95', rhow: '0', distance: 'euclidean',
  }, { isSP: s => s.startsWith('SP') });
}

test('known matrix on the implicit parent of species/species2 reaches the engine', () => {
  const parsed = knownInput('species/species2');
  const fit = G.fit(parsed.input);
  assert.equal(fit.converged, true, 'the engine accepts the nested model');
  assert.deepEqual(parsed.issues, []);
  assert.deepEqual(fit.terms.map(t => t.name), ['species', 'species/species2']);
  assert.equal(fit.terms[0].knownCorrelation, true);
  const explicit = knownInput('species, species/species2');
  assert.deepEqual(explicit.issues, []);
  assert.ok(Math.abs(fit.logLik - G.fit(explicit.input).logLik) < 1e-6);
});

test('known matrices still reject names absent from the expanded terms', () => {
  const parsed = knownInput('species/species2', known.known.replace(/^species/, 'nosuch'));
  assert.match(parsed.issues.join('\n'), /"nosuch" is not one of the Random effects terms/);
});

test('renaming spatial coordinates to x,y preserves the input and fitted result', () => {
  const baseline = spatialInput();
  assert.deepEqual(baseline.issues, []);
  const renamed = spatialInput(spatial.text.replace('region,lon,lat,yi,vi', 'region,x,y,yi,vi'), 'x, y');
  assert.deepEqual(renamed.issues, []);
  for (const key of ['yi', 'vi', 'coords', 'outer']) assert.deepEqual(renamed.input[key], baseline.input[key]);
  const a = S.fit(baseline.input), b = S.fit(renamed.input);
  assert.equal(b.converged, true);
  for (const key of ['beta', 'se', 'tau2', 'rho']) assert.deepEqual(b[key], a[key]);
  assert.equal(b.logLik, a.logLik);
});

test('explicit coordinate selection is case-insensitive and reserves variance aliases too', () => {
  const parsed = spatialInput(spatial.text.replace('region,lon,lat,yi,vi', 'region,Var,Y,yi,vi'), ' var , y ');
  assert.deepEqual(parsed.issues, []);
  assert.deepEqual(parsed.input.coordNames, ['Var', 'Y']);
  assert.deepEqual(parsed.input.coords, spatialInput().input.coords);
});

test('a selected y coordinate cannot silently supply a missing effect size', () => {
  const data = 'region,x,y,vi\nr1,0,1,0.1\nr1,1,2,0.1';
  assert.match(spatialInput(data, 'x,y').issues.join('\n'), /header has no "yi" column/);
});

test('unselected duplicate effect aliases still fail closed', () => {
  const data = spatial.text.replace('region,lon,lat,yi,vi', 'region,x,y,yi,vi');
  assert.match(spatialInput(data, 'x').issues.join('\n'), /two columns are both read as "yi"/);
});

test('nonspatial panels retain effect aliases even when the hidden coordinate field names y', () => {
  const parsed = spatialInput('region,x,y,vi\nr1,a,0.2,0.1\nr2,a,0.3,0.1', 'x,y', 'ID');
  assert.deepEqual(parsed.issues, []);
  assert.deepEqual(parsed.input.yi, [0.2, 0.3]);
});
