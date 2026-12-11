// Generates hub/shared/tests/fixtures/forest-pooling-reference.json: meta 8.3 metagen() summary rows (common effect,
// random effects, prediction interval, tau^2 with CI, I^2 and H with CI, Q test, weights) under every tau^2 estimator
// (REML, DL, PM, ML, HE, SJ, HS, EB), every random-effects interval (method.random.ci = "classic", "HK", and "HK" with
// adhoc.hakn.ci = "se", "ci", "IQWiG6") and every prediction interval (method.predict = "V", "HTS", "HK", and "HK" with
// adhoc.hakn.pi = "se"), for every dataset of the pinned limit-ma R corpus (limit-ma/validate/corpus/corpus.json) with
// k <= 200, plus the forest-plot page's example.
//   node _forest_pooling_gen.mjs --print-r [--chunk=i/n]   prints the R program (or its i-th of n parts)
//   node _forest_pooling_gen.mjs --from=a.txt,b.txt         builds the fixture from the outputs
// One metagen() call per dataset and estimator gives all five intervals and all four prediction intervals (meta
// vectorises method.random.ci / adhoc.hakn.ci and method.predict / adhoc.hakn.pi); for the page example every
// combination is also fitted by its own call (ALMONE lines), to check that vectorising changes nothing.
// tau^2 is estimated by metafor::rma.uni inside metagen(); it runs with tight control (threshold/tol 1e-12,
// maxiter 10000) so the comparison measures the method, not metafor's default stopping rule (1e-5); where that fails R
// is re-run with its defaults (fallback = 1) and, failing that, the error is recorded. meta's tau^2 CI (Q-profile;
// Jackson for DL) comes from confint.rma.uni() with its default uniroot tolerance (eps^0.25, about 1e-4), so a second,
// tight Q-profile CI (confint(rma(...), control = list(tol = 1e-12))) is recorded as the reference for the page's.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8');
const KMAX = 200, WMAX = 20; // weights are stored for k <= WMAX
const corpus = JSON.parse(corpusText).filter((d) => d.te.length <= KMAX);
const METHODS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'HS', 'EB'];
const CIS = [['classic', ''], ['HK', ''], ['HK', 'se'], ['HK', 'ci'], ['HK', 'IQWiG6']];
const PIS = [['V', ''], ['HTS', ''], ['HK', ''], ['HK', 'se']];
// forest-plot/index.html EXAMPLE (log OR).
const EXAMPLE = { id: 'page-example', te: [-0.22, -0.31, 0.04, -0.18, -0.42, -0.09], se: [0.11, 0.14, 0.19, 0.09, 0.17, 0.13] };
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
const rv = (a) => 'c(' + a.map((v) => '"' + v + '"').join(', ') + ')';
const HEAD = `suppressMessages({library(meta); library(metafor)})
f <- function(v) paste0("[", paste(ifelse(is.finite(v), sprintf("%.17g", v), "null"), collapse = ","), "]")
TIGHT <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("meta")), as.character(packageVersion("metafor")), "\\n")
CI <- ${rv(CIS.map((c) => c[0]))}; ADCI <- ${rv(CIS.map((c) => c[1]))}
PM_ <- ${rv(PIS.map((c) => c[0]))}; ADPI <- ${rv(PIS.map((c) => c[1]))}
mg <- function(te, se, m, ctl, ci = CI, adci = ADCI, pm = PM_, adpi = ADPI)
  metagen(te, se, method.tau = m, method.random.ci = ci, adhoc.hakn.ci = adci, prediction = TRUE,
          method.predict = pm, adhoc.hakn.pi = adpi, control = ctl)
js <- function(x, wt) paste0('{"est":', f(x$TE.random[1]), ',"se":', f(x$seTE.random), ',"lo":', f(x$lower.random), ',"hi":', f(x$upper.random),
  ',"stat":', f(x$statistic.random), ',"p":', f(x$pval.random), ',"df":', f(x$df.random),
  ',"pi_lo":', f(x$lower.predict), ',"pi_hi":', f(x$upper.predict), ',"pi_df":', f(x$df.predict),
  ',"tau2":', f(x$tau2), ',"tau2_lo":', f(x$lower.tau2), ',"tau2_hi":', f(x$upper.tau2), ',"tau_ci":"', x$method.tau.ci, '"',
  ',"I2":', f(x$I2), ',"I2_lo":', f(x$lower.I2), ',"I2_hi":', f(x$upper.I2), ',"H":', f(x$H), ',"H_lo":', f(x$lower.H), ',"H_hi":', f(x$upper.H),
  ',"Q":', f(x$Q), ',"Q_df":', f(x$df.Q), ',"Q_p":', f(x$pval.Q),
  ',"c_est":', f(x$TE.common), ',"c_se":', f(x$seTE.common), ',"c_lo":', f(x$lower.common), ',"c_hi":', f(x$upper.common),
  ',"c_stat":', f(x$statistic.common), ',"c_p":', f(x$pval.common),
  if (wt) paste0(',"w_common":', f(100 * x$w.common / sum(x$w.common)), ',"w_random":', f(100 * x$w.random / sum(x$w.random))) else '', '}')
# confint() searches tau^2 only up to tau2.max = max(100, 10 * tau^2-hat) and returns that limit with ub.sign ">";
# then it is re-run with tau2.max = 1e8 (uncapped) to give the Q-profile bound itself.
qp <- function(te, se, m) {
  x <- try(rma(te, sei = se, method = m, control = TIGHT), silent = TRUE)
  if (inherits(x, "try-error")) return("null")
  ci <- try(confint(x, control = list(tol = 1e-12, maxiter = 10000)), silent = TRUE)
  if (inherits(ci, "try-error")) return("null")
  r <- ci$random; s <- paste0('{"lo":', f(r["tau^2", "ci.lb"]), ',"hi":', f(r["tau^2", "ci.ub"]), ',"lb_sign":"', ci$lb.sign, '","ub_sign":"', ci$ub.sign, '"')
  if (ci$ub.sign != "" || ci$lb.sign != "") {
    u <- try(confint(x, control = list(tol = 1e-12, maxiter = 10000, tau2.max = 1e8)), silent = TRUE)
    s <- paste0(s, if (inherits(u, "try-error")) ',"uncapped":null' else paste0(',"uncapped":{"lo":', f(u$random["tau^2", "ci.lb"]), ',"hi":', f(u$random["tau^2", "ci.ub"]), ',"ub_sign":"', u$ub.sign, '"}'))
  }
  paste0(s, '}')
}
run <- function(tag, id, m, fun) {
  fb <- 0; r <- try(fun(TIGHT), silent = TRUE)
  if (inherits(r, "try-error")) { fb <- 1; r <- try(fun(list()), silent = TRUE) }
  if (inherits(r, "try-error")) cat(tag, id, m, "ERR", gsub("[\\r\\n]+", " ", as.character(r)), "\\n")
  else cat(tag, id, m, fb, r, "\\n")
}
one <- function(id, te, se) for (m in c(${METHODS.map((m) => `"${m}"`).join(',')})) {
  run("ALMFIT", id, m, function(ctl) js(mg(te, se, m, ctl), length(te) <= ${WMAX}))
  cat("ALMQP", id, m, qp(te, se, m), "\\n")
}
# The page example: each interval and each prediction interval by its own metagen() call.
sep <- function(id, te, se) for (m in c(${METHODS.map((m) => `"${m}"`).join(',')})) for (i in seq_along(CI)) for (j in seq_along(PM_))
  run("ALMONE", id, paste(m, i, j, sep = ":"), function(ctl) js(mg(te, se, m, ctl, CI[i], ADCI[i], PM_[j], ADPI[j]), TRUE))`;
function calls() {
  return [`one("${EXAMPLE.id}", ${num(EXAMPLE.te)}, ${num(EXAMPLE.se)})`, `sep("${EXAMPLE.id}", ${num(EXAMPLE.te)}, ${num(EXAMPLE.se)})`]
    .concat(corpus.map((d) => `one("${d.id}", ${num(d.te)}, ${num(d.se)})`));
}
function program() { return HEAD + '\n' + calls().join('\n') + '\ncat("ALMEND\\n")\n'; }
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv.includes('--print-r')) {
  const ch = arg('chunk');
  if (!ch) { process.stdout.write(program()); process.exit(0); }
  // Chunk i of n, balanced by k (plus a fixed cost per call).
  const [i, n] = ch.split('/').map(Number), c = calls();
  const sizes = [EXAMPLE.te.length, 400].concat(corpus.map((d) => d.te.length));
  const load = new Array(n).fill(0), part = c.map(() => 0);
  sizes.map((k, j) => [k + 20, j]).sort((a, b) => b[0] - a[0]).forEach(([w, j]) => { const b = load.indexOf(Math.min(...load)); part[j] = b; load[b] += w; });
  process.stdout.write(HEAD + '\n' + c.filter((_, j) => part[j] === i - 1).join('\n') + '\ncat("ALMEND\\n")\n');
  process.exit(0);
}
const texts = arg('from').split(',').filter(Boolean).map((f) => fs.readFileSync(f, 'utf8'));
if (!texts.length) throw Error('Pass --from=out1.txt,... (outputs of --print-r run in R).');
if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
const text = texts.join('\n');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+)/);
const cases = [], refusals = [], separate = [], qpMap = new Map();
const r13 = (o) => { if (o && typeof o === 'object' && !Array.isArray(o)) for (const k of Object.keys(o)) if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) r13(o[k]); for (const k of Object.keys(o)) { const v = o[k]; if (Array.isArray(v)) o[k] = v.map((x) => (x === null ? null : Number(x.toPrecision(13)))); else if (typeof v === 'number') o[k] = Number(v.toPrecision(13)); } return o; };
for (const line of text.split('\n')) {
  let m = line.match(/^ALMQP (\S+) (\S+) (.*?)\s*$/);
  if (m) { qpMap.set(m[1] + ' ' + m[2], JSON.parse(m[3])); continue; }
  m = line.match(/^(ALMFIT|ALMONE) (\S+) (\S+) (\S+) ?(.*?)\s*$/);
  if (!m) continue;
  if (m[1] === 'ALMONE') {
    const [method, i, j] = m[3].split(':');
    if (m[4] === 'ERR') separate.push({ id: m[2], method, ci: Number(i) - 1, pi: Number(j) - 1, error: m[5] });
    else separate.push({ id: m[2], method, ci: Number(i) - 1, pi: Number(j) - 1, fallback: Number(m[4]), ...r13(JSON.parse(m[5])) });
    continue;
  }
  if (m[4] === 'ERR') refusals.push({ id: m[2], method: m[3], error: m[5].replace(/^Error in [^:]*:\s*/, '').trim() });
  else cases.push({ id: m[2], method: m[3], fallback: Number(m[4]), ...r13(JSON.parse(m[5])) });
}
for (const c of cases.concat(refusals)) { const q = qpMap.get(c.id + ' ' + c.method); c.qp_tight = q ? r13(q) : null; }
const expected = (corpus.length + 1) * METHODS.length;
if (cases.length + refusals.length !== expected) throw Error('Expected ' + expected + ' fits, got ' + (cases.length + refusals.length) + '.');
if (separate.length !== METHODS.length * CIS.length * PIS.length) throw Error('Expected ' + METHODS.length * CIS.length * PIS.length + ' separate fits, got ' + separate.length + '.');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const fixture = {
  provenance: { generator: 'hub/shared/tests/_forest_pooling_gen.mjs', R: ver[1], meta: ver[2], metafor: ver[3],
    corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), kmax: KMAX, weights_kmax: WMAX, datasets: corpus.length + 1,
    script_md5: md5(program()), methods: METHODS,
    ci: CIS.map(([m, a]) => ({ method_random_ci: m, adhoc_hakn_ci: a })), pi: PIS.map(([m, a]) => ({ method_predict: m, adhoc_hakn_pi: a })),
    example: EXAMPLE, precision: '13 significant digits',
    control: 'metagen(control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)); R defaults where that fails (fallback = 1)',
    qp_tight: 'confint(rma(te, sei = se, method = m, control = tight), control = list(tol = 1e-12, maxiter = 10000)); where it hits its search limit (ub_sign ">"), uncapped: the same with tau2.max = 1e8' },
  cases, refusals, separate };
fs.writeFileSync(arg('out') || path.join(here, 'fixtures/forest-pooling-reference.json'), JSON.stringify(fixture) + '\n');
console.log('cases', cases.length, 'refusals', refusals.length, 'fallbacks', cases.filter((c) => c.fallback).length, 'separate', separate.length,
  'qp null', cases.filter((c) => !c.qp_tight).length);
