// Builds hub/shared/tests/unit/hta-mathur-vanderweele-r.json from the output of mathur-vanderweele-reference.R
// (one file, or several when the data sets were run in separate R sessions).
//   node mathur-vanderweele-reference-build.mjs mv.out [more.out ...]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) { console.error("usage: node mathur-vanderweele-reference-build.mjs <R output> [...]"); process.exit(1); }
const sets = [], meta = [], sval = [], ev = [], errors = [];
const errIdx = (m) => { let i = errors.indexOf(m); if (i < 0) { errors.push(m); i = errors.length - 1; } return i; };
const st = (s) => (s ? [s.estimate, s.se, s.ciLower, s.ciUpper, s.pValue] : null);
for (const f of files) {
  const lines = fs.readFileSync(f, "utf8").split(/\r?\n/);
  if (!lines.some((l) => l.trim() === "DONE")) { console.error(f + ": R output is incomplete (no DONE line)"); process.exit(1); }
  for (const l of lines) {
    const m = /^(SET|META|SVAL|EV) (.*)$/.exec(l);
    if (!m) continue;
    const o = JSON.parse(m[2]);
    if (m[1] === "SET") { if (!sets.some((s) => s.name === o.name)) sets.push(o); }
    else if (m[1] === "META") meta.push(o); else if (m[1] === "SVAL") sval.push(o); else ev.push(o);
  }
}
const si = (n) => sets.findIndex((s) => s.name === n);
// meta: [set, favourPositive, model, small, alpha, level, tails, eta, stats | {e: error index}, df, kAffirmative, worst, worstDf]
const metaRows = meta.map((c) => [si(c.set), c.fav ? 1 : 0, c.model === "fixed" ? 0 : 1, c.small ? 1 : 0, c.alpha, c.level, c.tails, c.eta,
  c.error ? { e: errIdx(c.error) } : st(c.stats), c.df ?? null, c.kA ?? null, st(c.worst), c.worstDf ?? null]);
// sval: [set, favourPositive, model, small, alpha, level, q, sval_est | {e}, sval_ci, values$k, rootEst, rootCi, rootEst05, rootCi05]
const svalRows = sval.map((c) => [si(c.set), c.fav ? 1 : 0, c.model === "fixed" ? 0 : 1, c.small ? 1 : 0, c.alpha, c.level, c.q,
  c.error ? { e: errIdx(c.error) } : c.svalEst, c.svalCi ?? null, c.k ?? null, c.rootEst ?? null, c.rootCi ?? null, c.rootEst05 ?? null, c.rootCi05 ?? null]);
const evRows = ev.map((c) => [c.est, c.lo, c.hi, c.thr, c.point, c.ciLo, c.ciHi]);
const arr = (a) => "[\n" + a.map((x) => JSON.stringify(x)).join(",\n") + "\n]";
const source = "PublicationBias 2.4.0 pubbias_meta() and pubbias_svalue(), robumeta 2.1, metabias 0.1.1, metafor 4.8-0, EValue 4.1.4 evalues.RR(); R 4.5.1 (webR). " +
  "meta rows: [set, favourPositive, model (0 fixed, 1 robust), small, alpha_select, ci_level, selection_tails, selection_ratio, [estimate, se, ci_lower, ci_upper, p_value] or {e: index into errors}, df, k_affirmative, worst case [5 values], worst-case df]. " +
  "sval rows: [set, favourPositive, model, small, alpha_select, ci_level, q, sval_est or {e}, sval_ci, values$k, exact root for the estimate, for the interval limit (uniroot on pubbias_meta at the given alpha_select), the same two roots at alpha_select 0.05]. " +
  "ev rows: [log estimate, log lower, log upper, log true value, E-value point, lower, upper]. sets[].tau2 is metafor's default REML estimate.";
fs.writeFileSync(path.join(here, "../../hub/shared/tests/unit/hta-mathur-vanderweele-r.json"),
  "{\n\"source\": " + JSON.stringify(source) + ",\n\"errors\": " + JSON.stringify(errors) + ",\n\"sets\": " + arr(sets) + ",\n\"meta\": " + arr(metaRows) + ",\n\"sval\": " + arr(svalRows) + ",\n\"ev\": " + arr(evRows) + "\n}\n");
console.log(`sets ${sets.length}, meta ${meta.length} (${meta.filter((c) => c.error).length} R errors), sval ${sval.length} (${sval.filter((c) => c.error).length} R errors), ev ${ev.length}`);
