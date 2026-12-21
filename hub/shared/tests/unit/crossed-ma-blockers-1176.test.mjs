// Regression tests replay the actual page exporters, using local R only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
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
