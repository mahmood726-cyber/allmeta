// Builds cutoffs-reference.json from the output of cutoffs-reference.R and writes the panel's example data into
// ../cutoffs.js (between the EXAMPLES markers), so that the examples are the data R was run on.
//   node cutoffs-reference-build.mjs part1.txt part2.txt ...
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node cutoffs-reference-build.mjs part1.txt ...'); process.exit(1); }
const out = { provenance: { generator: 'dta-sroc/validate/cutoffs-reference.R', versions: null,
  note: 'shipped = diagmeta() as it comes (lmer defaults); polish = minimum of lme4\'s own REML criterion (nlminb, several starts) with the coefficients and their covariance there; '
    + 'converged = diagmeta() restarted at that minimum; exact = optimal cutoff, its delta-method variance and the AUC computed without diagmeta\'s formulas; stats = diagstats() and ciYouden(). '
    + 'shipped is thinned to the values the tests use; localMinima counts the distinct values the starts of the polish ended in.' },
  sets: {}, fits: [] };
let done = 0;
const thin = (s) => s && ({ regr: { alpha0: s.regr.alpha0, alpha1: s.regr.alpha1, beta0: s.regr.beta0, beta1: s.regr.beta1 }, optcut: s.optcut, 'lower.optcut': s['lower.optcut'], 'upper.optcut': s['upper.optcut'],
  'Sens.optcut': s['Sens.optcut'], 'Spec.optcut': s['Spec.optcut'], AUCSens: s.AUCSens, AIC: s.AIC, REMLcrit: s.REMLcrit, singular: s.singular, iter: s.iter });
for (const f of files) for (const line of readFileSync(f, 'utf8').split('\n')) {
  if (!line.startsWith('ALMCUT ')) continue;
  const o = JSON.parse(line.slice(7));
  if (o.info) { out.provenance.versions = out.provenance.versions || { R: o.R, lme4: o.lme4, meta: o.meta, diagmeta: o.diagmeta }; continue; }
  if (o.done) { done++; continue; }
  if (o.dataset) {
    const d = o.data; out.sets[o.dataset] = { label: o.label, logCutoff: o['log.cutoff'], scaleOf: o.scaleOf || undefined, factor: o.factor || undefined,
      rows: d.study.map((s, i) => [s, d.cutoff[i], d.TP[i], d.FP[i], d.FN[i], d.TN[i]]) };
    continue;
  }
  if (!o.model) continue;
  delete o.seconds; if (o.shipped) o.shipped = thin(o.shipped);
  if (o.converged) { delete o.converged.theta; delete o.converged.w1; delete o.converged['sum.w']; }
  if (o.polish) { const v = o.polish.starts.slice().sort((a, b) => a - b), distinct = []; for (const x of v) if (!distinct.length || Math.abs(x - distinct[distinct.length - 1]) > 1e-6 * (1 + Math.abs(x))) distinct.push(x);
    o.polish.localMinima = distinct.length; o.polish.fromLmerGap = o.polish['from.lmer'] - o.polish.value; delete o.polish.starts; delete o.polish['from.lmer']; }
  out.fits.push(o);
}
if (done !== files.length) { console.error(`only ${done} of ${files.length} parts are complete`); process.exit(1); }
const order = (o) => [o.set, o.weights, o.lambda, o.level, o.incr, o.distr, o.equalvar, o.model].join('|');
const seen = new Set(); out.fits = out.fits.filter((o) => { const k = order(o); if (seen.has(k)) return false; seen.add(k); return true; });
writeFileSync(join(here, 'cutoffs-reference.json'), JSON.stringify(out) + '\n');
// examples for the panel
const ex = {}; for (const id of ['schneider.log', 'simA', 'simD']) { const s = out.sets[id]; if (!s) { console.error('missing set ' + id); process.exit(1); } ex[id] = { label: s.label, log: s.logCutoff, rows: s.rows }; }
const enginePath = join(here, '..', 'cutoffs.js'), src = readFileSync(enginePath, 'utf8'), a = src.indexOf('/*EXAMPLES*/'), b = src.indexOf('/*/EXAMPLES*/');
if (a < 0 || b < a) { console.error('EXAMPLES markers not found in cutoffs.js'); process.exit(1); }
writeFileSync(enginePath, src.slice(0, a + 12) + JSON.stringify(ex) + src.slice(b));
console.log(`sets ${Object.keys(out.sets).length}, fits ${out.fits.length}, with a shipped result ${out.fits.filter((f) => f.shipped).length}, converged ${out.fits.filter((f) => f.converged).length}, R stopped ${out.fits.filter((f) => f.error).length}`);
