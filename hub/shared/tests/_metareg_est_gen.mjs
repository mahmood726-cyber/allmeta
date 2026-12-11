// Generates hub/shared/tests/fixtures/metareg-estimators-reference.json: metafor 4.8 rma.uni() mixed-effects
// meta-regressions with one or two numeric moderators, on metadat datasets, under every tau^2 estimator the
// meta-regression panel offers (REML, DL, PM, ML, HE, SJ, EB, HS) and every test (z, t, knha, adhoc), with
// predict.rma(newmods = ...) at the minimum, median and maximum of the moderators.
//   node _metareg_est_gen.mjs --print-r          prints the R program (run it with Rscript or webR)
//   node _metareg_est_gen.mjs --from=out.txt     builds the fixture from that program's output
//   node _metareg_est_gen.mjs                    runs Rscript, then builds the fixture
// Iterative estimators run to a tight convergence (control threshold 1e-12, tol 1e-15, maxiter 10000) so the
// comparison measures the method, not metafor's default stopping rule (threshold 1e-5). Where the tight control
// fails, the fit is repeated with metafor's defaults (as a user would see), and that is recorded.
// The data (yi, vi, moderators) are those R computed with escalc(), printed with 17 significant digits.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const METHODS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'EB', 'HS'], TESTS = ['z', 't', 'knha', 'adhoc'];
// [dataset, R code that sets d (with yi, vi), list of moderator sets]
export const ANALYSES = [
  ['dat.bcg', 'd <- escalc("RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)', [['ablat'], ['ablat', 'year']]],
  ['dat.colditz1994', 'd <- escalc("RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.colditz1994)', [['year']]],
  ['dat.hackshaw1998', 'd <- dat.hackshaw1998', [['year']]],
  ['dat.raudenbush1985', 'd <- dat.raudenbush1985', [['weeks'], ['weeks', 'year']]],
  ['dat.konstantopoulos2011', 'd <- dat.konstantopoulos2011', [['year']]],
  ['dat.molloy2014', 'd <- escalc("ZCOR", ri=ri, ni=ni, data=dat.molloy2014)', [['meanage'], ['meanage', 'quality']]],
  ['dat.bangertdrowns2004', 'd <- dat.bangertdrowns2004', [['length'], ['length', 'grade']]],
  ['dat.ishak2007', 'd <- dat.ishak2007; d$yi <- d$y1i; d$vi <- d$v1i', [['mdur'], ['mdur', 'mbase']]],
  ['dat.curtis1998', 'd <- escalc("ROM", m1i=m1i, sd1i=sd1i, n1i=n1i, m2i=m2i, sd2i=sd2i, n2i=n2i, data=dat.curtis1998)', [['time'], ['time', 'co2.elev']]],
  ['dat.baskerville2012', 'd <- dat.baskerville2012; d$yi <- d$smd; d$vi <- d$se^2', [['score'], ['score', 'duration']]],
  ['dat.crede2010', 'd <- escalc("ZCOR", ri=ri, ni=ni, data=dat.crede2010)', [['year']]],
  ['dat.landenberger2005', 'd <- escalc("OR", ai=n.ctrl.rec, bi=n.ctrl.non, ci=n.cbt.rec, di=n.cbt.non, data=dat.landenberger2005)', [['length'], ['length', 'sessions']]],
  ['dat.kalaian1996', 'd <- dat.kalaian1996', [['hrs'], ['hrs', 'ets']]],
  ['dat.assink2016', 'd <- dat.assink2016', [['year'], ['year', 'pubstatus']]],
  ['dat.berkey1998', 'd <- dat.berkey1998', [['year']]],
  ['dat.knapp2017', 'd <- dat.knapp2017', [['year'], ['year', 'difficulty']]],
  ['dat.tannersmith2016', 'd <- dat.tannersmith2016', [['aget1'], ['aget1', 'propmale']]],
  ['dat.lopez2019', 'd <- dat.lopez2019; d$yi <- d$diff; d$vi <- d$se^2', [['sessions'], ['sessions', 'tailored']]],
  ['dat.dorn2007', 'd <- escalc("RR", ai=x.a, n1i=n.a, ci=x.p, n2i=n.p, data=dat.dorn2007)', [['days'], ['days', 'jadad']]],
  ['dat.hart1999', 'd <- escalc("IRR", x1i=x1i, t1i=t1i, x2i=x2i, t2i=t2i, data=dat.hart1999)', [['year']]],
  ['dat.debruin2009', 'd <- escalc("PLO", xi=xi, ni=ni, data=dat.debruin2009)', [['scq']]],
  ['dat.damico2009', 'd <- escalc("OR", ai=xt, n1i=nt, ci=xc, n2i=nc, data=dat.damico2009)', [['year'], ['year', 'conceal']]],
  ['dat.linde2005', 'd <- escalc("RR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.linde2005)', [['duration'], ['duration', 'baseline']]],
  ['dat.laopaiboon2015', 'd <- escalc("RR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.laopaiboon2015)', [['year']]],
  ['dat.nielweise2007', 'd <- escalc("RR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.nielweise2007)', [['year']]],
  ['dat.lau1992', 'd <- escalc("RR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.lau1992)', [['year']]],
  ['dat.anand1999', 'd <- escalc("RR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.anand1999)', [['year']]],
  ['dat.crisafulli2020', 'd <- escalc("PLO", xi=cases, ni=total, data=dat.crisafulli2020)', [['pubyear']]],
  ['dat.li2007', 'd <- escalc("RR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.li2007)', [['year']]],
];
export const analysisId = (ds, mods) => ds.replace(/^dat\./, '') + '~' + mods.join('+');
const CONTROL = 'list(threshold = 1e-12, tol = 1e-15, maxiter = 10000)';
function program() {
  const out = [`suppressMessages(library(metafor))
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), "null") }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("metafor")), as.character(packageVersion("metadat")), "\\n")
one <- function(id, d, mods) {
  d <- as.data.frame(d)[, c("yi", "vi", mods)]
  d <- d[complete.cases(d), ]
  d$yi <- as.numeric(d$yi); d$vi <- as.numeric(d$vi)
  nm <- rbind(sapply(mods, function(m) min(d[[m]])), sapply(mods, function(m) median(d[[m]])), sapply(mods, function(m) max(d[[m]])))
  cat("ALMDATA", id, paste0('{"yi":', j(d$yi), ',"vi":', j(d$vi), ',"mods":{', paste0('"', mods, '":', sapply(mods, function(m) j(d[[m]])), collapse = ","), '},"newmods":[', paste(apply(nm, 1, j), collapse = ","), ']}'), "\\n")
  fml <- as.formula(paste("~", paste(mods, collapse = " + ")))
  for (m in c(${METHODS.map((m) => `"${m}"`).join(',')})) for (tst in c(${TESTS.map((t) => `"${t}"`).join(',')})) {
    ctl <- "tight"
    res <- try(suppressWarnings(rma(yi, vi, mods = fml, data = d, method = m, test = tst, control = ${CONTROL})), silent = TRUE)
    if (inherits(res, "try-error")) { err1 <- gsub("[\\r\\n\\"]+", " ", as.character(res)); ctl <- "default"
      res <- try(suppressWarnings(rma(yi, vi, mods = fml, data = d, method = m, test = tst)), silent = TRUE) }
    if (inherits(res, "try-error")) { cat("ALMMR", id, m, tst, "ERR", gsub("[\\r\\n]+", " ", as.character(res)), "\\n"); next }
    pr <- predict(res, newmods = nm)
    cat("ALMMR", id, m, tst, paste0('{"ctl":"', ctl, '"', if (ctl == "default") paste0(',"tight_error":"', err1, '"') else "",
      ',"tau2":', f(res$tau2), ',"se_tau2":', f(res$se.tau2), ',"beta":', j(res$beta), ',"se":', j(res$se), ',"zval":', j(res$zval),
      ',"pval":', j(res$pval), ',"ci_lb":', j(res$ci.lb), ',"ci_ub":', j(res$ci.ub), ',"QM":', f(res$QM), ',"QMdf":', j(res$QMdf), ',"QMp":', f(res$QMp),
      ',"QE":', f(res$QE), ',"QEp":', f(res$QEp), ',"I2":', f(res$I2), ',"H2":', f(res$H2), ',"R2":', f(if (is.null(res$R2)) NA else res$R2),
      ',"pred":', j(pr$pred), ',"pred_se":', j(pr$se), ',"pred_ci_lb":', j(pr$ci.lb), ',"pred_ci_ub":', j(pr$ci.ub), ',"pi_lb":', j(pr$pi.lb), ',"pi_ub":', j(pr$pi.ub), '}'), "\\n")
  }
}`];
  for (const [ds, prep, sets] of ANALYSES) {
    out.push(`local({ data(list = "${ds}", package = "metadat", envir = environment()); ${prep}`);
    for (const mods of sets) out.push(`  one("${analysisId(ds, mods)}", d, c(${mods.map((m) => `"${m}"`).join(', ')}))`);
    out.push('})');
  }
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
  if (process.argv.includes('--print-r')) { process.stdout.write(program()); process.exit(0); }
  const text = arg('from') ? fs.readFileSync(arg('from'), 'utf8') : execFileSync('Rscript', ['-e', program()], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (!/^ALMEND\s*$/m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
  const ver = text.match(/ALMVER (\S+) (\S+) (\S+)/);
  const data = {}, cases = [], refusals = [];
  for (const line of text.split('\n')) {
    let m = line.match(/^ALMDATA (\S+) (.*?)\s*$/);
    if (m) { data[m[1]] = JSON.parse(m[2]); continue; }
    m = line.match(/^ALMMR (\S+) (\S+) (\S+) (.*?)\s*$/);
    if (!m) continue;
    if (m[4].startsWith('ERR')) refusals.push({ id: m[1], method: m[2], test: m[3], error: m[4].slice(4).trim() });
    else cases.push({ id: m[1], method: m[2], test: m[3], ...JSON.parse(m[4]) });
  }
  const nA = ANALYSES.reduce((s, a) => s + a[2].length, 0);
  if (Object.keys(data).length !== nA) throw Error('Expected ' + nA + ' analyses, got ' + Object.keys(data).length + '.');
  if (cases.length + refusals.length !== nA * METHODS.length * TESTS.length) throw Error('Expected ' + nA * METHODS.length * TESTS.length + ' fits, got ' + (cases.length + refusals.length) + '.');
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_metareg_est_gen.mjs', R: ver[1], metafor: ver[2], metadat: ver[3],
      script_md5: md5(program()), data_md5: md5(JSON.stringify(data)), methods: METHODS, tests: TESTS, analyses: nA, datasets: ANALYSES.length,
      control: CONTROL + '; metafor defaults where that fails (ctl: "default")', serialization: 'sprintf("%.17g")' },
    refusals };
  // One analysis or case per line keeps the fixture reviewable and diffable.
  const body = JSON.stringify(fixture, null, 1).replace(/\n}$/, ',\n "data": {\n' + Object.entries(data).map(([k, v]) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(v)).join(',\n') +
    '\n },\n "cases": [\n' + cases.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ]\n}');
  fs.writeFileSync(path.join(here, 'fixtures/metareg-estimators-reference.json'), body + '\n');
  console.log('analyses', nA, 'cases', cases.length, 'refusals', refusals.length, 'default-control', cases.filter((c) => c.ctl === 'default').length);
}
