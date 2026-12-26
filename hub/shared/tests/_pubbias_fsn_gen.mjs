// Generates hub/shared/tests/fixtures/pubbias-fsn-reference.json: metafor::fsn() for every type (Rosenthal with
// Stouffer and Fisher pooling, Binomial, Orwin weighted / unweighted / with a target, Rosenberg, General with eight
// tau^2 estimators, with and without a target) on every dataset of the pinned corpus (limit-ma/validate/corpus/corpus.json).
//   node _pubbias_fsn_gen.mjs --print-r          prints the R program (run it with Rscript or webR)
//   node _pubbias_fsn_gen.mjs --from=out.txt     builds the fixture from that program's output
//   node _pubbias_fsn_gen.mjs                    runs Rscript, then builds the fixture
// fsn() fits rma() with metafor's default control and takes no control argument. "general_<m>" cases therefore run a
// copy of fsn() whose rma() carries a tight threshold (1e-12 x scale, maxiter 10000) so the comparison measures the
// method, not metafor's default stopping rule; "generaldef_<m>" cases are fsn() exactly as a user runs it.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
export const METHODS = ['EE', 'DL', 'HE', 'HS', 'SJ', 'ML', 'REML', 'PM'], TARGET_METHODS = ['REML', 'DL', 'EE'];
// Case name -> page options. "t4" marks the data-dependent target: the fixed-effect mean / 4 (printed by R as target_in).
export const CASES = {
  rosenthal: { type: 'Rosenthal' },
  rosenthal_a10: { type: 'Rosenthal', alpha: 0.1 },
  rosenthal_fisher: { type: 'Rosenthal', pool: 'fisher' },
  // .fsn.fisher() with the logs of the p-values taken by pnorm(log.p = TRUE): equal to fsn() where fsn() works, and
  // defined where a p-value underflows to 0 (|z| > 38.5) and fsn() fails. Same uniroot() call as fsn().
  rosenthal_fisher_logp: { type: 'Rosenthal', pool: 'fisher', rCode: 'fisherLog(yi, vi)' },
  binomial: { type: 'Binomial' },
  // metafor's Binomial loop calls binom.test() once per 2 added studies, each O(n): for k > 1000 that is ~1e11 operations
  // (far too slow in webR). binomial_pbinom runs the same loop with binom.test's two-sided p at 0.5 written as
  // min(1, 2 * pbinom(min(x, n - x), n, 0.5)), on every dataset, so it is checked against fsn() wherever fsn() ran.
  binomial_pbinom: { type: 'Binomial', rCode: 'binomPb(yi)' },
  orwin: { type: 'Orwin' },
  orwin_unweighted: { type: 'Orwin', weighted: false },
  orwin_target: { type: 'Orwin', target: 't4' },
  rosenberg: { type: 'Rosenberg' },
  rosenberg_a01: { type: 'Rosenberg', alpha: 0.01 },
  // General. fsn(exact = FALSE) draws rnorm(N) and rescales the draws to mean 0 at every step of its search, so a call
  // with N in the millions (maxint 1e7) takes 10 s to 2 min in webR. generalfast_* is fsn() with a tight rma() whose
  // .fsn.gen() gets the rescaled draws as exact zeros (their mean; everything else is metafor's code). The main run
  // (--big default 2e5) runs the real fsn() (general_*, generaldef_*) only where generalfast_*'s N <= 2e5, to keep it
  // short; a supplementary run with --big=1e99 --only=<the skipped datasets> runs the real fsn() on the rest, and
  // --from=main,supplement merges them, so every General case is compared with the real fsn().
  ...Object.fromEntries(METHODS.flatMap((m) => [
    ['generalfast_' + m, { type: 'General', method: m, fn: 'fsnF' }],
    ['general_' + m, { type: 'General', method: m, fn: 'fsnT', gate: 'generalfast_' + m }],
    ['generaldef_' + m, { type: 'General', method: m, fn: 'fsn', gate: 'generalfast_' + m, defaultControl: true }]])),
  ...Object.fromEntries(TARGET_METHODS.flatMap((m) => [
    ['generaltargetfast_' + m, { type: 'General', method: m, target: 't4', fn: 'fsnF' }],
    ['generaltarget_' + m, { type: 'General', method: m, target: 't4', fn: 'fsnT', gate: 'generaltargetfast_' + m }]]))
};
export const BIG = 2e5;
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
function rArgs(c) {
  const a = [];
  if (c.type !== 'Rosenthal') a.push(`type = "${c.type}"`);
  if (c.alpha) a.push(`alpha = ${c.alpha}`);
  if (c.pool) a.push(`pool = "${c.pool}"`);
  if (c.weighted === false) a.push('weighted = FALSE');
  if (c.method) a.push(`method = "${c.method}"`);
  if (c.target) a.push('target = t4');
  return a.join(', ');
}
function program(big = BIG, only = []) {
  const calls = Object.entries(CASES).map(([name, c]) => c.rCode ? `  emit(id, "${name}", function() ${c.rCode})`
    : (c.gate ? `  if (big(res[["${c.gate}"]])) skip(id, "${name}") else ` : '  ')
      + `res[["${name}"]] <- emit(id, "${name}", function() ${c.fn || 'fsn'}(yi, vi${rArgs(c) ? ', ' + rArgs(c) : ''})${c.target ? ', t4' : ''})`)
    // A one-sided p that underflows to 0 makes .fsn.fisher() -alpha everywhere: uniroot() then doubles the interval and
    // rep(0.5, fsnum) grows until R fails to allocate (or exhausts webR's memory). Recorded as an R failure instead.
    .map((line) => line.includes('"rosenthal_fisher"') ? '  if (all(pnorm(abs(yi / sqrt(vi)), lower.tail = FALSE) > 0)) ' + line.trim() + ' else cat("ALMFSN", id, "rosenthal_fisher", "ERR SKIPPED: a one-sided p-value underflows to 0, so fsn() searches until rep() cannot allocate", "\\n")' : line)
    .map((line) => line.includes('"binomial"') ? '  if (length(yi) <= 1000) ' + line.trim() + ' else cat("ALMFSN", id, "binomial", "ERR SKIPPED: k > 1000, binom.test loop too slow in R", "\\n")' : line);
  const out = [`suppressMessages(library(metafor))
f <- function(v) if (is.null(v) || length(v) == 0 || is.na(v)) "null" else if (is.infinite(v)) (if (v > 0) '"Inf"' else '"-Inf"') else sprintf("%.17g", v)
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("metafor")), "\\n")
cat("ALMQNORM", f(qnorm(0.05, lower.tail = FALSE)), f(qnorm(0.025, lower.tail = FALSE)), f(qnorm(0.005, lower.tail = FALSE)), f(qnorm(0.1, lower.tail = FALSE)), "\\n")
# fsn() with a tight-control rma(): only rma() is replaced; .fsn.gen and every other helper are metafor's own.
tight <- new.env(parent = asNamespace("metafor"))
tight$rma <- function(yi, vi, ...) { tol <- 1e-12 * max(1, diff(range(yi))^2, max(vi)); metafor::rma(yi, vi, ..., control = list(threshold = tol, tol = tol, maxiter = 10000)) }
fsnT <- metafor::fsn; environment(fsnT) <- tight
# fsnF: as fsnT, but .fsn.gen()'s rescaled draws .fsn.scale(rnorm(n), n) are exact zeros (no draws); see CASES.
fast <- new.env(parent = tight)
fast$rnorm <- function(n) numeric(n)
fast$.fsn.scale <- function(x, k) if (k == 0) x else rep(0, k)
fast$.fsn.gen <- metafor:::.fsn.gen; environment(fast$.fsn.gen) <- fast
fsnF <- metafor::fsn; environment(fsnF) <- fast
${big === BIG ? '' : `cat("ALMBIG", ${big}, "\\n")\n`}big <- function(g) is.list(g) && is.finite(g$fsnum) && g$fsnum > ${big}
skip <- function(id, case) cat("ALMFSN", id, case, "ERR SKIPPED: N > ${big}; fsn() draws rnorm(N) at every search step (hours in webR); see generalfast", "\\n")
fisherLog <- function(yi, vi, alpha = 0.05) {
  lp <- pnorm(abs(yi / sqrt(vi)), lower.tail = FALSE, log.p = TRUE); k <- length(yi)
  ff <- function(fsnum, alpha) pchisq(-2 * sum(c(lp, rep(log(0.5), fsnum))), df = 2 * (k + fsnum), lower.tail = FALSE) - alpha
  pval <- ff(0, 0)
  fsnum <- if (pval >= alpha) 0 else uniroot(ff, interval = c(0, k * 50), extendInt = "upX", tol = .Machine$double.eps^0.25, maxiter = 1000, alpha = alpha)$root
  list(fsnum = metafor:::.rnd.fsn(fsnum), pval = pval, est = NA, tau2 = NA, target = NA, est.fsn = NA, tau2.fsn = NA, pval.fsn = NA, ub.sign = "")
}
binomPb <- function(yi, alpha = 0.05) {   # metafor's Binomial branch with an O(1) p-value
  pv <- function(x, n) if (2 * x == n) 1 else min(1, 2 * pbinom(min(x, n - x), n, 0.5))
  k <- length(yi); kpos <- sum(yi > 0); pval <- pv(kpos, k); fsnum <- 0
  if (pval < alpha) { p <- pval; while (p < alpha) { fsnum <- fsnum + 2; p <- pv(kpos + fsnum / 2, k + fsnum) } }
  list(fsnum = fsnum, pval = pval, est = NA, tau2 = NA, target = NA, est.fsn = NA, tau2.fsn = NA, pval.fsn = NA, ub.sign = "")
}
emit <- function(id, case, fn, tin = NA) {
  set.seed(1)   # .fsn.gen draws rnorm(); with exact = FALSE the draws are rescaled to mean 0 and cancel up to rounding
  t0 <- proc.time()[["elapsed"]]
  r <- try(suppressWarnings(suppressMessages(fn())), silent = TRUE)
  el <- proc.time()[["elapsed"]] - t0
  if (inherits(r, "try-error")) cat("ALMFSN", id, case, "ERR", gsub("[\\r\\n]+", " ", as.character(r)), "\\n")
  else cat("ALMFSN", id, case, paste0('{"fsnum":', f(r$fsnum), ',"est":', f(r$est), ',"tau2":', f(r$tau2), ',"pval":', f(r$pval),
    ',"target":', f(r$target), ',"target_in":', f(tin), ',"est_fsn":', f(r$est.fsn), ',"tau2_fsn":', f(r$tau2.fsn),
    ',"pval_fsn":', f(r$pval.fsn), ',"ub":"', r$ub.sign, '","sec":', sprintf("%.3f", el), '}'), "\\n")
  invisible(r)
}
one <- function(id, yi, sei) {
  vi <- sei^2
  t4 <- sum(yi / vi) / sum(1 / vi) / 4
  res <- list()
${calls.join('\n')}
}`];
  // '#--CHUNK--' lets a runner evaluate (and print) one dataset at a time; R ignores it as a comment.
  corpus.filter((d) => !only.length || only.includes(d.id)).forEach((d) => out.push(`#--CHUNK--\none("${d.id}", ${num(d.te)}, ${num(d.se)})`));
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
const main = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
// --only=id,id: only those datasets. --big=N: run fsn() itself for General whenever the exact-mean copy's N <= N
// (e.g. 1e99: always), for a supplementary run on the datasets the main run skipped; --from merges it in.
const cliBig = Number(arg('big') || BIG), cliOnly = arg('only').split(',').filter(Boolean);
if (main && process.argv.includes('--print-r')) process.stdout.write(program(cliBig, cliOnly));
else if (main) {
  // --from=a.txt,b.txt: later files replace earlier results for the same dataset and case (re-runs).
  const texts = arg('from') ? arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8')) : [(() => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fsn-')), 'fsn.R'); fs.writeFileSync(f, program()); return execFileSync('Rscript', [f], { encoding: 'utf8', maxBuffer: 1 << 28 }); })()];
  if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
  const text = texts.join('\n');
  const ver = text.match(/ALMVER (\S+) (\S+)/), qn = text.match(/ALMQNORM (.*?)\s*$/m)[1].split(' ').map(Number);
  const last = new Map();
  for (const line of text.split('\n')) {
    const m = line.match(/^ALMFSN (\S+) (\S+) (.*?)\s*$/);
    if (m) last.set(m[1] + ' ' + m[2], m);
  }
  const cases = [], refusals = [];
  for (const m of last.values()) {
    if (m[3].startsWith('ERR')) refusals.push({ id: m[1], case: m[2], error: m[3].slice(4).trim() });
    else cases.push({ id: m[1], case: m[2], ...JSON.parse(m[3]) });
  }
  const want = corpus.length * Object.keys(CASES).length;
  if (cases.length + refusals.length !== want) throw Error('Expected ' + want + ' results, got ' + (cases.length + refusals.length) + '.');
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_pubbias_fsn_gen.mjs', R: ver[1], metafor: ver[2],
      corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(program()),
      supplements: texts.filter((t) => /^ALMBIG /m.test(t)).map((t) => {
        const b = Number(t.match(/^ALMBIG (\S+)/m)[1]), ids = [...new Set([...t.matchAll(/^ALMFSN (\S+)/gm)].map((m) => m[1]))];
        return { big: b, only: corpus.map((d) => d.id).filter((id) => ids.includes(id)), script_md5: md5(program(b, ids)) };
      }),
      cases: CASES, qnorm_upper: { '0.05': qn[0], '0.025': qn[1], '0.005': qn[2], '0.1': qn[3] },
      control: 'general_*: rma() control threshold = tol = 1e-12 * max(1, range(yi)^2, max(vi)), maxiter = 10000; generaldef_*: metafor defaults (fsn() as shipped)' },
    cases, refusals };
  // One result per line, so a regenerated fixture diffs line by line.
  const list = (a) => '[\n' + a.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ]';
  fs.writeFileSync(path.join(here, 'fixtures/pubbias-fsn-reference.json'), '{\n "provenance": ' + JSON.stringify(fixture.provenance, null, 1).replace(/\n/g, '\n ')
    + ',\n "cases": ' + list(cases) + ',\n "refusals": ' + list(refusals) + '\n}\n');
  console.log('cases', cases.length, 'refusals', refusals.length);
}
