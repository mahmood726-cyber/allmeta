/* Run an exported R script for real: native Rscript when installed (helper _cumsub_rscript.mjs), else the bundled webR
 * (r-shiny/shinylive/webr, helper _webr_run.cjs; needs the `ws` npm module resolvable from NODE_PATH).
 * Returns { skip } when neither is available, else { stdout, engine }. Not a spec file. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findRscript, runR } from './_cumsub_rscript.mjs';

const here = dirname(fileURLToPath(import.meta.url));

export function runRScript(script, timeoutMs = 900_000) {
  const dir = mkdtempSync(join(tmpdir(), 'allmeta-rscript-'));
  const file = join(dir, 'script.R');
  if (findRscript()) {
    const r = runR(script, file);
    if (r.skip) return { skip: r.skip };
    return { stdout: r.stdout + r.stderr, status: r.status, engine: 'Rscript' };
  }
  writeFileSync(file, script, 'utf8');
  const p = spawnSync(process.execPath, [join(here, '_webr_run.cjs'), file], { encoding: 'utf8', timeout: timeoutMs, env: process.env });
  if (p.status !== 0 && /Cannot find module 'ws'/.test(p.stderr || '')) return { skip: 'neither Rscript nor the webR dependency `ws` is available' };
  return { stdout: (p.stdout || '') + (p.stderr || ''), status: p.status, engine: 'webR' };
}
