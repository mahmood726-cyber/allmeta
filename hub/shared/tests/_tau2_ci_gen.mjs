// Generates hub/shared/tests/fixtures/tau2-ci-reference.json: 95% confidence intervals for tau^2 by
// Q-profile (QP), Biggerstaff-Jackson (BJ), Jackson (J) and profile likelihood (PL, REML and ML), for every dataset
// of the pinned limit-ma R corpus (limit-ma/validate/corpus/corpus.json), from metafor::confint() and meta::metagen().
//   node _tau2_ci_gen.mjs --print-r [--only=id,..] [--mink=n] [--maxk=n]   prints the R program (run it with webR or Rscript)
//   node _tau2_ci_gen.mjs --from=a.txt,b.txt                           builds the fixture from that program's output
// Reference ("tight"): rma() with threshold 1e-12, maxiter 10000; confint() with tol 1e-12, maxiter 10000. confint() does not
// pass tol to uniroot() for type "genq", so BJ/J tight limits re-run confint's own GENQ branch (metafor:::.GENQ.func,
// CompQuadForm::farebrother) with uniroot(tol = 1e-12). Also recorded: what meta::metagen() itself reports (default
// controls, uniroot tol = .Machine$double.eps^0.25), its printed heterogeneity lines, and farebrother's ifault at the
// search ends. Where a QP upper bound is flagged ">" (R stops at tau2.max) the root is re-found with tau2.max = 1e8.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
// Datasets whose BJ / J limits R cannot compute in reasonable time (k > 1000): probed only.
export const PROBE = ['dat.mccurdy2020::001', 'dat.moura2021::001'];
const R_LIB = String.raw`suppressMessages({library(meta); library(metafor); library(CompQuadForm)})
options(width = 80)
f <- function(v) if (is.null(v) || length(v) == 0 || is.na(v[1])) "null" else sprintf("%.17g", v[1])
js <- function(s) paste0('"', gsub("\n", "\\n", gsub('"', '\\"', gsub("\\", "\\\\", s, fixed = TRUE), fixed = TRUE), fixed = TRUE), '"')
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("meta")), as.character(packageVersion("metafor")), as.character(packageVersion("CompQuadForm")), "\n")
ctl <- list(threshold = 1e-12, maxiter = 10000)
cci <- list(tol = 1e-12, maxiter = 10000)
cirow <- function(ci, tau2) paste0('{"tau2":', f(tau2), ',"lb":', f(ci$random["tau^2", "ci.lb"]), ',"ub":', f(ci$random["tau^2", "ci.ub"]),
  ',"lbs":"', ci$lb.sign, '","ubs":"', ci$ub.sign, '","null":', tolower(ci$ci.null),
  ',"I2lb":', f(ci$random["I^2(%)", "ci.lb"]), ',"I2ub":', f(ci$random["I^2(%)", "ci.ub"]),
  ',"H2lb":', f(ci$random["H^2", "ci.lb"]), ',"H2ub":', f(ci$random["H^2", "ci.ub"]), '}')
genq_tight <- function(x, level = 0.05) {
  k <- x$k; p <- x$p; vi <- x$vi; Y <- cbind(x$yi); X <- x$X
  A <- diag(x$weights, nrow = k, ncol = k)
  stXAX <- metafor:::.invcalc(X = X, W = A, k = k)
  P <- A - A %*% X %*% stXAX %*% t(X) %*% A
  Q <- crossprod(Y, P) %*% Y
  G <- function(t, lev, low) metafor:::.GENQ.func(t, P = P, vi = vi, Q = Q, level = lev, k = k, p = p, getlower = low)
  ifa <- function(t) { S <- diag(sqrt(vi + t), nrow = k, ncol = k)
    lam <- Re(eigen(S %*% P %*% S, symmetric = TRUE, only.values = TRUE)$values); farebrother(Q, lam[seq_len(k - p)])$ifault }
  tmin <- min(0, x$tau2); tmax <- max(100, 10 * x$tau2, 10 * tmin)
  lb <- ub <- NA; lbs <- ubs <- ""
  Gmax <- G(tmax, 0, TRUE); Gmin <- G(tmin, 0, TRUE)
  if (Gmin > 1 - level / 2) { lb <- ub <- tmin; lbs <- ubs <- "<" } else if (Gmax < 1 - level / 2) { ub <- tmax; ubs <- ">" } else {
    r <- try(uniroot(G, c(tmin, tmax), lev = level / 2, low = FALSE, tol = 1e-12, maxiter = 10000)$root, silent = TRUE)
    if (!inherits(r, "try-error")) ub <- r }
  if (Gmax < level / 2) { lb <- ub <- tmax; lbs <- ubs <- ">" } else if (Gmin > level / 2) { lb <- tmin; if (tmin > 0) lbs <- "<" } else {
    r <- try(uniroot(G, c(tmin, tmax), lev = level / 2, low = TRUE, tol = 1e-12, maxiter = 10000)$root, silent = TRUE)
    if (!inherits(r, "try-error")) lb <- r }
  paste0('{"tau2":', f(x$tau2), ',"lb":', f(lb), ',"ub":', f(ub), ',"lbs":"', lbs, '","ubs":"', ubs, '","Gmin":', f(Gmin), ',"Gmax":', f(Gmax),
    ',"ifmin":', ifa(tmin), ',"ifmax":', ifa(tmax), ',"iflb":', if (is.na(lb)) "null" else ifa(lb), ',"ifub":', if (is.na(ub)) "null" else ifa(ub), '}')
}
fit <- function(te, vi, m) { x <- try(rma(te, vi, method = m, control = ctl), silent = TRUE)
  if (inherits(x, "try-error")) { x <- rma(te, vi, method = m); attr(x, "loose") <- TRUE }; x }
emit <- function(id, what, expr) { r <- try(expr, silent = TRUE)
  if (inherits(r, "try-error")) cat("ALMCI", id, what, "ERR", gsub("[\r\n]+", " ", as.character(r)), "\n") else cat("ALMCI", id, what, r, "\n") }
metarow <- function(te, se, m) { r <- metagen(te, se, method.tau = "REML", method.tau.ci = m)
  out <- capture.output(print(r)); i <- grep("^Quantifying heterogeneity", out)
  het <- out[(i + 1):(i + 2)]; if (!grepl("^ I\\^2", het[2])) het <- het[1]
  paste0('{"ci":"', r$method.tau.ci, '","tau2":', f(r$tau2), ',"lb":', f(r$lower.tau2), ',"ub":', f(r$upper.tau2), ',"lbs":"', r$sign.lower.tau, '","ubs":"', r$sign.upper.tau,
    '","taulb":', f(r$lower.tau), ',"tauub":', f(r$upper.tau), ',"I2":', f(r$I2), ',"I2lb":', f(r$lower.I2), ',"I2ub":', f(r$upper.I2),
    ',"H":', f(r$H), ',"Hlb":', f(r$lower.H), ',"Hub":', f(r$upper.H), ',"Q":', f(r$Q), ',"print":', js(paste(het, collapse = "\n")), '}') }
one <- function(id, te, se) {
  vi <- se^2
  emit(id, "QP", { x <- fit(te, vi, "REML"); ci <- confint(x, type = "QP", control = cci); s <- cirow(ci, x$tau2)
    if (ci$ub.sign == ">" || ci$lb.sign == ">") { c2 <- confint(x, type = "QP", control = c(cci, list(tau2.max = 1e8))); s <- paste0(s, ',"open":', cirow(c2, x$tau2)) }
    paste0('{"m":', s, ',"loose":', tolower(!is.null(attr(x, "loose"))), '}') })
  for (w in c("BJ", "J")) emit(id, w, { g <- rma(te, vi, weights = if (w == "BJ") 1 / vi else 1 / se, method = "GENQ")
    paste0('{"default":', cirow(confint(g), g$tau2), ',"tight":', genq_tight(g), '}') })
  for (m in c("REML", "ML")) emit(id, paste0("PL-", m), { x <- fit(te, vi, m)
    paste0('{"m":', cirow(confint(x, type = "PL", control = cci), x$tau2), ',"loose":', tolower(!is.null(attr(x, "loose"))), '}') })
  for (m in c("QP", "BJ", "J")) emit(id, paste0("meta-", m), metarow(te, se, m))
}
# Very large k: BJ / J confint() is not run (one farebrother() call can take minutes); instead farebrother() is probed
# at a few tau^2 values to record what it returns there (ifault, Qq, seconds).
probe <- function(id, te, se) {
  vi <- se^2
  emit(id, "QP", { x <- fit(te, vi, "REML"); paste0('{"m":', cirow(confint(x, type = "QP", control = cci), x$tau2), ',"loose":', tolower(!is.null(attr(x, "loose"))), '}') })
  for (m in c("REML", "ML")) emit(id, paste0("PL-", m), { x <- fit(te, vi, m)
    paste0('{"m":', cirow(confint(x, type = "PL", control = cci), x$tau2), ',"loose":', tolower(!is.null(attr(x, "loose"))), '}') })
  emit(id, "meta-QP", metarow(te, se, "QP"))
  for (w in c("BJ", "J")) emit(id, w, { g <- rma(te, vi, weights = if (w == "BJ") 1 / vi else 1 / se, method = "GENQ")
    k <- g$k; A <- diag(g$weights); P <- A - (g$weights %o% g$weights) / sum(g$weights); Q <- c(crossprod(te, P) %*% te)
    pr <- sapply(c(0, 1e-4, 1e-3, 1e-2, max(100, 10 * g$tau2)), function(t) { t0 <- proc.time()[3]
      S <- diag(sqrt(vi + t)); lam <- eigen(S %*% P %*% S, symmetric = TRUE, only.values = TRUE)$values
      fb <- farebrother(Q, lam[seq_len(k - 1)])
      paste0('{"t":', f(t), ',"ifault":', fb$ifault, ',"Qq":', f(fb$Qq), ',"secs":', f(proc.time()[3] - t0), '}') })
    paste0('{"probe":[', paste(pr, collapse = ","), '],"tau2":', f(g$tau2), '}') })
  emit(id, "meta-BJ", '{"skipped":true}'); emit(id, "meta-J", '{"skipped":true}'); emit(id, "PROBE", "true")
}`;
function program() {
  const only = arg('only').split(',').filter(Boolean), mink = Number(arg('mink') || 0), maxk = Number(arg('maxk') || Infinity);
  const out = [R_LIB];
  corpus.filter((d) => (!only.length || only.includes(d.id)) && d.te.length >= mink && d.te.length <= maxk)
    .forEach((d) => out.push(`${PROBE.includes(d.id) ? 'probe' : 'one'}("${d.id}", ${num(d.te)}, ${num(d.se)})\n#--CHUNK--`));
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
if (process.argv.includes('--print-r')) { process.stdout.write(program()); process.exit(0); }
const texts = arg('from').split(',').filter(Boolean).map((f) => fs.readFileSync(f, 'utf8'));
if (!texts.length) throw Error('Give --from=out.txt (R output of --print-r).');
if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
const text = texts.join('\n');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+) (\S+)/);
const WHAT = ['QP', 'BJ', 'J', 'PL-REML', 'PL-ML', 'meta-QP', 'meta-BJ', 'meta-J'];
const byId = new Map();
for (const line of text.split('\n')) {
  const m = line.match(/^ALMCI (\S+) (\S+) (.*?)\s*$/);
  if (!m) continue;
  if (!byId.has(m[1])) byId.set(m[1], { id: m[1] });
  byId.get(m[1])[m[2]] = m[3].startsWith('ERR') ? { error: m[3].slice(4).trim() } : JSON.parse(m[3]);
}
const cases = corpus.filter((d) => byId.has(d.id)).map((d) => byId.get(d.id));
if (cases.length !== corpus.length) throw Error('Expected ' + corpus.length + ' datasets, got ' + cases.length + '.');
for (const c of cases) for (const w of WHAT) if (!c[w]) throw Error(c.id + ' lacks ' + w);
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const fixture = {
  provenance: { generator: 'hub/shared/tests/_tau2_ci_gen.mjs', R: ver[1], meta: ver[2], metafor: ver[3], CompQuadForm: ver[4],
    corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(R_LIB), level: 0.95,
    control: 'rma threshold 1e-12 maxiter 10000 (metafor defaults where not reached: loose=true); confint tol 1e-12 maxiter 10000; BJ/J tight = confint GENQ branch with uniroot tol 1e-12; meta-* = metagen(method.tau = "REML") defaults' },
  cases };
fs.writeFileSync(path.join(here, 'fixtures/tau2-ci-reference.json'), JSON.stringify(fixture) + '\n');
console.log('datasets', cases.length, 'errors', cases.reduce((n, c) => n + WHAT.filter((w) => c[w].error).length, 0));
