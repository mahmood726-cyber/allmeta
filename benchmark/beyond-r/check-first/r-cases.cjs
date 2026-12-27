// 100 slips from each of three examples, re-run in metafor from the raw numbers. node r-cases.cjs > r-cases.R, run it, save as r-out.tsv
'use strict';
const A = require('../../../shared/analyse-my-data.js'), S = require('../../../shared/entry-slips.js'), X = require('../../../analyse-my-data/examples.js');
const out = ['suppressPackageStartupMessages(library(metafor))', 'p <- function(id, r) cat(id, formatC(c(as.numeric(r$b), r$ci.lb, r$ci.ub), digits = 12, format = "g"), "\\n", sep = "\\t")', 'k <- list(threshold = 1e-12, maxiter = 10000)',
  '# metafor stops with "did not converge" on a few extreme slips; there the absolute stopping rule 1e-12 is out of reach for a huge tau2, so 1e-8 is tried second',
  'fit <- function(id, ...) tryCatch(p(id, rma(..., test = "knha", control = k)), error = function(e) if (grepl("converge", conditionMessage(e))) p(id, rma(..., test = "knha", control = list(threshold = 1e-8, maxiter = 10000))) else cat(id, "ERROR", conditionMessage(e), "\\n", sep = "\\t"))'];
const SETS = [['binary-bcg', 'OR'], ['continuous', 'MD'], ['correlation', undefined]];
function cases() {
  const list = [];
  for (const [name, measure] of SETS) {
    const t = A.parseTable(X[name].text), d = A.detect(t), all = []; const pl = S.plan(t, d, { measure });
    pl.cells.forEach(c => c.cands.forEach(cd => all.push([c.row, c.col, cd.text, cd.kind])));
    const step = Math.floor(all.length / 100); for (let i = 0; i < 100; i++) list.push({ id: name + ':' + i, name, measure, slip: all[i * step] });
  }
  return list;
}
module.exports = { cases };
if (require.main === module) {
  for (const c of cases()) {
    const t = A.parseTable(X[c.name].text), d = A.detect(t), m = d.mapping; t.rows[c.slip[0] - 1][c.slip[1]] = c.slip[2];
    const v = r => 'c(' + t.rows.map(x => x[m[r]]).join(',') + ')';
    const g = d.type === 'binary' ? `ai=${v('ev1')},n1i=${v('n1')},ci=${v('ev0')},n2i=${v('n0')}` : d.type === 'continuous' ? `m1i=${v('m1')},sd1i=${v('sd1')},n1i=${v('n1')},m2i=${v('m0')},sd2i=${v('sd0')},n2i=${v('n0')}` : `ri=${v('r')},ni=${v('n')}`;
    out.push(`fit("${c.id}", measure="${c.measure || 'ZCOR'}", ${g})`);
  }
  console.log(out.join('\n'));
}
