// Optional local R corroboration. Ordinary regression expectations use stored R
// fixtures; this file alone invokes R, and it never installs/downloads anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { base, badArms } from '../fixtures/rr-boundary/second-check.mjs';
const executable = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(executable, ['--version'], { encoding: 'utf8', timeout: 10000 });
test('optional R: netmeta refuses negative arm variance; metafor conventions are distinct', {
  skip: probe.error?.code === 'ENOENT' ? 'Rscript is absent (set RSCRIPT to a local executable to run)' : false,
}, () => {
  assert.equal(probe.status, 0, String(probe.error || probe.stderr));
  const run = spawnSync(executable, ['--vanilla', fileURLToPath(new URL('../fixtures/rr-boundary/second-check.R', import.meta.url))], {
    input: JSON.stringify([...badArms, ...base]), encoding: 'utf8', timeout: 180000,
  });
  assert.equal(run.status, 0, String(run.error || run.stderr));
  const r = JSON.parse(run.stdout);
  assert.match(r.netmeta_error, /negative.*(arm|variance)|negative variances/is);
  assert.ok(r.arm_variance[2] < 0);
  assert.ok(r.covariance_eigenvalues.every(v => v > 0));
  assert.equal(r.metafor_keeps_all_event, true);
  assert.equal(r.metafor_drop00_removes_all_event, true);
  r.metafor_mv_beta.forEach((v, i) => assert.ok(Math.abs(v - r.pair_yi[i]) < 1e-12));
});
