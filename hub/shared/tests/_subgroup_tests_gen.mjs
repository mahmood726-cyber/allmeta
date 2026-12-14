// Generates hub/shared/tests/fixtures/subgroup-tests-reference.json: tests of subgroup differences on real
// subgrouped datasets from metadat, under every tau^2 estimator, from
//   meta::metagen(yi, sqrt(vi), subgroup = g, method.tau = m, tau.common = TRUE/FALSE, method.random.ci = "classic"/"HK")
//   metafor::rma(yi, vi, mods = ~ factor(g), method = m, test = "z"/"knha")   (and mods = ~ factor(g) - 1)
//   node _subgroup_tests_gen.mjs --print-r          prints the R program (run it with Rscript or webR)
//   node _subgroup_tests_gen.mjs --from=out.txt     builds the fixture from that program's output
// The data (yi, vi, group) are computed in R from metadat with escalc() and written into the fixture,
// so the JS test needs no R. Iterative estimators run with control threshold/tol 1e-12 and maxiter 10000;
// where that fails, metafor/meta defaults are used and the case is flagged (as a user would see it).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const METAFOR_METHODS = ['EE', 'DL', 'HE', 'HS', 'HSk', 'SJ', 'ML', 'REML', 'EB', 'PM'];
export const META_METHODS = ['DL', 'HE', 'HS', 'SJ', 'ML', 'REML', 'EB', 'PM'];
// [id, R expression giving a data frame with yi, vi, grouping expression]
const SETS = [
  ['bcg:alloc', 'escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)', 'alloc'],
  ['bangertdrowns2004:grade', 'dat.bangertdrowns2004', 'grade'],
  ['bangertdrowns2004:meta', 'dat.bangertdrowns2004', 'meta'],
  ['bangertdrowns2004:feedback', 'dat.bangertdrowns2004', 'feedback'],
  ['hackshaw1998:design', 'dat.hackshaw1998', 'design'],
  ['molloy2014:design', 'escalc(measure="ZCOR", ri=ri, ni=ni, data=dat.molloy2014)', 'design'],
  ['molloy2014:controls', 'escalc(measure="ZCOR", ri=ri, ni=ni, data=dat.molloy2014)', 'controls'],
  ['molloy2014:a_measure', 'escalc(measure="ZCOR", ri=ri, ni=ni, data=dat.molloy2014)', 'a_measure'],
  ['mcdaniel1994:type', 'escalc(measure="ZCOR", ri=ri, ni=ni, data=dat.mcdaniel1994)', 'type'],
  ['mcdaniel1994:struct', 'escalc(measure="ZCOR", ri=ri, ni=ni, data=dat.mcdaniel1994)', 'struct'],
  ['raudenbush1985:tester', 'dat.raudenbush1985', 'tester'],
  ['raudenbush1985:setting', 'dat.raudenbush1985', 'setting'],
  ['pagliaro1992:trt', 'escalc(measure="PLO", xi=xi, ni=ni, data=dat.pagliaro1992)', 'trt'],
  ['linde2005:major', 'escalc(measure="RR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.linde2005)', 'major'],
  ['curtis1998:fungrp', 'escalc(measure="ROM", m1i=m1i, sd1i=sd1i, n1i=n1i, m2i=m2i, sd2i=sd2i, n2i=n2i, data=dat.curtis1998)', 'fungrp'],
  ['curtis1998:method', 'escalc(measure="ROM", m1i=m1i, sd1i=sd1i, n1i=n1i, m2i=m2i, sd2i=sd2i, n2i=n2i, data=dat.curtis1998)', 'method'],
  ['lehmann2018:Gender', 'dat.lehmann2018', 'Gender'],
  ['lehmann2018:Design', 'dat.lehmann2018', 'Design'],
  ['konstantopoulos2011:district', 'dat.konstantopoulos2011', 'district'],
  ['yusuf1985:table', 'escalc(measure="OR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.yusuf1985)', 'table'],
  ['crede2010:class', 'escalc(measure="ZCOR", ri=ri, ni=ni, data=dat.crede2010)', 'class'],
  ['crede2010:criterion', 'escalc(measure="ZCOR", ri=ri, ni=ni, data=dat.crede2010)', 'criterion'],
  ['assink2016:deltype', 'dat.assink2016', 'deltype'],
  ['knapp2017:task', 'dat.knapp2017', 'task'],
  ['anand1999:intensity', 'escalc(measure="OR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.anand1999)', 'intensity'],
  ['baskerville2012:design', 'transform(dat.baskerville2012, yi=smd, vi=se^2)', 'design'],
  ['bornmann2007:type', 'escalc(measure="OR", ai=waward, n1i=wtotal, ci=maward, n2i=mtotal, data=dat.bornmann2007)', 'type'],
  ['bornmann2007:discipline', 'escalc(measure="OR", ai=waward, n1i=wtotal, ci=maward, n2i=mtotal, data=dat.bornmann2007)', 'discipline'],
  ['landenberger2005:program', 'escalc(measure="OR", ai=n.cbt.non, n1i=n.cbt.non+n.cbt.rec, ci=n.ctrl.non, n2i=n.ctrl.non+n.ctrl.rec, data=dat.landenberger2005)', 'program'],
  ['lopez2019:treatment', 'transform(dat.lopez2019, yi=diff, vi=se^2)', 'treatment'],
  ['dorn2007:ibs.crit', 'escalc(measure="RR", ai=x.a, n1i=n.a, ci=x.p, n2i=n.p, data=dat.dorn2007)', 'ibs.crit'],
  ['kalaian1996:outcome', 'dat.kalaian1996', 'outcome'],
  ['vanhowe1999:category', 'escalc(measure="OR", ai=non.pos, bi=non.neg, ci=cir.pos, di=cir.neg, data=dat.vanhowe1999)', 'category'],
  ['tannersmith2016:sexmix', 'dat.tannersmith2016', 'sexmix'],
  ['axfors2021:patient_setting', 'escalc(measure="OR", ai=hcq_arm_event, n1i=hcq_arm_total, ci=control_arm_event, n2i=control_arm_total, data=dat.axfors2021)', 'patient_setting'],
  ['white2020:class', 'escalc(measure="ZCOR", ri=r, ni=n, data=dat.white2020)', 'class'],
  ['spooner2002:agegroup', 'escalc(measure="MD", m1i=Me, sd1i=Se, n1i=Ne, m2i=Mc, sd2i=Sc, n2i=Nc, data=dat.spooner2002)', 'agegroup'],
  ['laopaiboon2015:age', 'escalc(measure="RR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.laopaiboon2015)', 'age'],
  ['hart1999:compgrp', 'escalc(measure="IRR", x1i=x1i, t1i=t1i, x2i=x2i, t2i=t2i, data=dat.hart1999)', 'compgrp'],
];
const q = (s) => JSON.stringify(s);
export function program() {
  return `suppressMessages({library(metafor); library(meta)})
f <- function(v) paste(ifelse(is.na(v), "null", sprintf("%.17g", v)), collapse=",")
js <- function(...) { a <- list(...); paste0("{", paste(sprintf('"%s":[%s]', names(a), sapply(a, f)), collapse=","), "}") }
ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("meta")), as.character(packageVersion("metafor")), as.character(packageVersion("metadat")), "\\n")
tryd <- function(expr1, expr2) { x <- try(expr1, silent = TRUE); if (!inherits(x, "try-error")) return(list(x, 0)); x <- try(expr2, silent = TRUE); if (!inherits(x, "try-error")) return(list(x, 1)); list(x, 2) }
err <- function(x) gsub("[\\r\\n\\"]+", " ", as.character(x))
one <- function(id, d, g) {
  g <- as.character(g); ok <- !is.na(d$yi) & !is.na(d$vi) & !is.na(g)
  yi <- as.numeric(d$yi[ok]); vi <- as.numeric(d$vi[ok]); g <- g[ok]; lev <- sort(unique(g), method = "radix")
  cat("ALMDATA", id, paste0('{"yi":[', f(yi), '],"vi":[', f(vi), '],"g":[', paste0('"', g, '"', collapse=","), ']}'), "\\n")
  for (m in c(${METAFOR_METHODS.map(q).join(',')})) for (tt in c("z", "knha")) {
    r <- tryd(list(rma(yi, vi, mods = ~ factor(g, levels = lev), method = m, test = tt, control = ctl),
                   rma(yi, vi, mods = ~ factor(g, levels = lev) - 1, method = m, test = tt, control = ctl)),
              list(rma(yi, vi, mods = ~ factor(g, levels = lev), method = m, test = tt),
                   rma(yi, vi, mods = ~ factor(g, levels = lev) - 1, method = m, test = tt)))
    if (r[[2]] == 2) { cat("ALMRMA", id, m, tt, "ERR", err(r[[1]]), "\\n"); next }
    a <- r[[1]][[1]]; b <- r[[1]][[2]]
    cat("ALMRMA", id, m, tt, paste0('{"fallback":', r[[2]], ',"levels":[', paste0('"', lev, '"', collapse=","), '],',
      substring(js(tau2 = a$tau2, QM = a$QM, QMdf = a$QMdf, QMp = a$QMp, QE = a$QE, QEp = a$QEp, est = b$beta[, 1], se = b$se, lo = b$ci.lb, hi = b$ci.ub), 2)), "\\n")
  }
  for (m in c(${META_METHODS.map(q).join(',')})) for (tc in c(TRUE, FALSE)) for (ci in c("classic", "HK")) {
    r <- tryd(metagen(yi, sqrt(vi), subgroup = g, method.tau = m, tau.common = tc, method.random.ci = ci, control = ctl),
              metagen(yi, sqrt(vi), subgroup = g, method.tau = m, tau.common = tc, method.random.ci = ci))
    key <- paste(m, if (tc) "common" else "separate", ci)
    if (r[[2]] == 2) { cat("ALMMETA", id, key, "ERR", err(r[[1]]), "\\n"); next }
    x <- r[[1]]; o <- match(lev, names(x$TE.random.w))
    cat("ALMMETA", id, key, paste0('{"fallback":', r[[2]], ',"levels":[', paste0('"', names(x$TE.random.w)[o], '"', collapse=","), '],',
      substring(js(tau2 = if (tc) x$tau2.resid else x$tau2.w[o], est = x$TE.random.w[o], se = x$seTE.random.w[o],
        lo = x$lower.random.w[o], hi = x$upper.random.w[o], Qb = x$Q.b.random, Qbdf = x$df.Q.b.random, Qbp = x$pval.Q.b.random), 2)), "\\n")
  }
}
${SETS.map(([id, expr, g], i) => (i % 8 === 0 && i ? '#--CHUNK--\n' : '') + `local({ d <- ${expr}; one(${q(id)}, d, d[[${q(g)}]]) })`).join('\n')}
cat("ALMEND\\n")
`;
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.argv.includes('--print-r')) { process.stdout.write(program()); process.exit(0); }
  const text = arg('from') ? arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8')).join('\n')
    : execFileSync('Rscript', ['-e', program()], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (!/^ALMEND$/m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
  const ver = text.match(/ALMVER (\S+) (\S+) (\S+) (\S+)/);
  const datasets = [], rma = [], meta = [], refusals = [];
  for (const line of text.split('\n')) {
    let m = line.match(/^ALMDATA (\S+) (.*?)\s*$/);
    if (m) { datasets.push({ id: m[1], ...JSON.parse(m[2]) }); continue; }
    m = line.match(/^ALMRMA (\S+) (\S+) (\S+) (.*?)\s*$/);
    if (m) { if (m[4].startsWith('ERR')) refusals.push({ id: m[1], pkg: 'metafor', method: m[2], test: m[3], error: m[4].slice(4).trim() });
      else rma.push({ id: m[1], method: m[2], test: m[3], ...JSON.parse(m[4]) }); continue; }
    m = line.match(/^ALMMETA (\S+) (\S+) (\S+) (\S+) (.*?)\s*$/);
    if (m) { if (m[5].startsWith('ERR')) refusals.push({ id: m[1], pkg: 'meta', method: m[2], tau: m[3], ci: m[4], error: m[5].slice(4).trim() });
      else meta.push({ id: m[1], method: m[2], tau: m[3], ci: m[4], ...JSON.parse(m[5]) }); }
  }
  if (datasets.length !== SETS.length) throw Error('Expected ' + SETS.length + ' datasets, got ' + datasets.length);
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_subgroup_tests_gen.mjs', R: ver[1], meta: ver[2], metafor: ver[3], metadat: ver[4],
      script_md5: md5(program()), data_md5: md5(JSON.stringify(datasets)), metafor_methods: METAFOR_METHODS, meta_methods: META_METHODS,
      control: 'threshold = 1e-12, tol = 1e-12, maxiter = 10000; package defaults where that fails (fallback: 1)' },
    datasets, rma, meta, refusals };
  fs.writeFileSync(path.join(here, 'fixtures/subgroup-tests-reference.json'), JSON.stringify(fixture) + '\n');
  console.log('datasets', datasets.length, 'rma', rma.length, 'meta', meta.length, 'refusals', refusals.length);
}
