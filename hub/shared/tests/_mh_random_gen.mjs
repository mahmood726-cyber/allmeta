// Generates hub/shared/tests/fixtures/mh-peto-random-reference.json: the random-effects lines of
// meta::metabin(event.e, n.e, event.c, n.c, sm, method = "MH", method.tau, method.random.ci, prediction = TRUE)
// with meta's other defaults (incr = 0.5, method.incr = "only0", allstudies = FALSE, MH.exact = FALSE,
// Q.Cochrane = TRUE for DL), for every configuration with at least two tables of the page's own pinned corpus
// (mh-peto/validate/corpus/corpus.json: real 2x2 data from 55 metadat datasets), sm in OR, RR, RD,
// every tau^2 estimator, classic z and Hartung-Knapp intervals.
//   node _mh_random_gen.mjs --print-r          prints the R program (run it with Rscript or webR)
//   node _mh_random_gen.mjs --from=out.txt     builds the fixture from that program's output
// Iterative estimators run to a tight convergence threshold (control threshold/tol 1e-12, maxiter 10000)
// so the comparison measures the method, not metafor's default stopping rule (1e-5). Where that fails,
// metabin is re-run with metafor's defaults (as a user would see); where that fails too, the case is an R refusal.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'mh-peto/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
const SM = ['OR', 'RR', 'RD'], METHODS = ['DL', 'REML', 'PM', 'ML', 'HE', 'SJ', 'HS', 'EB'];
const usable = corpus.map((c, i) => ({ c, i })).filter((x) => x.c.rows.length >= 2);
const vec = (a) => 'c(' + a.join(',') + ')';
function program() {
  const out = [`suppressMessages(library(meta))
g <- function(v) { v <- as.numeric(v); if (!length(v)) return("null"); s <- ifelse(is.na(v), "null", ifelse(is.infinite(v), ifelse(v > 0, '"Inf"', '"-Inf"'), sprintf("%.17g", v))); if (length(s) == 1) s else paste0("[", paste(s, collapse = ","), "]") }
cat("MHRVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("meta")), as.character(packageVersion("metafor")), "\\n")
cat("MHRSET", paste(c("method.tau", "method.predict", "method.I2", "incr", "method.incr", "allstudies", "MH.exact", "Q.Cochrane", "RR.Cochrane", "level", "level.ma", "level.predict", "adhoc.hakn.ci", "adhoc.hakn.pi"), sapply(c("method.tau", "method.predict", "method.I2", "incr", "method.incr", "allstudies", "MH.exact", "Q.Cochrane", "RR.Cochrane", "level", "level.ma", "level.predict", "adhoc.hakn.ci", "adhoc.hakn.pi"), function(s) paste(format(meta:::gs(s)), collapse = "|")), sep = "=", collapse = " "), "\\n")
tight <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
fit1 <- function(a, n1, c2, n2, sm, m, ctl) suppressWarnings(metabin(a, n1, c2, n2, sm = sm, method = "MH", method.tau = m, method.random.ci = c("classic", "HK"), prediction = TRUE, control = ctl))
one <- function(id, a, n1, c2, n2) for (sm in c(${SM.map((s) => `"${s}"`).join(',')})) for (m in c(${METHODS.map((s) => `"${s}"`).join(',')})) {
  ctl <- "tight"; x <- try(fit1(a, n1, c2, n2, sm, m, tight), silent = TRUE)
  if (inherits(x, "try-error")) { ctl <- "default"; x <- try(fit1(a, n1, c2, n2, sm, m, NULL), silent = TRUE) }
  if (inherits(x, "try-error")) { cat("MHR", id, sm, m, "ERR", gsub("[\\r\\n]+", " ", as.character(x)), "\\n"); next }
  cat("MHR", id, sm, m, paste0('{"control":"', ctl, '","k":', g(x$k), ',"tau2":', g(x$tau2), ',"tau":', g(x$tau), ',"Q":', g(x$Q), ',"dfQ":', g(x$df.Q), ',"pQ":', g(x$pval.Q),
    ',"I2":', g(x$I2), ',"H":', g(x$H), ',"te":', g(x$TE.random[1]), ',"se":', g(x$seTE.random), ',"lower":', g(x$lower.random), ',"upper":', g(x$upper.random),
    ',"stat":', g(x$statistic.random), ',"p":', g(x$pval.random), ',"df":', g(x$df.random), ',"pi_lower":', g(x$lower.predict), ',"pi_upper":', g(x$upper.predict),
    ',"te_common":', g(x$TE.common), ',"QCochrane":', tolower(x$Q.Cochrane), '}'), "\\n")
}`];
  const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean).map(Number);
  for (const { c, i } of usable) {
    if (only.length && !only.includes(i)) continue;
    const r = c.rows;
    out.push(`one(${i}, ${vec(r.map((x) => x.ai))}, ${vec(r.map((x) => x.ai + x.bi))}, ${vec(r.map((x) => x.ci))}, ${vec(r.map((x) => x.ci + x.di))})`);
  }
  out.push('cat("MHREND\\n")');
  return out.join('\n') + '\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv.includes('--print-r')) { process.stdout.write(program()); process.exit(0); }
if (!arg('from')) throw Error('Give --from=out.txt (the output of the --print-r program).');
const texts = arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8'));
if (!texts.every((t) => /^MHREND\s*$/m.test(t))) throw Error('An R output is incomplete (no MHREND line).');
const text = texts.join('\n');
const ver = text.match(/MHRVER (\S+) (\S+) (\S+)/), settings = (text.match(/^MHRSET (.*?)\s*$/m) || [])[1];
const last = new Map();
for (const line of text.split('\n')) {
  const m = line.match(/^MHR (\d+) (\S+) (\S+) (.*?)\s*$/);
  if (m) last.set(m.slice(1, 4).join(' '), Object.assign(m, { line }));
}
const cases = [], refusals = [];
for (const m of last.values()) {
  const line = m.line, id = corpus[Number(m[1])].id;
  if (m[4].startsWith('ERR')) refusals.push({ id, sm: m[2], method: m[3], error: m[4].slice(4).trim() });
  else {
    // tau = sqrt(tau2), df.Q = k - 1, df = [Inf, k - 1], te_common and QCochrane (true for DL only) are implied; not stored.
    const { tau, dfQ, df, te_common, QCochrane, control, ...rest } = JSON.parse(m[4]);
    if (QCochrane !== (m[3] === 'DL') || (rest.k >= 2 && dfQ !== rest.k - 1)) throw Error('Unexpected Q.Cochrane or df.Q: ' + line);
    cases.push({ id, sm: m[2], method: m[3], ...(control === 'tight' ? {} : { control }), ...rest });
  }
}
if (cases.length + refusals.length !== usable.length * SM.length * METHODS.length) throw Error('Expected ' + usable.length * SM.length * METHODS.length + ' fits, got ' + (cases.length + refusals.length) + '.');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const fixture = {
  provenance: { generator: 'hub/shared/tests/_mh_random_gen.mjs', R: ver[1], meta: ver[2], metafor: ver[3], meta_settings: settings,
    corpus: 'mh-peto/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(program()),
    call: 'metabin(event.e, n.e, event.c, n.c, sm = sm, method = "MH", method.tau = method, method.random.ci = c("classic", "HK"), prediction = TRUE, control = control)',
    sm: SM, methods: METHODS, configurations: usable.length,
    control: 'threshold = 1e-12, tol = 1e-12, maxiter = 10000; metafor defaults where that fails (case.control = "default")',
    vectors: 'se, lower, upper, stat, p are [classic, HK]' },
  cases, refusals };
fs.writeFileSync(path.join(here, 'fixtures/mh-peto-random-reference.json'), JSON.stringify(fixture) + '\n');
console.log('cases', cases.length, 'refusals', refusals.length);
