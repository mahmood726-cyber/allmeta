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
    // counts: a study with no events (or only events) in both arms is left out of the odds ratio, as the page does; a study with an
    // empty cell gets the arm-size-based amount (n1/(n1+n2) and n2/(n1+n2)) that the page adds, so add = 0 here
    const keep = d.type !== 'binary' ? t.rows : t.rows.filter(x => { const a = +x[m.ev1], n1 = +x[m.n1], c = +x[m.ev0], n0 = +x[m.n0]; return !((a === 0 && c === 0) || (a === n1 && c === n0)); });
    const v = r => 'c(' + keep.map(x => x[m[r]]).join(',') + ')';
    if (d.type === 'binary') { out.push(`ai <- ${v('ev1')}; n1i <- ${v('n1')}; ci <- ${v('ev0')}; n2i <- ${v('n0')}; z0 <- ai == 0 | ci == 0 | ai == n1i | ci == n2i; kt <- ifelse(z0, n1i / (n1i + n2i), 0); kc <- ifelse(z0, n2i / (n1i + n2i), 0)`, `fit("${c.id}", measure="${c.measure}", ai = ai + kt, bi = n1i - ai + kt, ci = ci + kc, di = n2i - ci + kc, add = 0)`); continue; }
    const g = d.type === 'binary' ? `ai=${v('ev1')},n1i=${v('n1')},ci=${v('ev0')},n2i=${v('n0')}` : d.type === 'continuous' ? `m1i=${v('m1')},sd1i=${v('sd1')},n1i=${v('n1')},m2i=${v('m0')},sd2i=${v('sd0')},n2i=${v('n0')}` : `ri=${v('r')},ni=${v('n')}`;
    out.push(`fit("${c.id}", measure="${c.measure || 'ZCOR'}", ${g})`);
  }
  console.log(out.join('\n'));
}
