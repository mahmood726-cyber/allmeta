import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../../', import.meta.url));
const fixture = 'sequential-ma/tests/fixtures/seqma-information-fraction-oracle.json';
const comparator = join(root, 'sequential-ma/tests/fixtures/seqma-information-fraction-oracle_pc2.R');
const rscript = process.env.ALLMETA_RSCRIPT || 'Rscript';
const scratch = join(root, '.codex-scratch');
mkdirSync(scratch, { recursive: true });
const probe = spawnSync(rscript, ['--vanilla', '-e',
  'quit(status = if (all(vapply(c("jsonlite", "gsDesign", "ldbounds"), requireNamespace, logical(1), quietly=TRUE))) 0 else 2)'],
{ encoding: 'utf8', timeout: 30000 });
const skip = probe.error?.code === 'ENOENT' ? 'Rscript not installed'
  : probe.status === 2 ? 'requires jsonlite, gsDesign and ldbounds' : false;

for (const mismatch of [false, true]) {
  test(`R oracle comparator exits ${mismatch ? 'nonzero on a planted mismatch' : 'zero on matching boundaries'}`,
    { skip }, () => {
      assert.equal(probe.status, 0, probe.error?.message || probe.stderr);
      const cwd = mkdtempSync(join(scratch, 'oracle-exit-'));
      mkdirSync(join(cwd, 'sequential-ma/tests/fixtures'), { recursive: true });
      const oracle = JSON.parse(readFileSync(join(root, fixture), 'utf8'));
      if (mismatch) oracle.obf.bound[0] += 0.1;
      writeFileSync(join(cwd, fixture), JSON.stringify(oracle));
      const result = spawnSync(rscript, ['--vanilla', comparator], { cwd, encoding: 'utf8', timeout: 120000 });
      assert.ifError(result.error);
      assert.equal(result.signal, null, result.stderr);
      if (mismatch) {
        assert.match(result.stdout, /gsDesign::gsBound obf .*FAIL/);
        assert.match(result.stdout, /ldbounds::ldBounds obf, total spending, two-sided .*FAIL/);
        assert.match(result.stdout, /PC2 FAIL/);
        assert.notEqual(result.status, 0, result.stdout);
      } else {
        assert.match(result.stdout, /PC2 OK/);
        assert.equal(result.status, 0, result.stdout + result.stderr);
      }
    });
}
