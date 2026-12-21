// Execute the page's actual R exporter against metafor, including supplied matrix scales and names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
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
