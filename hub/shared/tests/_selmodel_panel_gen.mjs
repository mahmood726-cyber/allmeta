// Generates hub/shared/tests/fixtures/selmodel-panel-reference.json: metafor::selmodel(rma(yi, vi, method = "ML"), type = ...)
// over the pinned limit-ma R corpus (limit-ma/validate/corpus/corpus.json, vi = se^2), for the selection models of the
// pubbias-tests selection-model panel (pubbias-tests/selmodel-panel.js).
//   node _selmodel_panel_gen.mjs --print-r [--part=i/n]   prints the R program (run it with Rscript or webR); --part splits the cases
//   node _selmodel_panel_gen.mjs --print-r --part=i/n --skip=done.txt   the cases not yet in done.txt ("id config" lines)
//   node _selmodel_panel_gen.mjs --print-retry [--part=i/n]  R's refit (maxit = 10000) of the non-converged refusals
//   node _selmodel_panel_gen.mjs --from=a.txt,b.txt [--resumed=c.txt,...]   builds the fixture from the programs' outputs
// The committed fixture was built from webR runs (R 4.5.1): the main program in 4 parts, resumed twice (--skip), and the
// retry program, which was stopped after 28 of its 52 refits (each later refusal simply has no "retry" field).
// Each case is fitted twice:
//   "def":   selmodel() with metafor's defaults (optim BFGS, reltol 1.5e-8, integrate rel.tol 1.2e-4): what an R user sees;
//   "tight": selmodel() restarted at the "def" solution with control reltol = 1e-10, ndeps = 1e-5, maxit = 300 and
//            integrate rel.tol = 1e-9, so the comparison measures the model, not metafor's default stopping rule.
// The continuous-weight types (beta, halfnorm, negexp, logistic, power) integrate numerically in every likelihood
// evaluation, which is slow under webR; they are run on the corpus datasets with k <= KMAX_CONT studies, and instead of
// the tight restart R evaluates metafor's own log-likelihood (.selmodel.ll.cont) at the "def" solution with integrate
// rel.tol = 1e-11 ("llfix"). (The first resumable batch of the run also has the tight restart for some of them.)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
export const CONFIGS = {
  step1: { type: 'stepfun', steps: [0.025] },
  step3: { type: 'stepfun', steps: [0.025, 0.05, 0.5] },
  beta: { type: 'beta' }, halfnorm: { type: 'halfnorm' }, negexp: { type: 'negexp' }, logistic: { type: 'logistic' }, power: { type: 'power' },
};
export const KMAX_CONT = 10;
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
function cases() {
  const out = [];
  for (const d of corpus) for (const c of Object.keys(CONFIGS)) if (CONFIGS[c].type === 'stepfun' || d.te.length <= KMAX_CONT) out.push([d, c]);
  return out;
}
function header() {
  return `suppressMessages(library(metafor))
f <- function(v) { v <- as.numeric(v); if (!length(v)) return("[]"); paste0("[", paste(ifelse(is.finite(v), sprintf("%.17g", v), "null"), collapse = ","), "]") }
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("metafor")), as.character(packageVersion("numDeriv")), "\\n")
CFG <- list(${Object.entries(CONFIGS).map(([k, c]) => `${k} = list(type = "${c.type}"${c.steps ? ', steps = ' + num(c.steps) : ''})`).join(', ')})
clean <- function(x) gsub("[\\"\\\\\\\\\\r\\n]+", " ", x)
fitsel <- function(res, cfg, control) {
  args <- list(res, type = cfg$type, skiphet = TRUE); if (!is.null(cfg$steps)) args$steps <- cfg$steps; if (!missing(control)) args$control <- control
  w <- character(0)
  s <- withCallingHandlers(do.call(selmodel, args), warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") })
  list(s = s, w = w)
}
js <- function(a) { s <- a$s
  paste0('{"mu":', f(s$beta), ',"se":', f(s$se), ',"ci_lb":', f(s$ci.lb), ',"ci_ub":', f(s$ci.ub), ',"pval":', f(s$pval),
    ',"tau2":', f(s$tau2), ',"se_tau2":', f(s$se.tau2), ',"delta":', f(s$delta), ',"se_delta":', f(s$se.delta),
    ',"ci_lb_delta":', f(s$ci.lb.delta), ',"ci_ub_delta":', f(s$ci.ub.delta), ',"pval_delta":', f(s$pval.delta),
    ',"ll":', f(s$ll), ',"ll0":', f(s$ll0), ',"LRT":', f(s$LRT), ',"LRTdf":', f(s$LRTdf), ',"LRTp":', f(s$LRTp),
    ',"warn":[', if (length(a$w)) paste0('"', clean(a$w), '"', collapse = ",") else "", ']}') }
llat <- function(s, res) { k <- res$k
  metafor:::.selmodel.ll.cont(par = c(s$beta, s$tau2, s$delta), yi = c(res$yi), vi = res$vi, X = res$X, preci = rep(1, k), subset = rep(TRUE, k), k = k, pX = 1,
    pvals = s$pvals, deltas = s$deltas, delta.arg = rep(NA, s$deltas), delta.transf = FALSE, mapfun = rep(NA, s$deltas), delta.min = s$delta.min,
    delta.max = s$delta.max, decreasing = FALSE, tau2.arg = NA, tau2.transf = FALSE, tau2.max = Inf, beta.arg = NA, wi.fun = s$wi.fun, steps = s$steps,
    pgrp = s$pgrp, alternative = "greater", pval.min = s$pval.min, intCtrl = list(lower = -Inf, upper = Inf, subdivisions = 1000L, rel.tol = 1e-11),
    verbose = FALSE, digits = s$digits, dofit = TRUE)$ll }
one <- function(id, yi, vi, cfgs) {
  res <- try(suppressWarnings(rma(yi, vi, method = "ML")), silent = TRUE)
  for (nm in cfgs) {
    if (inherits(res, "try-error")) { cat("ALMSEL", id, nm, "ERR", clean(paste("rma:", as.character(res))), "\\n"); next }
    t0 <- proc.time()[3]; a <- try(fitsel(res, CFG[[nm]]), silent = TRUE)
    if (inherits(a, "try-error")) { cat("ALMSEL", id, nm, "ERR", clean(as.character(a)), "\\n"); next }
    s <- a$s
    if (CFG[[nm]]$type != "stepfun") {
      # continuous types: metafor's own log-likelihood at the "def" solution, integrated to rel.tol 1e-11
      llfix <- try(llat(s, res), silent = TRUE)
      cat("ALMSEL", id, nm, paste0('{"def":', js(a), ',"llfix":', if (inherits(llfix, "try-error")) "null" else f(llfix), ',"seconds":', f(proc.time()[3] - t0), '}'), "\\n")
      next
    }
    ctl <- list(beta.init = c(s$beta), tau2.init = max(s$tau2, 1e-8), delta.init = pmin(pmax(s$delta, s$delta.min + 1e-8), s$delta.max - 1e-8),
      reltol = 1e-10, ndeps = rep(1e-5, 2 + s$deltas), maxit = 300, intCtrl = list(rel.tol = 1e-9, subdivisions = 1000L))
    b <- try(fitsel(res, CFG[[nm]], ctl), silent = TRUE)
    tight <- if (inherits(b, "try-error")) paste0('{"error":"', clean(as.character(b)), '"}') else js(b)
    cat("ALMSEL", id, nm, paste0('{"def":', js(a), ',"tight":', tight, ',"seconds":', f(proc.time()[3] - t0), '}'), "\\n")
  }
}`;
}
// --skip=file lists "id config" pairs already in an earlier output (a run is resumable); the md5 is of the whole program.
function program(part, skip) {
  const [pi, pn] = (part || '0/1').split('/').map(Number), done = new Set(skip ? fs.readFileSync(skip, 'utf8').split('\n').map((l) => l.trim()) : []);
  const byId = new Map();
  cases().filter((c) => !done.has(c[0].id + ' ' + c[1])).forEach((c, i) => { if (i % pn !== pi) return; const k = c[0].id; if (!byId.has(k)) byId.set(k, { d: c[0], cfgs: [] }); byId.get(k).cfgs.push(c[1]); });
  const out = [header()];
  for (const { d, cfgs } of byId.values()) out.push('#--CHUNK--\n' + `one("${d.id}", ${num(d.te)}, ${num(d.se.map((s) => s * s))}, c(${cfgs.map((c) => `"${c}"`).join(',')}))`);
  out.push('#--CHUNK--\ncat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
// Second program (--print-retry [--part=i/n]): R's own answer where the default fit stopped with "did not achieve
// convergence" (optim's maxit = 100) or "Error during the optimization": refit with maxit = 10000, then the same tight restart. Also prints R's pnorm/qnorm at fixed
// points for the module's normal-distribution check.
export const RETRY = /did not achieve convergence|Error during the optimization/;
export const NORM_X = [-40, -37.5, -20, -8.3, -5.7, -1.96, -0.6744897, -1e-10, 0, 0.3, 1.2, 3.1, 6, 9, 38];
export const NORM_P = [1e-300, 1e-20, 1e-5, 0.001, 0.025, 0.05, 0.3, 0.5, 0.5000001, 0.975, 0.99999, 1 - 1e-12];
function retryProgram(refusals, part) {
  const [pi, pn] = (part || '0/1').split('/').map(Number);
  const out = [header(), `cat("ALMNORM", f(c(pnorm(${num(NORM_X)}), pnorm(${num(NORM_X)}, lower.tail = FALSE), qnorm(${num(NORM_P)}), qnorm(${num(NORM_P)}, lower.tail = FALSE))), "\\n")
retry <- function(id, yi, vi, nm) {
  res <- suppressWarnings(rma(yi, vi, method = "ML"))
  a <- try(fitsel(res, CFG[[nm]], list(maxit = 10000)), silent = TRUE)
  if (inherits(a, "try-error")) { cat("ALMRETRY", id, nm, "ERR", clean(as.character(a)), "\\n"); return(invisible()) }
  s <- a$s
  ctl <- list(beta.init = c(s$beta), tau2.init = max(s$tau2, 1e-8), delta.init = pmin(pmax(s$delta, s$delta.min + 1e-8), s$delta.max - 1e-8),
    reltol = 1e-10, ndeps = rep(1e-5, 2 + s$deltas), maxit = 10000, intCtrl = list(rel.tol = 1e-9, subdivisions = 1000L))
  b <- try(fitsel(res, CFG[[nm]], ctl), silent = TRUE)
  tight <- if (inherits(b, "try-error")) paste0('{"error":"', clean(as.character(b)), '"}') else js(b)
  cat("ALMRETRY", id, nm, paste0('{"def":', js(a), ',"tight":', tight, '}'), "\\n")
}`];
  refusals.filter((r) => RETRY.test(r.error)).forEach((r, i) => { if (i % pn !== pi) return; const d = corpus.find((x) => x.id === r.id); out.push('#--CHUNK--\n' + `retry("${d.id}", ${num(d.te)}, ${num(d.se.map((x) => x * x))}, "${r.config}")`); });
  out.push('#--CHUNK--\ncat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.argv.includes('--print-retry')) { process.stdout.write(retryProgram(JSON.parse(fs.readFileSync(path.join(here, 'fixtures/selmodel-panel-reference.json'), 'utf8')).refusals, arg('part'))); process.exit(0); }
  if (process.argv.includes('--print-r')) { process.stdout.write(program(arg('part'), arg('skip'))); process.exit(0); }
  // --from=a.txt,b.txt: complete outputs (ALMEND). --resumed=c.txt,...: earlier batches stopped part-way (their finished
  // lines are kept; the run was resumed with --skip). Later files win for the same case.
  const texts = arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8'));
  if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
  const resumed = (arg('resumed') ? arg('resumed').split(',') : []).map((f) => fs.readFileSync(f, 'utf8').split('\n')
    .filter((l) => /^ALM(VER|NORM) /.test(l) || /^ALM(SEL|RETRY) \S+ \S+ ERR /.test(l) || (/^ALM(SEL|RETRY) /.test(l) && (() => { try { JSON.parse(l.split(' ').slice(3).join(' ')); return true; } catch { return false; } })())).join('\n'));
  const text = resumed.concat(texts).join('\n'), ver = text.match(/ALMVER (\S+) (\S+) (\S+)/);
  const got = new Map();
  for (const line of text.split('\n')) { const m = line.match(/^ALMSEL (\S+) (\S+) (.*?)\s*$/); if (m) got.set(m[1] + ' ' + m[2], m); }
  const fits = [], refusals = [];
  for (const [d, c] of cases()) {
    const m = got.get(d.id + ' ' + c);
    if (!m) throw Error('Missing R result for ' + d.id + ' ' + c);
    if (m[3].startsWith('ERR')) refusals.push({ id: d.id, config: c, error: m[3].slice(4).trim() });
    else fits.push({ id: d.id, config: c, ...JSON.parse(m[3]) });
  }
  // Optional retry output (--print-retry): attach R's long-run answer to each non-converged refusal.
  for (const line of text.split('\n')) {
    const m = line.match(/^ALMRETRY (\S+) (\S+) (.*?)\s*$/); if (!m) continue;
    const r = refusals.find((x) => x.id === m[1] && x.config === m[2]);
    if (r) r.retry = m[3].startsWith('ERR') ? { error: m[3].slice(4).trim() } : JSON.parse(m[3]);
  }
  const nm = text.match(/^ALMNORM (.*?)\s*$/m);
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_selmodel_panel_gen.mjs', R: ver[1], metafor: ver[2], numDeriv: ver[3],
      corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(program()), retry_script_md5: nm ? md5(retryProgram(refusals)) : null,
      configs: CONFIGS, kmax_continuous: KMAX_CONT,
      call: 'selmodel(rma(yi, vi, method = "ML"), type = ..., steps = ...) with defaults ("def"), then restarted at that solution with control = list(reltol = 1e-10, ndeps = 1e-5, maxit = 300, intCtrl = list(rel.tol = 1e-9, subdivisions = 1000)); skiphet = TRUE in both ("tight")' },
    normal: nm ? { x: NORM_X, p: NORM_P, values: JSON.parse(nm[1]) } : null,
    fits, refusals };
  fs.writeFileSync(path.join(here, 'fixtures/selmodel-panel-reference.json'), JSON.stringify(fixture) + '\n');
  console.log('fits', fits.length, 'refusals', refusals.length);
}
