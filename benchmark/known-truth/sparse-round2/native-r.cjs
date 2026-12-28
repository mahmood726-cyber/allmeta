'use strict';
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
function executable() {
  if (process.env.RSCRIPT) return process.env.RSCRIPT;
  if (process.platform === 'win32' && process.env.ProgramFiles) {
    const p = path.join(process.env.ProgramFiles, 'R', 'R-4.6.0', 'bin', 'Rscript.exe');
    if (fs.existsSync(p)) return p;
  }
  return 'Rscript';
}
function runR(script, args = [], input) {
  const lib = path.join(__dirname, '.R-library');
  const r = spawnSync(executable(), ['--vanilla', path.join(__dirname, script), ...args], {
    input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, ROUND2_R_LIBRARY: lib, R_LIBS: [lib, process.env.R_LIBS].filter(Boolean).join(path.delimiter) }
  });
  if (r.error || r.status !== 0) throw new Error(`Native R failed: ${r.error || r.stderr || r.stdout}`);
  return r;
}
module.exports = { runR, executable };
