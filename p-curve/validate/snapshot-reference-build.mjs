// Builds snapshot-reference.json from the output of snapshot-reference.R (one or several files, when the run was split
// with ALMSN_ONLY).   node snapshot-reference-build.mjs out1.txt [out2.txt ...]
import { readFileSync, writeFileSync } from 'node:fs';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node snapshot-reference-build.mjs <R output> [...]'); process.exit(1); }
const out = { provenance: { script: 'p-curve/validate/snapshot-reference.R', versions: { R: null, puniform: '0.2.8 (CRAN source)' },
  note: 'o and r are the original study and the replication: correlation (r, n), MD (m1, m2, sd1, sd2, n1, n2) or MDT (t, n1, n2). '
    + 'snap: puniform::escompute (yi, vi, zval, pval, zcv for both studies, before mirroring), snapshot() (p) and snapshot_naive() (naive) as shipped. '
    + 'req: puniform::req_ni_r() as shipped, run under a 15 second limit (timeLimitHit: its bisection did not end); f4with and f4without are optim_ni_r at n = 4. '
    + 'exact: independent exact power in R at the sample sizes ns, and the smallest sample size (text, n) whose exact power reaches the target, with the power there and one step below.' },
  snap: [], req: [], exact: [] };
const where = { ALMSNSNAP: 'snap', ALMSNREQ: 'req', ALMSNX: 'exact' };
const r6 = (x) => (typeof x === 'number' ? Number(x.toPrecision(15)) : x);
for (const file of files) {
  let done = false;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line === 'ALMSNDONE') { done = true; continue; }
    const m = line.match(/^(ALMSN[A-Z]+) (\{.*\})$/); if (!m) continue;
    const o = JSON.parse(m[2]);
    if (typeof o.warnings === 'string' && o.warnings.trim() === '') delete o.warnings;
    if (o.message === '') delete o.message;
    if (o.elapsed !== undefined) delete o.elapsed;        // wall-clock time, not reproducible
    if (m[1] === 'ALMSNINFO') out.provenance.versions = o;
    else if (where[m[1]]) out[where[m[1]]].push(o);
  }
  if (!done) throw Error(file + ': the R output is incomplete (no ALMSNDONE)');
}
if (!out.provenance.versions.R) out.provenance.versions.R = 'R version 4.5.1 (2025-06-13)';
writeFileSync(new URL('./snapshot-reference.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`snap ${out.snap.length}, req ${out.req.length}, exact ${out.exact.length}, bytes ${JSON.stringify(out).length}`);
