// Test bench: faults registered for R package meta 9.0-0 (register rows 19, 21, 22, 118, 119 and their class:
// a row that cannot be used is dropped in one place and kept in another, so labels, weights or the exported code
// no longer belong to the studies analysed), run against shared/analyse-my-data.js (the "Analyse my data" page).
// Six pasted tables, one per table type, each with two rows the page cannot use (missing cell, events above total,
// correlation above 1, SD or SE of 0, estimate outside its interval). Pins, on the tested inputs:
//   - the unusable rows are named in `dropped` and the remaining studies keep their own labels, in order;
//   - the R script the page exports holds exactly the analysed studies, and metafor 4.8-0 run on that script gives
//     the page's pooled estimate, interval, tau2 and I2, with the same labels and the same k.
// Reference: fixtures/meta-bench-D-heterogeneity-analyse-my-data.json, made by the .R file beside this one, which is
// the page's own exported scripts plus a line that stores what R found. Regenerate the .R file with
//   node meta-bench-D-heterogeneity-analyse-my-data.test.mjs --write-r
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const A = require('../../../../shared/analyse-my-data.js');

const TABLES = {
  binary: { text: 'study,events_t,n_t,events_c,n_c\nS1,4,50,9,52\nS2,0,40,3,41\nS3,12,80,15,79\nS4,7,60,NA,66\nS5,30,120,41,118\nS6,5,33,0,35\nS7,1,45,4,44\nS8,90,70,11,72\nS9,14,90,30,91', bad: ['S4', 'S8'] },
  continuous: { text: 'study,mean_t,sd_t,n_t,mean_c,sd_c,n_c\nS1,5.1,1.2,50,4.4,1.4,52\nS2,4.2,1.9,40,4.6,1.6,41\nS3,6.3,,80,5.1,2.0,79\nS4,3.9,1.1,60,3.1,1.3,66\nS5,5.5,1.6,120,5.9,1.9,118\nS6,4.8,,33,4.0,1.1,35\nS7,6.0,2.1,45,4.8,1.8,44', bad: ['S3', 'S6'] },
  correlation: { text: 'study,r,n\nS1,0.1,50\nS2,0.35,40\nS3,1.2,80\nS4,0.2,60\nS5,0.45,120\nS6,-0.1,3\nS7,0.7,45', bad: ['S3', 'S6'] },
  proportion: { text: 'study,events,total\nS1,4,50\nS2,0,40\nS3,12,80\nS4,70,60\nS5,30,120\nS6,,33\nS7,45,45', bad: ['S4', 'S6'] },
  effse: { text: 'study,yi,se\nS1,0.3,0.2\nS2,-0.2,0.3\nS3,NA,0.15\nS4,0.1,0.25\nS5,0.45,0\nS6,-0.4,0.35\nS7,0.8,0.28', bad: ['S3', 'S5'] },
  orci: { text: 'study,OR,lower,upper\nS1,0.8,0.5,1.3\nS2,1.4,0.9,2.2\nS3,0.6,0.7,1.1\nS4,0.9,0,1.5\nS5,0.7,0.5,0.98\nS6,1.1,0.6,2.0', bad: ['S3', 'S4'] },
};
function run(name) {
  const table = A.parseTable(TABLES[name].text), det = A.detect(table), fx = A.toEffects(table, det, {}), an = A.analyse(fx, { knhaFloor: false }); // the R reference is the plain test = "knha"
  return { table, det, fx, an, script: A.rCheckScript(table, det, fx, an) };
}

if (process.argv.includes('--write-r')) {
  let s = `# Reference values for meta-bench-D-heterogeneity-analyse-my-data.test.mjs. GENERATED: the blocks below are the R scripts
# the "Analyse my data" page exports for the six tables of the test (node <test file> --write-r); only the lines that
# store the result are added. Run: Rscript meta-bench-D-heterogeneity-analyse-my-data.R > ../fixtures/meta-bench-D-heterogeneity-analyse-my-data.json
# (made with metafor 4.8-0 on R 4.5.1 in webR; META_BENCH_OUT=<file> writes the file instead of stdout).
suppressMessages(library(metafor))
q <- function(x) paste0("[", paste(ifelse(is.finite(x), formatC(x, digits = 15, format = "g"), "null"), collapse = ","), "]")
out <- character(0)
`;
  for (const name of Object.keys(TABLES)) {
    const script = run(name).script.replace(/^cat\(|^if \(all\(oks\)\)/gm, m => 'invisible(0) # ' + m).replace(/cat\(sprintf\(/g, 'invisible(sprintf(');
    s += `\n# ---- ${name}\n${script}\nout <- c(out, paste0('"${name}":{"est":', q(c(as.numeric(res$b), res$ci.lb, res$ci.ub, res$tau2, res$I2)), ',"k":', res$k, ',"agree":', sum(oks), ',"labels":["', paste(res$slab, collapse = '","'), '"]}'))\n`;
  }
  s += `\njson <- paste0('{"provenance":{"R":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '"},"tables":{', paste(out, collapse = ","), "}}")
o <- Sys.getenv("META_BENCH_OUT"); if (nzchar(o)) writeLines(json, o) else cat(json, "\\n")\n`;
  writeFileSync(new URL('./meta-bench-D-heterogeneity-analyse-my-data.R', import.meta.url), s);
  process.exit(0);
}

const F = JSON.parse(readFileSync(new URL('../fixtures/meta-bench-D-heterogeneity-analyse-my-data.json', import.meta.url), 'utf8'));
const near = (a, b, what, tol = 1e-5) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);

for (const name of Object.keys(TABLES)) {
  test(`${name} table with two unusable rows: dropped rows are named, labels stay with their studies, exported R script agrees`, () => {
    const { fx, an, script } = run(name), ref = F.tables[name], all = TABLES[name].text.split('\n').slice(1).map(l => l.split(',')[0]);
    const kept = all.filter(l => !TABLES[name].bad.includes(l));
    assert.deepEqual(fx.dropped.map(d => d.label).sort(), TABLES[name].bad, 'rows dropped');
    for (const d of fx.dropped) assert.equal(all[d.row - 1], d.label, 'the row number reported belongs to ' + d.label);
    assert.deepEqual(fx.studies.map(s => s.label), kept, 'labels of the analysed studies');
    assert.equal(an.k, kept.length);
    // the exported script names the analysed studies and no other
    const lab = script.match(/^lab <- c\((.*)\)$/m)[1].split(', ').map(x => x.replace(/"/g, ''));
    assert.deepEqual(lab, kept, 'labels in the exported R script');
    // R, run on that script
    assert.deepEqual(ref.labels, kept); assert.equal(ref.k, kept.length); assert.equal(ref.agree, 5, 'the script\'s own check agrees 5/5 in R');
    near(an.mu, ref.est[0], 'pooled'); near(an.lo, ref.est[1], 'CI lower'); near(an.hi, ref.est[2], 'CI upper');
    near(an.tau2, ref.est[3], 'tau2'); near(an.I2, ref.est[4], 'I2', 1e-3);
  });
}
