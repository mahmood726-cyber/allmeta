// Writes one R script per case, and collects R's values from the outputs into r-reference.json.
//   node make-reference.cjs write <folder>      -> <folder>/dta-ref-<n>.R
//   Rscript --vanilla dta-ref-<n>.R > dta-ref-<n>.txt   (R with mada, metafor and lme4)
//   node make-reference.cjs collect <folder> [prefix]   -> r-reference.json (each value as printed by R, 8 digits)
"use strict";
const fs = require("fs"), path = require("path"), C = require("./cases.cjs"), [, , what, dir, prefix = "dta-ref-"] = process.argv;
if (what === "write") C.cases.forEach((c, i) => { const r = C.plan(c[0], c[1]); fs.writeFileSync(path.join(dir, `dta-ref-${i}.R`), C.P.rCheckScript(r.plan, r.out) + "cat(R.version.string, as.character(packageVersion('mada')), as.character(packageVersion('metafor')), as.character(packageVersion('lme4')), sep = ' | ')\n"); });
else {
  const ref = { made_by: "benchmark/beyond-r/analysis-plan/dta/make-reference.cjs", versions: "", cases: {} };
  C.cases.forEach((c, i) => {
    const t = fs.readFileSync(path.join(dir, prefix + i + ".txt"), "utf8"), v = {}; let m; const re = /^(.+?)\s+R =\s+(\S+)\s+page = /gm;
    while ((m = re.exec(t))) v[m[1]] = m[2] === "NA" ? null : Number(m[2]);
    const end = /^(MIS)?MATCH .*$/m.exec(t); if (!end) throw new Error(C.id(c) + ": R did not finish"); console.log(C.id(c).padEnd(32), end[0]);
    ref.versions = (/^R version .*$/m.exec(t) || [""])[0].replace(/\s*\|\s*/g, ", ").replace(/, (\S+), (\S+), (\S+)$/, ", mada $1, metafor $2, lme4 $3"); ref.cases[C.id(c)] = v;
  });
  fs.writeFileSync(path.join(__dirname, "r-reference.json"), JSON.stringify(ref).replace(/("[^"]+(, other options)?":\{)/g, "\n$1") + "\n");
}
