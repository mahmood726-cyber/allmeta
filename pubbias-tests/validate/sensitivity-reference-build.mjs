// Builds sensitivity-reference.json from the output of sensitivity-reference.R (one or more files; parts are concatenated).
//   node sensitivity-reference-build.mjs out0 [out1 ...]
import { readFileSync, writeFileSync } from 'node:fs';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node sensitivity-reference-build.mjs <R output> [...]'); process.exit(1); }
const sets = [], meta = [], sval = []; let versions = null, ends = 0;
for (const f of files) for (const line of readFileSync(f, 'utf8').split('\n')) {
  if (line === 'ALMEND') { ends++; continue; }
  const m = line.match(/^(ALM[A-Z]+) (\{.*\})$/); if (!m) continue;
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMDATA') sets.push({ id: o.id, k: o.k, yi: o.yi, vi: o.vi, cluster: Array.isArray(o.cluster) ? o.cluster : null });
  else if (m[1] === 'ALMVERSIONS') versions = o;
  else if (m[1] === 'ALMMETA') meta.push(o);
  else if (m[1] === 'ALMSVAL') sval.push(o);
}
if (ends !== files.length) throw Error('an R output is incomplete (no ALMEND)');
// One record per case: the settings, then the shipped (S) and converged-tau2 (T) results side by side.
const KEYS = ['est', 'se', 'lo', 'hi', 'p', 'df', 'kaff', 'knon', 'w_est', 'w_se', 'w_lo', 'w_hi', 'w_p', 'tau2'];
const byCase = new Map();
for (const r of meta) {
  const key = [r.set, r.cl, r.eta, r.tails, r.model, r.favor, r.alpha, r.level, r.small].join('|');
  if (!byCase.has(key)) byCase.set(key, { set: r.set, cl: r.cl, eta: r.eta, tails: r.tails, model: r.model, favor: !!r.favor, alpha: r.alpha, level: r.level, small: !!r.small });
  const c = byCase.get(key);
  if (r.error !== undefined) c[r.v] = { error: r.error };
  else c[r.v] = Object.assign(Object.fromEntries(KEYS.map((k) => [k, r[k]])), r.warn ? { warn: r.warn } : {});
}
const metaOut = [...byCase.values()];
for (const c of metaOut) if (!c.S || !c.T) throw Error('case without both variants: ' + JSON.stringify(c).slice(0, 200));
// Where the two variants are identical (fixed model, errors) S is stored as the string "=T"; of S's numbers only those the test reads are kept.
for (const c of metaOut) {
  if (JSON.stringify(c.S) === JSON.stringify(c.T)) c.S = '=T';
  else if (!c.S.error) c.S = Object.fromEntries(['est', 'se', 'lo', 'hi', 'w_est', 'w_se', 'w_lo', 'w_hi', 'tau2', 'warn'].filter((k) => c.S[k] !== undefined).map((k) => [k, c.S[k]]));
}
const svalOut = sval.map((r) => ({ ...r, favor: !!r.favor, small: !!r.small, s_est_num: !!r.s_est_num, s_ci_num: !!r.s_ci_num }));
const out = {
  provenance: { script: 'pubbias-tests/validate/sensitivity-reference.R', versions,
    note: 'S = PublicationBias as shipped; T = the same code with the metafor REML iteration converged; x_est / x_ci = S-values found independently (robumeta::robu called directly, grid + uniroot); s_res_* = corrected value minus q at the S-value R returned.' },
  sets, meta: metaOut, svalue: svalOut,
};
const target = new URL('./sensitivity-reference.json', import.meta.url);
writeFileSync(target, JSON.stringify(out) + '\n');
console.log(`sets ${sets.length}, corrected-estimate cases ${metaOut.length}, S-value cases ${svalOut.length}, bytes ${JSON.stringify(out).length}`);
