// Joins the per-data-set parts written by fracpol-reference.R into fracpol-reference.json.
//   node fracpol-merge.mjs <parts folder> <output json>
// To keep the file small, symmetric matrices are stored as their lower triangle (column by column:
// [m11, m21, m22]), numbers keep 12 significant digits, and the Hamling and shift = 1 / scale = 1
// blocks keep coefficients and log-likelihoods only. remlScale comes from the FP_EXTRA=1 run.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const [dir, out] = process.argv.slice(2);
const r12 = (x) => (typeof x === 'number' ? +x.toPrecision(12) : x);
const vech = (flat) => { if (!flat) return flat; const q = Math.round(Math.sqrt(flat.length)), v = []; for (let b = 0; b < q; b++) for (let a = b; a < q; a++) v.push(r12(flat[a * q + b])); return v; };
const thin = (f, small) => {
  const o = f.ok ? { p: f.p, proc: f.proc, method: f.method, ok: true, coef: f.coef.map(r12) } : { p: f.p, proc: f.proc, method: f.method, ok: false, error: f.error };
  if (f.ok && !small) { o.vcov = vech(f.vcov); if (f.Psi) o.Psi = vech(f.Psi); }
  if (f.logLik != null) o.logLik = r12(f.logLik);
  if (f.exact) { o.exact = { coef: f.exact.coef.map(r12), logLik: r12(f.exact.logLik), grad: +f.exact.grad.toPrecision(3) }; if (!small) { o.exact.vcov = vech(f.exact.vcov); o.exact.Psi = vech(f.exact.Psi); } }
  if (f.exactError) o.exactError = f.exactError;
  if (f.pred && !small) o.pred = { pred: f.pred.pred.map(r12), se: f.pred.se.map(r12) };
  return o;
};
const parts = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort().map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf-8')));
const head = { generator: 'fracpol-reference.R + fracpol-merge.mjs', R: parts[0].R, dosresmeta: parts[0].dosresmeta, mixmeta: parts[0].mixmeta,
  matrices: 'lower triangle, column by column', powers: [-2, -1, -0.5, 0, 0.5, 1, 2, 3],
  remlScale: JSON.parse(readFileSync(`${dir}/_reml_scale.json`, 'utf-8')), scaling: JSON.parse(readFileSync(`${dir}/_scaling.json`, 'utf-8')) };
const lines = parts.map((p) => { const d = p.data; return JSON.stringify({ dataset: d.dataset, shift: d.shift, scale: d.scale, grid: d.grid, rows: d.rows,
  fits: d.fits.map((f) => thin(f, false)), hamling: d.hamling.map((f) => thin(f, true)), shift1scale1: d.shift1scale1.map((f) => thin(f, true)), predictDefault: d.predictDefault }); });
writeFileSync(out, JSON.stringify(head).replace(/}$/, ',"datasets":[\n') + lines.join(',\n') + '\n]}\n');
console.log(parts.length, 'data sets ->', out);
