// Replay the saved spatial fixture and the page's actual R exporter, offline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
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
  assert.match(output.innerHTML, /numerical accuracy/);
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
