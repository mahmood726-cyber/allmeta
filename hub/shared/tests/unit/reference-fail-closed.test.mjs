// The pinned *-r-validation.json files hold a reference section produced by an external source (RTSA, the NMI
// authors' functions). The generators used to exit 0 and print that section as null when the source was not
// supplied, so `Rscript x.R > x.json` silently replaced the pinned reference. They must now fail closed unless
// the caller opts in with ALLOW_PARTIAL_REFERENCE=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const rscript = process.env.RSCRIPT || 'Rscript';
const have = spawnSync(rscript, ['--version'], { encoding: 'utf8' }).status === 0;

for (const script of ['tsa-r-validation.R', 'sequential-ma-r-validation.R', 'nmi-r-validation.R']) {
  test(`${script} refuses to emit a null reference without the source`, { skip: !have && 'Rscript not available', timeout: 900000 }, () => {
    const env = { ...process.env };
    for (const k of ['RTSA_SRC', 'NMI_FUNCTIONS_R', 'ALLOW_PARTIAL_REFERENCE']) delete env[k];
    const r = spawnSync(rscript, [script], { cwd: here, env, encoding: 'utf8', maxBuffer: 1 << 28 });
    assert.notEqual(r.status, 0, `${script} exited 0 and printed ${String(r.stdout).length} bytes with a null reference`);
    assert.match(r.stderr, /ALLOW_PARTIAL_REFERENCE/);
  });
}
