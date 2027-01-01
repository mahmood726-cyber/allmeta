// Builds vcalc-reference.json from the output of vcalc-reference.R (part 0 = matrices, parts 1 to 3 = fits).
//   node vcalc-reference-build.mjs p0.txt [p1.txt p2.txt p3.txt]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node vcalc-reference-build.mjs <R output> [...]'); process.exit(1); }
const arr = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
const out = { provenance: { script: 'multilevel-ma/validate/vcalc-reference.R', versions: null,
  note: 'cases: data (columns as named), arguments (rho: a number, [within, between], or {names, matrix (column-major)}; phi; nearpd), and what metafor::vcalc returned: '
    + 'V as one block per cluster (column-major), warnings, eigmin = smallest eigenvalue of every block as a correlation matrix (LAPACK), nan = number of NaN in V. '
    + 'nearpd: Matrix::nearPD(x, corr = TRUE). impute: clubSandwich::impute_covariance_matrix. fits: rma.mv with that V as shipped, the exact maximum of the same likelihood, '
    + 'and clubSandwich CR2 at the exact variances. NA is null.' },
  cases: [], nearpd: [], impute: [], fits: [] };
let done = 0; const byId = new Map(), impById = new Map();
for (const f of files) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
  const m = /^(ALMVC[A-Z]+) ?(.*)$/.exec(line);
  if (!m) continue;
  if (m[1] === 'ALMVCDONE') { done++; continue; }
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMVCINFO') { if (o.part === 0) out.provenance.versions = { R: o.R, metafor: o.metafor, Matrix: o.Matrix, clubSandwich: o.clubSandwich }; }
  else if (m[1] === 'ALMVCCASE' || m[1] === 'ALMVCIMPUTE') {
    const c = { id: o.id, data: {} };
    for (const col of o.cols) c.data[col] = arr(o['d.' + col]);
    if (m[1] === 'ALMVCCASE') { c.fit = o.fit; if (o.rho !== undefined) c.rho = o.rho; if (o.phi !== undefined) c.phi = o.phi; c.nearpd = o.nearpd; c.warnings = arr(o.warnings).filter((w) => w !== ''); }
    else { c.args = o.args; c.subgroup = o.sub; }
    if (o.error) c.error = o.error; else { c.clusters = arr(o.clusters).map(String); c.V = []; if (m[1] === 'ALMVCCASE') { c.eigmin = arr(o.eigmin); c.nan = o.nan; c.offblock = o.offblock; } }
    (m[1] === 'ALMVCCASE' ? byId : impById).set(o.id, c); (m[1] === 'ALMVCCASE' ? out.cases : out.impute).push(c);
  } else if (m[1] === 'ALMVCBLOCK') byId.get(o.id).V[o.i - 1] = arr(o.v);
  else if (m[1] === 'ALMVCIBLOCK') impById.get(o.id).V[o.i - 1] = arr(o.v);
  else if (m[1] === 'ALMVCNEARPD') out.nearpd.push({ n: o.n, x: o.x, mat: o.mat, iterations: o.iterations, converged: o.converged, normF: o.normF, eig: o.eig });
  else if (m[1] === 'ALMVCFIT') out.fits.push(o);
}
if (done !== files.length || !out.provenance.versions) { console.error('incomplete R output'); process.exit(1); }
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'vcalc-reference.json'), JSON.stringify(out) + '\n');
console.log(`cases ${out.cases.length}, nearPD ${out.nearpd.length}, impute ${out.impute.length}, fits ${out.fits.length}`);
