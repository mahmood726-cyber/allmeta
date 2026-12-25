import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);

// ---- blockers ----
{
// Regression tests replay the actual page exporters, using local R only.

const G = require('../../../../shared/crossed-ma.js');
const S = require('../../../../crossed-ma/struct.js');
const K = require('../../../../crossed-ma/page-kit.js');
const read = name => readFileSync(new URL('../../../../crossed-ma/' + name, import.meta.url), 'utf8');
const html = read('index.html'), panel = read('struct-panel.js');
const exporters = html.slice(html.indexOf('    function csv()'), html.indexOf('    var run = window.alm.analysisLifecycle'));
const spatialExporter = panel.slice(panel.indexOf('  function rName('), panel.indexOf('  function csv()'));
const ref = JSON.parse(read('validate/crossed-ma-known-reference.json'));
const example = JSON.parse(panel.match(/\/\*SPATIAL-EXAMPLES\*\/([\s\S]+?)\/\*END-SPATIAL-EXAMPLES\*\//)[1]).spatial;
const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-6, `${label}: ${a} vs ${b}`);

function runR(t, code, expression) {
  const r = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', '-'], {
    input: code + '\ncat("REPLAY", paste(sprintf("%.17g", ' + expression + '), collapse=","), "\\n")\n',
    encoding: 'utf8', timeout: 60000,
  });
  if (r.error?.code === 'ENOENT') { t.skip('Rscript unavailable; set RSCRIPT to replay exports'); return; }
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const match = r.stdout.match(/REPLAY ([^\r\n]+)/);
  assert.ok(match, r.stdout);
  return match[1].trim().split(',').map(Number);
}

for (const coordNames of [['obs', 'lat'], ['outer', 'lat'], ['obs', 'obs.2'], ['outer', 'outer.2']]) {
  test(`spatial R export preserves coordinates named ${coordNames.join(', ')} with correlated sampling errors`, t => {
    const rows = example.text.split('\n').slice(1).map(line => line.split(','));
    const input = { yi: rows.map(r => +r[3]), vi: rows.map(r => +r[4]), outer: rows.map(r => r[0]),
      coords: rows.map(r => [+r[1], +r[2]]), inner: rows.map(r => r[1] + '|' + r[2]), coordNames, outerName: 'region',
      struct: 'SPEXP', distance: 'euclidean', rhoW: 0.2, fixed: 'intercept' };
    const fit = S.fit(input);
    const code = vm.runInNewContext(spatialExporter + '\nrScriptSpatial(input, fit)', { K, input, fit });
    const actual = runR(t, code, 'c(res$tau2, res$rho, coef(res), res$se, as.numeric(logLik(res)))');
    if (!actual) return;
    [fit.tau2[0], fit.rho[0], fit.beta[0], fit.se[0], fit.logLik].forEach((v, i) => near(actual[i], v, `component ${i}`));
  });
}

function knownInput(unequal) {
  const c = ref.cases.find(c => c.id === 'sim-species-R-REML'), d = ref.sets[c.set];
  const R = Object.fromEntries(Object.entries(c.withR).map(([name, key]) => {
    const m = ref.matrices[key], scale = i => unequal ? 1 + i / 10 : Math.sqrt(2);
    return [name, { labels: m.labels, matrix: m.matrix.map((row, i) => row.map((v, j) => v * scale(i) * scale(j))) }];
  }));
  // Only grouping columns are exported by the page (yi and vi are separate).
  return { yi: d.yi, vi: d.vi, columns: { species: d.species, species2: d.species2 }, terms: c.terms, R, profile: false };
}

function effectiveVariances(input, fit) {
  return fit.terms.map(term => {
    const m = input.R[term.name];
    const diagonal = m ? input.columns[term.name].map(label => {
      const j = m.labels.indexOf(label); return m.matrix[j][j];
    }) : input.yi.map(() => 1);
    return term.sigma2 * diagonal.reduce((a, b) => a + b, 0) / diagonal.length;
  });
}

for (const unequal of [false, true]) {
  test(`known-matrix R variance shares use ${unequal ? 'unequal' : 'doubled'} diagonals`, t => {
    const input = knownInput(unequal), fit = G.fit(input), eff = effectiveVariances(input, fit);
    assert.ok(eff[0] > 0, 'the known-matrix variance must be nonzero to exercise diagonal weighting');
    const code = vm.runInNewContext(exporters + '\nrScript()', { K, last: { input, fit } });
    // Capture the export's final share expression, without substituting our own formula.
    const lines = code.trimEnd().split('\n');
    lines[lines.length - 1] = 'exported_shares <- ' + lines.at(-1);
    const actual = runR(t, lines.join('\n'), 'exported_shares');
    if (!actual) return;
    const total = eff.reduce((a, b) => a + b, 0);
    eff.forEach((v, i) => {
      near(fit.terms[i].I2, 100 * v / (total + fit.typicalVariance), `page share ${i}`);
      // Compare proportions: percentage units magnify metafor's optimizer rounding by 100.
      near(actual[i] / 100, fit.terms[i].I2 / 100, `exported share ${i}`);
    });
  });

  test(`known-matrix CSV total uses ${unequal ? 'unequal' : 'doubled'} diagonals`, () => {
    const input = knownInput(unequal), fit = G.fit(input);
    const csv = vm.runInNewContext(exporters + '\ncsv()', { K, last: { input, fit } });
    const total = csv.split(/\r?\n/).find(line => line.startsWith('variance component,all groupings,')).split(',');
    near(+total[2], effectiveVariances(input, fit).reduce((a, b) => a + b, 0), 'CSV effective variance');
    near(+total[9], fit.I2total, 'CSV total share');
  });
}

test('numeric grouping labels keep encounter order in likelihood and gradient diagnostics', () => {
  const input = { yi: [0.1, 0.6, -0.2, 0.3, 0.8, -0.3], vi: Array(6).fill(0.1),
    columns: { group: ['10', '2', '1', '10', '2', '1'] }, terms: ['group'], profile: false,
    R: { group: { labels: ['1', '2', '10'], matrix: [[1, 0.1, 0.2], [0.1, 2, 0.4], [0.2, 0.4, 3]] } } };
  const fit = G.fit(input), at = G.logLikAt(input, fit.sigma2);
  near(at.logLik, fit.logLik, 'likelihood at fitted variance');
  near(at.gradient[0], fit.gradient[0], 'gradient at fitted variance');
  // Relabelling groups must also leave the diagnostic unchanged away from the optimum.
  const renamed = { ...input, columns: { group: input.columns.group.map(s => 'g' + s) },
    R: { group: { ...input.R.group, labels: input.R.group.labels.map(s => 'g' + s) } } };
  for (const variance of [0, 0.03, 0.3]) {
    const a = G.logLikAt(input, [variance]), b = G.logLikAt(renamed, [variance]);
    near(a.logLik, b.logLik, `likelihood at ${variance}`);
    near(a.gradient[0], b.gradient[0], `gradient at ${variance}`);
  }
});

test('zero spatial variance marks the range as unidentified and suppresses its interval', () => {
  const input = { yi: Array(6).fill(0.3), vi: Array(6).fill(0.1), outer: ['a', 'a', 'a', 'b', 'b', 'b'],
    coords: [[0], [1], [2], [0], [1], [2]], inner: ['0', '1', '2', '0', '1', '2'], struct: 'SPEXP', fixed: 'intercept' };
  const fit = S.fit(input), range = fit.params.findIndex(p => p.kind === 'range');
  assert.equal(fit.tau2[0], 0);
  near(S.logLikAt(input, [0], [0.1]).logLik, S.logLikAt(input, [0], [10]).logLik, 'flat range likelihood');
  assert.match(fit.params[range].note, /not identified/);
  const ci = fit.profileInterval(range);
  assert.ok(Number.isNaN(ci.lower) && Number.isNaN(ci.upper));
});

}

// ---- coordinate-headers ----
{
// Replay the real exporter with accepted headers that are R keywords or data.frame arguments.

const S = require('../../../../crossed-ma/struct.js');
const K = require('../../../../crossed-ma/page-kit.js');
const panel = readFileSync(new URL('../../../../crossed-ma/struct-panel.js', import.meta.url), 'utf8');
const exporter = panel.slice(panel.indexOf('  function rName('), panel.indexOf('  function csv()'));
const example = JSON.parse(panel.match(/\/\*SPATIAL-EXAMPLES\*\/([\s\S]+?)\/\*END-SPATIAL-EXAMPLES\*\//)[1]).spatial;
const rows = example.text.split('\n').slice(1).map(line => line.split(','));

for (const rhoW of [0, 0.2]) {
  const base = { yi: rows.map(r => +r[3]), vi: rows.map(r => +r[4]), outer: rows.map(r => r[0]),
    coords: rows.map(r => [+r[1], +r[2]]), inner: rows.map(r => r[1] + '|' + r[2]), outerName: 'region',
    struct: 'SPEXP', distance: 'euclidean', rhoW, fixed: 'intercept' };
  const fit = S.fit(base);
  for (const name of ['if', 'check.names', 'NA', 'stringsAsFactors']) {
    test(`spatial export executes with coordinate ${name}, rhoW=${rhoW}`, t => {
      const input = { ...base, coordNames: [name, 'lat'] };
      const code = vm.runInNewContext(exporter + '\nrScriptSpatial(input, fit)', { K, input, fit });
      const r = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', '-'], {
        input: code + '\ncat("REPLAY", paste(sprintf("%.17g", c(res$tau2, res$rho, coef(res), res$se, as.numeric(logLik(res)))), collapse=","), "\\n")\n',
        encoding: 'utf8', timeout: 60000,
      });
      if (r.error?.code === 'ENOENT') { t.skip('Rscript unavailable; set RSCRIPT to replay exports'); return; }
      assert.equal(r.status, 0, r.stderr + r.stdout);
      const match = r.stdout.match(/REPLAY ([^\r\n]+)/);
      assert.ok(match, r.stdout);
      const actual = match[1].trim().split(',').map(Number);
      [fit.tau2[0], fit.rho[0], fit.beta[0], fit.se[0], fit.logLik].forEach((value, i) => {
        assert.ok(Math.abs(actual[i] - value) < 1e-6, `component ${i}: R ${actual[i]}, page ${value}`);
      });
    });
  }
}

}

// ---- export-review ----
{
// Execute the page's actual R exporter against metafor, including supplied matrix scales and names.

const G = require('../../../../shared/crossed-ma.js');
const K = require('../../../../crossed-ma/page-kit.js');
const html = readFileSync(new URL('../../../../crossed-ma/index.html', import.meta.url), 'utf8');
const exporter = html.slice(html.indexOf('    function rVar('), html.indexOf('    var run = window.alm.analysisLifecycle'));
const ref = JSON.parse(readFileSync(new URL('../../../../crossed-ma/validate/crossed-ma-known-reference.json', import.meta.url), 'utf8'));

function script(input) {
  const fit = G.fit({ ...input, profile: false });
  return { fit, code: vm.runInNewContext(exporter + '\nrScript()', { K, last: { input, fit } }) };
}
function replay(t, input) {
  const { fit, code } = script(input);
  const r = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', '-'], {
    input: code + '\ncat("REPLAY", paste(sprintf("%.17g", c(res$sigma2, coef(res), res$se, as.numeric(logLik(res)))), collapse=","), "\\n")\n',
    encoding: 'utf8', timeout: 60000,
  });
  if (r.error?.code === 'ENOENT') { t.skip('Rscript unavailable; set RSCRIPT to run exported R'); return; }
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const match = r.stdout.match(/REPLAY ([^\r\n]+)/);
  assert.ok(match, r.stdout);
  const actual = match[1].trim().split(',').map(Number);
  const expected = [...fit.sigma2, ...fit.beta, ...fit.se, fit.logLik];
  expected.forEach((v, i) => assert.ok(Math.abs(actual[i] - v) < 1e-6,
    `component ${i}: exported R ${actual[i]}, page ${v}`));
}
function knownInput(scale) {
  const c = ref.cases.find(c => c.id === 'sim-species-R-REML'), d = ref.sets[c.set];
  const R = Object.fromEntries(Object.entries(c.withR).map(([name, key]) => {
    const M = ref.matrices[key];
    return [name, { labels: M.labels, matrix: M.matrix.map((row, i) => row.map((v, j) => v * scale(i) * scale(j))) }];
  }));
  return { yi: d.yi, vi: d.vi, columns: d, terms: c.terms, R, method: c.method, test: c.test, level: c.level };
}
function collisionInput() {
  const labels = ['a', 'b', 'c', 'd'];
  // Deterministic synthetic regression fixture: two crossed groupings, distinct matrices.
  const rows = Array.from({ length: 32 }, (_, i) => [labels[i % 4], labels[Math.floor(i / 4) % 4],
    Math.sin(i * 2.1) + 0.5 * (i % 4), 0.05 + (i % 3) * 0.01]);
  const mat = rho => ({ labels, matrix: labels.map((_, i) => labels.map((__, j) => rho ** Math.abs(i - j))) });
  return { yi: rows.map(r => r[2]), vi: rows.map(r => r[3]),
    columns: { 'site-a': rows.map(r => r[0]), 'site.a': rows.map(r => r[1]) },
    terms: ['site-a', 'site.a'], R: { 'site-a': mat(0.3), 'site.a': mat(0.7) } };
}

test('exported R preserves a known matrix multiplied by two, including sigma2', t => replay(t, knownInput(() => Math.sqrt(2))));
test('exported R preserves unequal matrix diagonals, including SE and likelihood', t => replay(t, knownInput(i => 1 + i / 10)));
test('exported R keeps distinct matrices for site-a and site.a', t => replay(t, collisionInput()));
test('matrix object allocation also avoids collisions with suffix-like grouping names', () => {
  const input = collisionInput();
  input.columns['site.a.2'] = input.yi.map((_, i) => ['a', 'b', 'c', 'd'][Math.floor(i / 8)]);
  input.terms.push('site.a.2');
  input.R['site.a.2'] = { ...input.R['site.a'], matrix: input.R['site.a'].matrix.map(row => row.map(v => v * v)) };
  const { code } = script(input);
  const objects = [...code.matchAll(/^([A-Za-z][A-Za-z0-9._]*) <- matrix\(/gm)].map(m => m[1]);
  assert.equal(objects.length, 3);
  assert.equal(new Set(objects).size, 3, code);
});

}

// ---- identifiability ----
{

const G = require('../../../../shared/crossed-ma.js');
const S = require('../../../../crossed-ma/struct.js');
// Synthetic review reproductions, not study data.
const yi = [1, 1.1, -1, -1.1, 2, 2.1], vi = Array(6).fill(0.1);
const groups = ['a', 'a', 'b', 'b', 'c', 'c'];
const labels = ['a', 'b', 'c'];
const compound = [[1, 0.5, 0.5], [0.5, 1, 0.5], [0.5, 0.5, 1]];
function known(matrix = compound, extra = {}) {
  return { yi, vi, columns: { g: groups, h: groups }, terms: ['g', 'h'],
    R: { g: { labels, matrix } }, method: 'REML', profile: false, ...extra };
}

for (const scale of [1, 2, 1e-8, 1e8]) {
  test(`REML refuses confounded known and ordinary variances at matrix scale ${scale}`, () => {
    assert.throws(() => G.fit(known(compound.map(row => row.map(x => scale * x)))),
      /not identifiable.*REML.*fixed effects/i);
  });
}

test('the REML guard accounts for moderators, row order, unequal sampling variances and term order', () => {
  // K = I + z z': removing the moderator z makes this term identical to the ordinary grouping.
  const z = [-1, 0, 2], matrix = z.map((a, i) => z.map((b, j) => (i === j ? 1 : 0) + a * b));
  const order = [5, 0, 3, 1, 4, 2], permute = values => order.map(i => values[i]);
  const input = known(matrix, { yi: permute(yi), vi: [0.2, 0.1, 0.3, 0.15, 0.25, 0.12],
    columns: { g: permute(groups), h: permute(groups) }, terms: ['h', 'g'],
    mods: { z: permute(z.flatMap(value => [value, value])) } });
  assert.throws(() => G.fit(input), /not identifiable.*REML.*fixed effects/i);
});

test('distinct known covariance components remain usable, including a single compound-symmetric term', () => {
  const matrix = [[1, 0.2, 0.1], [0.2, 1, 0.4], [0.1, 0.4, 1]];
  assert.ok(Number.isFinite(G.fit(known(matrix)).se[0]));
  assert.equal(G.fit(known(compound, { terms: ['g'] })).converged, true);
  // ML uses the full covariance, where I and the all-ones matrix are distinct.
  assert.ok(Number.isFinite(G.fit(known(compound, { method: 'ML' })).se[0]));
});

function spatial(struct, method = 'REML') {
  return { yi, vi, outer: groups, inner: ['0', '0', '1', '1', '2', '2'],
    coords: [[0], [0], [1], [1], [2], [2]], struct, method, fixed: 'intercept' };
}

for (const struct of ['SPEXP', 'SPGAU', 'SPLIN', 'SPRAT', 'SPSPH']) {
  for (const method of ['REML', 'ML']) {
    test(`${struct} ${method} refuses a range with only between-study positive distances`, () => {
      assert.throws(() => S.fit(spatial(struct, method)), /range.*not identifiable.*positive within-study distance/i);
    });
  }
  test(`${struct} refuses a distance matrix with zero distances between distinct within-study labels`, () => {
    const inner = yi.map((_, i) => String(i));
    const dist = { labels: inner, matrix: inner.map((_, i) => inner.map((__, j) =>
      groups[i] === groups[j] ? 0 : Math.abs(i - j))) };
    assert.throws(() => S.fit({ ...spatial(struct), coords: undefined, inner, dist }),
      /range.*not identifiable.*positive within-study distance/i);
  });
}

test('repeated coordinates remain valid when a positive within-study distance exists', () => {
  const input = { ...spatial('SPEXP'), outer: ['a', 'a', 'a', 'b', 'b', 'b'],
    coords: [[0], [0], [1], [0], [0], [1]] };
  assert.ok(Number.isFinite(S.fit(input).logLik));
});

}

// ---- input-validation ----
{
// Offline regressions for the three adversarial input-validation blockers.

const G = require('../../../../shared/crossed-ma.js');
const K = require('../../../../crossed-ma/page-kit.js');
const read = name => readFileSync(new URL('../../../../crossed-ma/' + name, import.meta.url), 'utf8');
const panel = read('struct-panel.js');
const reader = panel.slice(panel.indexOf('  var SPEC ='), panel.indexOf('  // Estimates with intervals'));
const runner = panel.slice(panel.indexOf('  function run()'), panel.indexOf('  $("almst-run").addEventListener'));
const d = JSON.parse(read('validate/spatial-reference.json')).sets.line6;

function pageInput(coords) {
  const values = {
    data: ['region,lon,yi,vi', ...d.yi.map((y, i) => [d.region[i], d.x[i], y, d.vi[i]].join(','))].join('\n'),
    coords, outer: 'region', struct: 'SPEXP', method: 'REML', test: 'z',
    level: '0.95', rhow: '0', distance: 'euclidean',
  };
  const elements = Object.fromEntries(Object.entries(values).map(([id, value]) => ['almst-' + id, { value }]));
  let fits = 0;
  const context = vm.createContext({ K, window: {}, isSP: s => s.startsWith('SP'),
    $: id => elements[id] ||= {}, G: { fit() { fits++; return {}; } }, render() {} });
  vm.runInContext(reader + runner, context);
  return { elements, context, fits: () => fits };
}

for (const coords of ['lon, lon', 'lon, LON', ' lon , Lon ']) {
  test(`page rejects duplicate resolved coordinates (${coords}) before fitting or exporting`, () => {
    const page = pageInput(coords);
    assert.equal(vm.runInContext('run()', page.context), false);
    assert.equal(page.fits(), 0, 'invalid coordinates must never reach the engine');
    assert.match(page.elements['almst-issues'].innerHTML, /[Ll]ocation columns:.*lon.*(?:twice|duplicate)/);
    assert.equal(page.elements['almst-r'].disabled, true);
    assert.equal(page.elements['almst-csv'].disabled, true);
    assert.equal(page.context.window.__almStruct, null);
  });
}

test('a single coordinate resolved by case remains valid', () => {
  const page = pageInput('LON');
  const result = vm.runInContext('readInputs()', page.context);
  assert.equal(result.issues.length, 0);
  assert.deepEqual(Array.from(result.input.coordNames), ['lon']);
  assert.deepEqual(Array.from(result.input.coords, row => Array.from(row)), d.x.map(x => [x]));
});

// Synthetic data from the review, not research findings.
const input = { yi: [-1, -0.8, 0.1, 0.2, 1, 1.3], vi: Array(6).fill(0.05),
  columns: { group: ['a', 'a', 'b', 'b', 'c', 'c'] }, terms: ['group'], profile: false };
const known = { labels: ['a', 'b', 'c'], matrix: [[1, 0.4, 0.1], [0.4, 1, 0.2], [0.1, 0.2, 1]] };
const entryPoints = { fit: value => G.fit(value), logLikAt: value => G.logLikAt(value, [1]) };

for (const [name, run] of Object.entries(entryPoints)) {
  for (const R of [{ typo: known }, { group: known, typo: known }]) {
    test(`${name} rejects unmatched matrix names (${Object.keys(R).join(', ')})`, () => {
      assert.throws(() => run({ ...input, R }), /Known correlation matrix.*typo.*random-effects term/i);
    });
  }
  for (const scale of [1e-10, 1, 1e10]) {
    test(`${name} rejects asymmetry at matrix scale ${scale}`, () => {
      const matrix = [[1, 0.8, 0.1], [0.4, 1, 0.2], [0.1, 0.2, 1]].map(row => row.map(v => v * scale));
      assert.throws(() => run({ ...input, R: { group: { labels: known.labels, matrix } } }), /not symmetric/);
    });
  }
}

test('symmetric matrices remain valid at small, ordinary and large scales', () => {
  const expected = G.logLikAt({ ...input, R: { group: known } }, [1]);
  for (const scale of [1e-10, 1, 1e10]) {
    const matrix = known.matrix.map(row => row.map(v => v * scale));
    const actual = G.logLikAt({ ...input, R: { group: { labels: known.labels, matrix } } }, [1 / scale]);
    assert.ok(Math.abs(actual.logLik - expected.logLik) < 1e-6);
  }
});

test('valid known-matrix names can match a parent term expanded from nesting', () => {
  const columns = { ...input.columns, observation: input.yi.map((_, i) => String(i)) };
  assert.doesNotThrow(() => G.logLikAt({ ...input, columns, terms: ['group/observation'], R: { group: known } }, [1, 0.1]));
});

}

// ---- interval-review ----
{
// Replay the saved spatial fixture and the page's actual R exporter, offline.

const S = require('../../../../crossed-ma/struct.js');
const G = require('../../../../shared/crossed-ma.js');
const K = require('../../../../crossed-ma/page-kit.js');
const read = name => readFileSync(new URL('../../../../crossed-ma/' + name, import.meta.url), 'utf8');

test('one-region SPEXP profile does not report a numerical failure as a finite upper limit', () => {
  const d = JSON.parse(read('validate/spatial-reference.json')).sets.one;
  const input = { yi: d.yi, vi: d.vi, inner: d.site, outer: d.region, struct: 'SPEXP',
    coords: d.x.map((x, i) => [x, d.y[i]]) };
  const fit = S.fit(input);
  const ci = fit.profileInterval(0);
  assert.ok(Number.isNaN(ci.upper), `unresolved upper limit must be unavailable, got ${ci.upper}`);
  assert.equal(ci.unreliable, true);
  assert.ok(Number.isFinite(ci.lower), 'the resolved lower limit remains available');
  assert.ok(Math.abs(fit.logLik - fit.profileLogLik(0, ci.lower) - 3.841458820694124 / 2) < 1e-6);
  const panel = read('struct-panel.js'), output = {};
  const render = panel.slice(panel.indexOf('  function render('), panel.indexOf('  function rName('));
  vm.runInNewContext(render + '\nrender({input, notes: []}, fit, [ci, {lower: NaN, upper: NaN}]);',
    { K, input, fit, ci, $: () => output, rScript: () => '' });
  assert.match(output.innerHTML, /to not available/);
  assert.match(output.innerHTML, /numerically unreliable/);
  assert.doesNotMatch(output.innerHTML, /no upper limit|NaN/);
});

const html = read('index.html');
const exporter = html.slice(html.indexOf('    function rVar('), html.indexOf('    var run = window.alm.analysisLifecycle'));
const ref = JSON.parse(read('validate/crossed-ma-known-reference.json'));
for (const unequal of [false, true]) {
  test(`R-export prediction agrees with page for ${unequal ? 'unequal diagonals, repeated groups and 90% t' : 'doubled matrix and 95% z'}`, t => {
    const c = ref.cases.find(c => c.id === 'sim-species-R-REML'), d = ref.sets[c.set];
    const R = Object.fromEntries(Object.entries(c.withR).map(([name, key]) => {
      const m = ref.matrices[key], scale = i => unequal ? 1 + i / 10 : Math.sqrt(2);
      return [name, { labels: m.labels, matrix: m.matrix.map((row, i) => row.map((v, j) => v * scale(i) * scale(j))) }];
    }));
    // Unequal replication makes averaging over matrix levels different from averaging over rows.
    const rows = values => unequal ? values.slice(5) : values;
    const input = { yi: rows(d.yi), vi: rows(d.vi),
      columns: { species: rows(d.species), species2: rows(d.species2) }, terms: c.terms, R,
      test: unequal ? 't' : 'z', level: unequal ? 0.9 : 0.95, profile: false };
    const fit = G.fit(input);
    const code = vm.runInNewContext(exporter + '\nrScript()', { K, last: { input, fit } });
    // Evaluate each exported expression and capture the prediction actually returned/printed.
    // This works for both a bare predict(res) and an explicitly adjusted prediction object.
    const r = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', '-'], {
      input: `.prediction <- NULL
for (.expr in parse(text = ${JSON.stringify(code)})) {
  .value <- eval(.expr)
  if (is.list(.value) && all(c("pi.lb", "pi.ub") %in% names(.value))) .prediction <- .value
}
stopifnot(!is.null(.prediction))
cat("REPLAY", paste(sprintf("%.17g", c(.prediction$pi.lb, .prediction$pi.ub)), collapse=","), "\\n")
`, encoding: 'utf8', timeout: 60000,
    });
    if (r.error?.code === 'ENOENT') { t.skip('Rscript unavailable; set RSCRIPT to replay exports'); return; }
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const match = r.stdout.match(/REPLAY ([^\r\n]+)/);
    assert.ok(match, r.stdout);
    const actual = match[1].trim().split(',').map(Number);
    [fit.prediction.lower, fit.prediction.upper].forEach((expected, i) =>
      assert.ok(Math.abs(actual[i] - expected) < 1e-6, `bound ${i}: R ${actual[i]}, page ${expected}`));
  });
}

}

// ---- known-multistart ----
{
// Synthetic 15-row counterexample recovered from the PR #1176 adversarial review.
// Expected maximum independently checked with local metafor 5.2-1,
// Rscale="none", control=list(sigma2.init=c(1,1e-8)); not clinical data.
const G = require('../../../../shared/crossed-ma.js');
const input = {
  "yi": [
    0.4747,
    0.3431,
    -1.152,
    -1.6415,
    -0.3045,
    -1.506,
    -0.9916,
    1.8019,
    -0.3193,
    0.0527,
    1.927,
    0.3,
    -0.5869,
    -1.3131,
    -1.8953
  ],
  "vi": [
    0.1723898808611557,
    0.14447440159507097,
    0.13134902190882713,
    0.10872677689418196,
    0.31634377466049046,
    0.499550739293918,
    0.07235719530377537,
    0.23854700312018395,
    0.32840261060278864,
    0.23344759316183628,
    0.23304169193375857,
    0.10030002588406205,
    0.27861865480896086,
    0.09442987198941409,
    0.2607071659201756
  ],
  "columns": {
    "g": [
      "g0",
      "g1",
      "g2",
      "g3",
      "g4",
      "g0",
      "g1",
      "g2",
      "g3",
      "g4",
      "g0",
      "g1",
      "g2",
      "g3",
      "g4"
    ],
    "h": [
      "g0",
      "g1",
      "g2",
      "g3",
      "g4",
      "g0",
      "g1",
      "g2",
      "g3",
      "g4",
      "g0",
      "g1",
      "g2",
      "g3",
      "g4"
    ]
  },
  "terms": [
    "g",
    "h"
  ],
  "R": {
    "g": {
      "labels": [
        "g0",
        "g1",
        "g2",
        "g3",
        "g4"
      ],
      "matrix": [
        [
          1,
          0.5162225467364848,
          0.2883903776981701,
          0.37710047960959614,
          -0.04298160656678828
        ],
        [
          0.5162225467364848,
          1,
          0.4619554670449606,
          0.06395931731613648,
          0.4768637151806748
        ],
        [
          0.2883903776981701,
          0.4619554670449606,
          1,
          -0.5544243330509222,
          0.8415890402274938
        ],
        [
          0.37710047960959614,
          0.06395931731613648,
          -0.5544243330509222,
          1,
          -0.578407965294438
        ],
        [
          -0.04298160656678828,
          0.4768637151806748,
          0.8415890402274938,
          -0.578407965294438,
          1
        ]
      ]
    }
  },
  "profile": false,
  "method": "REML"
};
const expected = {
  "sigma2": [
    0.9338703130560622,
    0
  ],
  "beta": [
    -0.9311371554558714
  ],
  "se": [
    0.44695325444066203
  ],
  "pval": [
    0.037224000785580635
  ],
  "logLik": -40.50127236715428
};
const near = (a, b, name) => assert.ok(Math.abs(a - b) < 1e-6, name + ': ' + a + ' vs ' + b);

for (const scale of [1, 100]) {
  for (const reverse of [false, true]) {
    test('known-matrix fit selects the higher boundary maximum; scale=' + scale + ', reversed=' + reverse, () => {
      const data = { ...input, terms: reverse ? [...input.terms].reverse() : input.terms,
        R: { g: { ...input.R.g, matrix: input.R.g.matrix.map(row => row.map(v => v * scale)) } } };
      const fit = G.fit(data);
      assert.equal(fit.converged, true);
      near(fit.logLik, expected.logLik, 'log-likelihood');
      near(fit.beta[0], expected.beta[0], 'mean');
      near(fit.se[0], expected.se[0], 'SE');
      near(fit.pval[0], expected.pval[0], 'p-value');
      const g = reverse ? 1 : 0, h = 1 - g;
      near(fit.sigma2[g] * scale, expected.sigma2[0], 'known variance');
      assert.equal(fit.sigma2[h], 0);
      assert.ok(Math.abs(fit.gradient[g] * fit.sigma2[g]) < 1e-7);
      assert.ok(fit.gradient[h] <= 0);
      assert.ok(Math.abs(fit.profileDeviance(g, fit.sigma2[g])) < 1e-7);
    });
  }
}

}
