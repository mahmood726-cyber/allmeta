import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmHetCI = require('../../../../shared/heterogeneity-ci.js');
require('../../../../forest-plot/pooling-options.js');
const D = require('../../../../forest-plot/drapery.js');
// Synthetic numerical edge cases, not study findings.
const studies = (est = 0) => ['A', 'B'].map((label) => ({ label, est, se: 1 }));
const opts = { method: 'DL', ci: 'HK', pi: 'none', dist: 'reported', studies: false };

test('zero-SE HK preserves the undefined p-value at its estimate in curves and the table', () => {
  for (const dist of ['normal', 'reported']) {
    for (const est of [0, 0.5]) {
      const d = D.build(studies(est), { ...opts, dist });
      assert.equal(d.result.random.se, 0);
      assert.ok(Number.isNaN(D.pval(d.curves.random, est)));
      assert.equal(D.pval(d.curves.random, est + 1), 0);
      for (const type of D.TYPES) {
        const L = D.layout(d, { ...opts, type, nullValue: est });
        assert.ok(Number.isNaN(L.table.find((r) => r.key === 'random').p_null));
        assert.ok(Number.isNaN(D.value(d.curves.random, est, type)));
        assert.doesNotMatch(D.svg(d, L), /NaN|Infinity|undefined/);
      }
    }
  }
});

test('zero-SE HK CSV preserves NaN at the null and sampled estimate', () => {
  const d = D.build(studies(), opts);
  const L = D.layout(d, { ...opts, type: 'pvalue', n: 3 });
  const rows = D.csv(d, L).trim().split('\r\n').map((line) => line.slice(1, -1).split('","'));
  const random = rows.filter((r) => r[1] === 'Random effects model');
  assert.equal(random.find((r) => r[0] === 'curve')[13], 'NaN');
  const peak = random.find((r) => r[0] === 'points' && Number(r[3]) === 0);
  assert.deepEqual(peak.slice(4, 7), ['NaN', 'NaN', 'NaN']);
});

test('zero HK scale does not invalidate the wider HK-ci curve or regularized HK variants', () => {
  for (const ci of ['classic', 'HK-se', 'HK-ci']) {
    const d = D.build(studies(), { ...opts, ci });
    assert.equal(D.pval(d.curves.random, 0), 1, ci);
    assert.equal(D.layout(d, opts).table[1].p_null, 1, ci);
    assert.doesNotMatch(D.rCode(studies(), { ...opts, ci }), /random = FALSE/);
  }
});

test('exported R draws degenerate HK analyses without crashing or changing the fitted result', (t) => {
  const scripts = [];
  for (const est of [0, 0.5]) {
    for (const type of D.TYPES) {
      for (const showStudies of [false, true]) {
        scripts.push(D.rCode(studies(est), { ...opts, type, studies: showStudies }));
        scripts.push(`stopifnot(m$seTE.random == 0, m$TE.random == ${est}, ${est === 0 ? 'is.nan(m$pval.random)' : 'm$pval.random == 0'})`);
      }
    }
  }
  const r = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', '-'], {
    input: 'pdf(NULL)\n' + scripts.join('\n') + '\ndev.off()\n', encoding: 'utf8', timeout: 60000,
  });
  if (r.error?.code === 'ENOENT') return t.skip('Rscript unavailable; set RSCRIPT to run the export regression');
  assert.ifError(r.error);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(D.rCode(studies(), opts), /drapery\(m,[^\n]*random = FALSE/);
});
