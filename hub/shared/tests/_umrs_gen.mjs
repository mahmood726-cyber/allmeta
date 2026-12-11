// Generates hub/shared/tests/fixtures/rare-events-umrs-reference.json: metafor::rma.glmm(measure = "OR",
// model = "UM.RS") with its defaults (nAGQ forced to 1 by metafor, i.e. glmer's Laplace approximation) on the
// rare-events-glmm page's own fixtures and on every 2x2 dataset of metadat that the program can read.
//   node _umrs_gen.mjs --print-r          prints the R program (run it with Rscript or webR)
//   node _umrs_gen.mjs --from=out.txt     builds the fixture from that program's output
//   node _umrs_gen.mjs                    runs Rscript, then builds the fixture
// Each dataset is fitted twice: with metafor's defaults (what a user sees) and with a tight glmer optimiser
// (bobyqa in both glmer stages, rhoend 1e-10, and PIRLS run to tolPwrss 1e-12), so a difference can be told apart from lme4's loose default stop.
// The program also refits metafor's three glmer models directly (fixed-effect, saturated and ML) to record their
// log-likelihoods, and lme4's vcov with and without the finite-difference Hessian.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));

// The page's own fixtures (synthetic software examples, not clinical evidence) and the page's hero dataset.
const APP = {
  app_default: [[0, 250, 1, 248], [2, 500, 5, 510], [0, 180, 3, 182], [1, 320, 4, 325], [3, 600, 7, 605], [0, 95, 2, 98], [2, 450, 6, 445], [1, 210, 3, 215]],
  app_heterogeneous: [[1, 250, 1, 248], [20, 500, 5, 510], [3, 180, 3, 182], [30, 320, 4, 325], [4, 600, 7, 605], [40, 95, 2, 98], [2, 450, 6, 445], [25, 210, 3, 215]],
  app_eltrombopag: [[0, 38, 4, 35], [0, 35, 4, 31], [2, 73, 8, 36], [4, 135, 19, 62], [2, 100, 9, 50], [0, 65, 4, 32], [1, 84, 3, 42]],
  app_k2: [[0, 50, 2, 50], [1, 80, 3, 82]],
  app_double_zero: [[0, 40, 0, 41], [3, 60, 9, 58], [1, 70, 5, 72], [2, 55, 2, 50], [0, 30, 3, 33]]
};
// metadat datasets: [name, columns (events T, n or non-events T, events C, n or non-events C), "n" | "nonevents", split column]
const METADAT = [
  ['dat.bcg', 'tpos,tneg,cpos,cneg', 'nonevents'], ['dat.nielweise2007', 'ai,n1i,ci,n2i', 'n'],
  ['dat.li2007', 'ai,n1i,ci,n2i', 'n'], ['dat.lee2004', 'ai,n1i,ci,n2i', 'n'], ['dat.anand1999', 'ai,n1i,ci,n2i', 'n'],
  ['dat.egger2001', 'ai,n1i,ci,n2i', 'n'], ['dat.hine1989', 'ai,n1i,ci,n2i', 'n'], ['dat.laopaiboon2015', 'ai,n1i,ci,n2i', 'n'],
  ['dat.damico2009', 'xt,nt,xc,nc', 'n'], ['dat.hart1999', 'x1i,n1i,x2i,n2i', 'n'], ['dat.cannon2006', 'ep1t,nt,ep1c,nc', 'n'],
  ['dat.collins1985a', 'b.xti,nti,b.xci,nci', 'n', null, 'b'], ['dat.collins1985a', 'o.xti,nti,o.xci,nci', 'n', null, 'o'],
  ['dat.collins1985a', 'd.xti,nti,d.xci,nci', 'n', null, 'd'],
  ['dat.axfors2021', 'hcq_arm_event,hcq_arm_total,control_arm_event,control_arm_total', 'n'],
  ['dat.dorn2007', 'x.a,n.a,x.p,n.p', 'n'], ['dat.hahn2001', 'ai,n1i,ci,n2i', 'n'],
  ['dat.fine1993', 'e1i,nei,c1i,nci', 'n', null, '1'], ['dat.fine1993', 'e2i,nei,c2i,nci', 'n', null, '2'],
  ['dat.fine1993', 'e3i,nei,c3i,nci', 'n', null, '3'], ['dat.fine1993', 'e4i,nei,c4i,nci', 'n', null, '4'],
  ['dat.yusuf1985', 'ai,n1i,ci,n2i', 'n', 'table']
];
const LADDER = [1e-12, 1e-11, 1e-10, 1e-9];
const TIGHT = 'control = list(glmerCtrl = list(optimizer = "bobyqa", tolPwrss = TP, optCtrl = list(rhoend = 1e-10, maxfun = 1e5))), TP the first of ' + LADDER.join(', ') + ' at which every glmer fit succeeds';
function program() {
  const out = [`suppressMessages({library(metafor); library(lme4)})
f <- function(v) ifelse(is.na(v) | !is.finite(v), "null", sprintf("%.17g", v))
jv <- function(v) paste0("[", paste(f(as.numeric(v)), collapse = ","), "]")
jm <- function(m) paste0("[", paste(apply(as.matrix(m), 1, jv), collapse = ","), "]")
js <- function(s) paste0('"', gsub('["\\\\\\\\]', "'", gsub("[\\r\\n\\t]+", " ", s)), '"')
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("metafor")), as.character(packageVersion("lme4")), as.character(packageVersion("metadat")), "\\n")
LADDER <- c(${LADDER.join(', ')})
tctl <- function(tp) list(optimizer = "bobyqa", tolPwrss = tp, optCtrl = list(rhoend = 1e-10, maxfun = 1e5))
# tp = NULL: metafor's defaults; otherwise the tight glmer control with PIRLS tolerance tp.
fit1 <- function(ai, bi, ci, di, tp) {
  w <- character(0)
  r <- withCallingHandlers(try(if (is.null(tp)) rma.glmm(measure = "OR", ai = ai, bi = bi, ci = ci, di = di, model = "UM.RS")
         else rma.glmm(measure = "OR", ai = ai, bi = bi, ci = ci, di = di, model = "UM.RS", control = list(glmerCtrl = tctl(tp))), silent = TRUE),
       warning = function(e) { w <<- c(w, conditionMessage(e)); invokeRestart("muffleWarning") })
  ws <- paste0(',"warnings":[', paste(sapply(w, js), collapse = ","), ']', if (is.null(tp)) "" else paste0(',"tolPwrss":', f(tp)), '}')
  if (inherits(r, "try-error")) return(list(ok = FALSE, json = paste0('{"error":', js(as.character(r)), ws)))
  list(ok = !any(grepl("Cannot fit saturated", w)), json = paste0('{"beta":', f(r$beta[1]), ',"se":', f(r$se), ',"zval":', f(r$zval), ',"pval":', f(r$pval), ',"ci_lb":', f(r$ci.lb), ',"ci_ub":', f(r$ci.ub),
    ',"tau2":', f(r$tau2), ',"sigma2":', f(r$sigma2), ',"I2":', f(r$I2), ',"H2":', f(r$H2), ',"k":', r$k,
    ',"QE_Wld":', f(r$QE.Wld), ',"QEp_Wld":', f(r$QEp.Wld), ',"QE_LRT":', f(r$QE.LRT), ',"QEp_LRT":', f(r$QEp.LRT), ',"QE_df":', f(r$QE.df),
    ',"ll":', f(r$fit.stats["ll", "ML"]), ',"dev":', f(r$fit.stats["dev", "ML"]), ',"AIC":', f(r$fit.stats["AIC", "ML"]), ',"BIC":', f(r$fit.stats["BIC", "ML"]), ',"AICc":', f(r$fit.stats["AICc", "ML"]), ws))
}
fit <- function(ai, bi, ci, di, tight) {
  if (!tight) return(fit1(ai, bi, ci, di, NULL)$json)
  for (tp in LADDER) { r <- fit1(ai, bi, ci, di, tp); if (r$ok) return(r$json) }
  r$json
}
# metafor's three glmer models refitted directly (drop00 applied as metafor does), with the tight control.
direct <- function(ai, bi, ci, di) {
  keep <- !((ai == 0 & ci == 0) | (bi == 0 & di == 0)); ai <- ai[keep]; bi <- bi[keep]; ci <- ci[keep]; di <- di[keep]
  k <- length(ai); dat.grp <- cbind(xi = c(rbind(ai, ci)), mi = c(rbind(bi, di)))
  group1 <- rep(c(1, 0), times = k); group <- rep(c(1/2, -1/2), times = k); study <- factor(rep(seq_len(k), each = 2L))
  const <- cbind(rep(1, 2 * k)); X.fit <- cbind(group1)
  ladder <- function(make) { for (tp in LADDER) { m <- suppressMessages(suppressWarnings(try(make(do.call(glmerControl, tctl(tp))), silent = TRUE)))
    if (!inherits(m, "try-error")) { attr(m, "tp") <- tp; return(m) } }; m }
  one <- function(m) {
    if (inherits(m, "try-error")) return('{"error":true}')
    h <- !is.null(m@optinfo$derivs$Hessian) && nrow(m@optinfo$derivs$Hessian) > length(m@theta)
    vh <- if (h) tryCatch(as.matrix(suppressWarnings(vcov(m, use.hessian = TRUE))), error = function(e) NA) else NA
    paste0('{"ll":', f(c(logLik(m))), ',"theta":', jv(getME(m, "theta")), ',"fixef":', jv(fixef(m)), ',"hess":', tolower(h), ',"tolPwrss":', f(attr(m, "tp")),
      ',"vcov":', jm(as.matrix(suppressWarnings(vcov(m)))), ',"vcov_rx":', jm(as.matrix(suppressWarnings(vcov(m, use.hessian = FALSE)))),
      ',"vcov_hess":', if (length(vh) > 1) jm(vh) else "null", '}') }
  mFE <- ladder(function(cc) glmer(dat.grp ~ -1 + X.fit + const + (1 | study), family = binomial, nAGQ = 1, control = cc))
  X.QE <- model.matrix(~ -1 + X.fit + const + study:group1)
  rQE <- glm(dat.grp ~ -1 + X.QE, family = binomial); X.QE <- X.QE[, !is.na(coef(rQE)), drop = FALSE]
  QE <- if (inherits(mFE, "try-error")) '{"error":true}' else one(ladder(function(cc) glmer(dat.grp ~ -1 + X.QE + (1 | study), family = binomial, nAGQ = 1, start = c(sqrt(VarCorr(mFE)[[1]][1])), control = cc)))
  paste0('{"FE":', one(mFE), ',"QE":', QE,
         ',"ML":', one(ladder(function(cc) glmer(dat.grp ~ -1 + X.fit + const + (group || study), family = binomial, nAGQ = 1, control = cc))), '}')
}
one <- function(id, ai, bi, ci, di) {
  ok <- !(is.na(ai) | is.na(bi) | is.na(ci) | is.na(di)); ai <- ai[ok]; bi <- bi[ok]; ci <- ci[ok]; di <- di[ok]
  cat("ALMUMRS", id, paste0('{"ai":', jv(ai), ',"bi":', jv(bi), ',"ci":', jv(ci), ',"di":', jv(di),
      ',"default":', fit(ai, bi, ci, di, FALSE), ',"tight":', fit(ai, bi, ci, di, TRUE),
      ',"direct_tight":', direct(ai, bi, ci, di), '}'), "\\n")
}
md <- function(name, cols, kind, split = NULL, suffix = NULL) {
  d <- try(get(name, envir = asNamespace("metadat")), silent = TRUE)
  if (inherits(d, "try-error")) { cat("ALMSKIP", name, "not found\\n"); return(invisible()) }
  cols <- strsplit(cols, ",")[[1]]
  if (!all(cols %in% names(d))) { cat("ALMSKIP", name, "columns:", paste(names(d), collapse = " "), "\\n"); return(invisible()) }
  parts <- if (is.null(split)) list(all = d) else split(d, d[[split]])
  for (p in names(parts)) {
    x <- parts[[p]]; a <- x[[cols[1]]]; b <- x[[cols[2]]]; c <- x[[cols[3]]]; e <- x[[cols[4]]]
    if (kind == "n") { b <- b - a; e <- e - c }
    ok <- !(is.na(a) | is.na(b) | is.na(c) | is.na(e)); used <- ok & !((a == 0 & c == 0) | (b == 0 & e == 0))
    if (sum(used) < 2) next
    id <- sub("^dat\\\\.", "", name); if (!is.null(suffix)) id <- paste0(id, "_", suffix)
    one(if (is.null(split)) id else paste0(id, "_", split, p), a, b, c, e)
  }
}`];
  for (const [id, rows] of Object.entries(APP)) {
    const col = (j) => 'c(' + rows.map((r) => (j === 1 ? r[1] - r[0] : j === 3 ? r[3] - r[2] : r[j])).join(',') + ')';
    out.push(`one("${id}", ${col(0)}, ${col(1)}, ${col(2)}, ${col(3)})`);
  }
  for (const [n, c, k, s, x] of METADAT) out.push(`md("${n}", "${c}", "${k}", ${s ? `"${s}"` : 'NULL'}${x ? `, "${x}"` : ''})`);
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv.includes('--print-r')) { process.stdout.write(program()); process.exit(0); }
const text = arg('from') ? fs.readFileSync(arg('from'), 'utf8') : execFileSync('Rscript', ['-e', program()], { encoding: 'utf8', maxBuffer: 1 << 28 });
if (!/^ALMEND\s*$/m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+) (\S+)/);
const cases = [], skipped = [];
for (const line of text.split('\n')) {
  let m = line.match(/^ALMUMRS (\S+) (.*?)\s*$/);
  if (m) {
    const c = { id: m[1], ...JSON.parse(m[2]) };
    // keep lme4's vcov matrices for the ML model only (the FE and saturated ones are large and unused by the tests)
    for (const mod of ['FE', 'QE']) if (c.direct_tight[mod]) for (const v of ['vcov', 'vcov_rx', 'vcov_hess']) delete c.direct_tight[mod][v];
    cases.push(c);
  }
  m = line.match(/^ALMSKIP (\S+) (.*?)\s*$/);
  if (m) skipped.push({ dataset: m[1], reason: m[2] });
}
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const fixture = {
  provenance: { generator: 'hub/shared/tests/_umrs_gen.mjs', R: ver[1], metafor: ver[2], lme4: ver[3], metadat: ver[4], script_md5: md5(program()),
    call: 'rma.glmm(measure = "OR", ai, bi, ci, di, model = "UM.RS")', tight: TIGHT,
    note: 'app_* rows are the page\'s synthetic fixtures (software examples, not clinical evidence); the rest are metadat datasets.' },
  cases, skipped };
fs.writeFileSync(path.join(here, 'fixtures/rare-events-umrs-reference.json'), JSON.stringify(fixture, null, 1) + '\n');
console.log('cases', cases.length, 'skipped', skipped.length);
