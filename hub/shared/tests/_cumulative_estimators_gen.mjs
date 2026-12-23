// Generates hub/shared/tests/fixtures/cumulative-estimators-reference.json: meta 8.3 metacum(metagen(...)) and
// metafor 4.8 cumul(rma(...)) under every tau^2 estimator (REML, DL, PM, ML, HE, SJ, HS, EB, EE) and both interval
// methods (meta method.random.ci = "classic" | "HK"; metafor test = "z" | "knha"), for every dataset of the pinned
// limit-ma R corpus (limit-ma/validate/corpus/corpus.json) with k <= 200, in row order, plus the page's example
// ordered by year (sortvar = year / order = year).
//   node _cumulative_estimators_gen.mjs --print-r [--chunk=i/n]   prints the R program (or its i-th of n parts)
//   node _cumulative_estimators_gen.mjs --from=a.txt,b.txt         builds the fixture from the outputs
//     [--all-steps --out=full.json]                                 every step, full precision (see below)
//   node _cumulative_estimators_gen.mjs --print-verify --fixture=full.json   R re-fits of the steps cumul() left NA
// Iterative estimators run to a tight convergence threshold (control threshold/tol 1e-12, maxiter 10000) so the
// comparison measures the method, not metafor's default stopping rule (1e-5); where that fails R is re-run with
// its defaults (fallback = 1) and, failing that, the error is recorded.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8');
const KMAX = 200, FULL = 10; // meta: metacum() itself for k <= FULL, selected steps above
const corpus = JSON.parse(corpusText).filter((d) => d.te.length <= KMAX);
const METHODS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'HS', 'EB', 'EE'];
// The page's example (cumulative-subgroup/index.html EXAMPLE), ordered by year (two studies tie in 2023).
const EXAMPLE = { id: 'page-example', te: [-0.22, -0.30, -0.18, -0.42, -0.38, -0.10, -0.48, -0.25, -0.55],
  se: [0.14, 0.12, 0.10, 0.15, 0.11, 0.08, 0.13, 0.09, 0.16], year: [2015, 2016, 2018, 2019, 2020, 2021, 2022, 2023, 2023] };
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
const HEAD = `suppressMessages({library(meta); library(metafor)})
f <- function(v) paste0("[", paste(ifelse(is.finite(v), sprintf("%.17g", v), "null"), collapse = ","), "]")
TIGHT <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("meta")), as.character(packageVersion("metafor")), "\\n")
# meta, whole run: metacum() itself (datasets with k <= ${FULL}, and the page example ordered by year).
mcum <- function(te, se, m, ci, ctl, sv) {
  if (m == "EE") { x <- metagen(te, se, common = TRUE, random = FALSE, control = ctl)
    mc <- if (is.null(sv)) metacum(x, pooled = "common") else metacum(x, pooled = "common", sortvar = sv)
  } else { x <- metagen(te, se, method.tau = m, method.random.ci = ci, common = FALSE, prediction = TRUE, control = ctl)
    mc <- if (is.null(sv)) metacum(x) else metacum(x, sortvar = sv) }
  paste0('{"steps":', f(seq_along(mc$TE)), ',"est":', f(mc$TE), ',"se":', f(mc$seTE), ',"lo":', f(mc$lower), ',"hi":', f(mc$upper), ',"p":', f(mc$pval),
    ',"tau2":', if (m == "EE") "null" else f(mc$tau2), ',"I2":', f(100 * mc$I2), ',"pi_lo":', f(mc$lower.predict), ',"pi_hi":', f(mc$upper.predict), '}')
}
# meta, selected steps of a longer run: the metagen() call metacum() makes at step s (studies 1..s),
# with method.random.ci = c("classic", "HK") so one fit gives both intervals (j = 1, 2).
msteps <- function(k) sort(unique(c(1, 2, 3, round(seq(4, k - 1, length.out = 5)), k)))
mstep <- function(te, se, m, ctl) lapply(msteps(length(te)), function(s) {
  if (m == "EE") metagen(te[1:s], se[1:s], common = TRUE, random = FALSE, control = ctl)
  else metagen(te[1:s], se[1:s], method.tau = m, method.random.ci = c("classic", "HK"), common = FALSE, prediction = TRUE, control = ctl) })
# At k = 1 meta turns HK into classic and keeps one interval, hence min(j, length(...)).
mpick <- function(fits, m, j, te) {
  g <- function(fn) sapply(fits, fn)
  if (m == "EE") paste0('{"steps":', f(msteps(length(te))), ',"est":', f(g(function(x) x$TE.common)), ',"se":', f(g(function(x) x$seTE.common)),
    ',"lo":', f(g(function(x) x$lower.common)), ',"hi":', f(g(function(x) x$upper.common)), ',"p":', f(g(function(x) x$pval.common)),
    ',"tau2":null,"I2":', f(g(function(x) 100 * x$I2)), ',"pi_lo":null,"pi_hi":null}')
  else paste0('{"steps":', f(msteps(length(te))), ',"est":', f(g(function(x) x$TE.random[1])), ',"se":', f(g(function(x) x$seTE.random[min(j, length(x$seTE.random))])),
    ',"lo":', f(g(function(x) x$lower.random[min(j, length(x$lower.random))])), ',"hi":', f(g(function(x) x$upper.random[min(j, length(x$upper.random))])), ',"p":', f(g(function(x) x$pval.random[min(j, length(x$pval.random))])),
    ',"tau2":', f(g(function(x) x$tau2)), ',"I2":', f(g(function(x) 100 * x$I2)),
    ',"pi_lo":', f(g(function(x) x$lower.predict[1])), ',"pi_hi":', f(g(function(x) x$upper.predict[1])), '}')
}
fcum <- function(te, se, m, test, ctl, ov) {
  if (!is.null(ov)) { o <- order(ov); te <- te[o]; se <- se[o] }  # cumul(res, order = ov) reorders the same way (base::order)
  r <- rma(te, sei = se, method = m, test = test, control = ctl)
  cc <- cumul(r)
  paste0('{"est":', f(cc$estimate), ',"se":', f(cc$se), ',"lo":', f(cc$ci.lb), ',"hi":', f(cc$ci.ub), ',"p":', f(cc$pval),
    ',"tau2":', if (m == "EE") "null" else f(cc$tau2), ',"I2":', f(cc$I2), ',"Q":', f(cc$Q), ',"Qp":', f(cc$Qp), '}')
}
run <- function(tag, id, m, ci, fun, fb0 = 0) {
  fb <- fb0; r <- try(fun(TIGHT), silent = TRUE)
  if (inherits(r, "try-error") && fb0 == 0) { fb <- 1; r <- try(fun(list()), silent = TRUE) }
  if (inherits(r, "try-error")) cat(tag, id, m, ci, "ERR", gsub("[\\r\\n]+", " ", as.character(r)), "\\n")
  else cat(tag, id, m, ci, fb, r, "\\n")
}
one <- function(id, te, se, sv = NULL) for (m in c(${METHODS.map((m) => `"${m}"`).join(',')})) {
  cis <- if (m == "EE") "classic" else c("classic", "HK")
  for (ci in cis) run("ALMMF", id, m, ci, function(ctl) fcum(te, se, m, if (ci == "HK") "knha" else "z", ctl, sv))
  if (!is.null(sv) || length(te) <= ${FULL}) { for (ci in cis) run("ALMMETA", id, m, ci, function(ctl) mcum(te, se, m, ci, ctl, sv)) }
  else {
    fb <- 0; fits <- try(mstep(te, se, m, TIGHT), silent = TRUE)
    if (inherits(fits, "try-error")) { fb <- 1; fits <- try(mstep(te, se, m, list()), silent = TRUE) }
    for (j in seq_along(cis)) run("ALMMETA", id, m, cis[j], function(ctl) { if (inherits(fits, "try-error")) stop(fits); mpick(fits, m, j, te) }, fb0 = fb)
  }
}`;
function calls() {
  return [`one("${EXAMPLE.id}", ${num(EXAMPLE.te)}, ${num(EXAMPLE.se)}, sv = ${num(EXAMPLE.year)})`]
    .concat(corpus.map((d) => `one("${d.id}", ${num(d.te)}, ${num(d.se)})`));
}
function program() { return HEAD + '\n' + calls().join('\n') + '\ncat("ALMEND\\n")\n'; }
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv.includes('--print-r')) {
  const ch = arg('chunk');
  if (!ch) { process.stdout.write(program()); process.exit(0); }
  // Chunk i of n: balanced by sum of k^2 (each cumulative run refits k models of growing size).
  const [i, n] = ch.split('/').map(Number), c = calls(), sizes = [EXAMPLE.te.length].concat(corpus.map((d) => d.te.length));
  const load = new Array(n).fill(0), part = c.map(() => 0);
  sizes.map((k, j) => [k * k, j]).sort((a, b) => b[0] - a[0]).forEach(([w, j]) => { const b = load.indexOf(Math.min(...load)); part[j] = b; load[b] += w; });
  process.stdout.write(HEAD + '\n' + c.filter((_, j) => part[j] === i - 1).join('\n') + '\ncat("ALMEND\\n")\n');
  process.exit(0);
}
// --print-verify --fixture=full.json: an R program re-fitting, with metafor's default control and with tight control,
// every step that cumul() left NA in an --all-steps fixture (cumul() drops a step whose rma() fails, silently), and
// with metafor's documented remedy for Fisher scoring (stepadj = 0.5). Pass its output as --verify=file.txt.
if (process.argv.includes('--print-verify')) {
  const full = JSON.parse(fs.readFileSync(arg('fixture'), 'utf8')), byId = new Map(corpus.map((d) => [d.id, d])), L = [];
  L.push('suppressMessages(library(metafor)); f <- function(v) sprintf("%.17g", v)',
    'v1 <- function(id, te, se, m, s) for (ctl in c("default", "tight", "stepadj")) { r <- try(rma(te[1:s], sei = se[1:s], method = m, control = switch(ctl, default = list(), tight = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000), stepadj = list(stepadj = 0.5, threshold = 1e-12, maxiter = 10000))), silent = TRUE)',
    '  if (inherits(r, "try-error")) cat("ALMVERIFY", id, m, s, ctl, "ERR", gsub("[\\r\\n]+", " ", as.character(r)), "\\n") else cat("ALMVERIFY", id, m, s, ctl, "OK", f(r$tau2), f(r$beta[1]), f(r$se), "\\n") }');
  const seen = new Set();
  for (const c of full.cases.filter((x) => x.pkg === 'metafor' && x.ci === 'classic')) c.est.forEach((x, i) => {
    if (x !== null || seen.has(c.id + c.method + i)) return; seen.add(c.id + c.method + i);
    const d = byId.get(c.id); L.push(`v1("${c.id}", ${num(d.te)}, ${num(d.se)}, "${c.method}", ${i + 1})`);
  });
  process.stdout.write(L.join('\n') + '\ncat("ALMEND\\n")\n'); process.exit(0);
}
const texts = arg('from').split(',').filter(Boolean).map((f) => fs.readFileSync(f, 'utf8'));
if (!texts.length) throw Error('Pass --from=out1.txt,... (outputs of --print-r run in R).');
if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
const text = texts.join('\n');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+)/);
const last = new Map();
for (const line of text.split('\n')) {
  const m = line.match(/^(ALMMETA|ALMMF) (\S+) (\S+) (\S+) (\S+) ?(.*?)\s*$/);
  if (m) last.set(m.slice(1, 5).join(' '), m);
}
const cases = [], refusals = [];
// R's verdict on the steps cumul() left NA: one entry per dataset, estimator and step, keyed by control.
const cumulNA = new Map();
for (const f of arg('verify').split(',').filter(Boolean)) for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
  const m = line.match(/^ALMVERIFY (\S+) (\S+) (\d+) (\S+) (OK|ERR) ?(.*?)\s*$/);
  if (!m) continue;
  const key = m.slice(1, 4).join(' ');
  if (!cumulNA.has(key)) cumulNA.set(key, { id: m[1], method: m[2], step: Number(m[3]) });
  const [tau2, est, se] = m[6].split(' ').map(Number);
  cumulNA.get(key)[m[4]] = m[5] === 'OK' ? { tau2, est, se } : { error: m[6].replace(/^.*?:\s+/, '') };
}
for (const m of last.values()) {
  const base = { pkg: m[1] === 'ALMMETA' ? 'meta' : 'metafor', id: m[2], method: m[3], ci: m[4] };
  if (m[5] === 'ERR') refusals.push({ ...base, error: m[6].trim() });
  else cases.push({ ...base, fallback: Number(m[5]), ...JSON.parse(m[6]) });
}
const expected = (corpus.length + 1) * (METHODS.length * 2 - 1) * 2;
if (cases.length + refusals.length !== expected) throw Error('Expected ' + expected + ' runs, got ' + (cases.length + refusals.length) + '.');
// The committed fixture keeps, per corpus run, the last step (k, the whole dataset), and every step
// of the page example, at 13 significant digits (the tests' tolerances are 1e-9 and looser), to stay small.
// --all-steps keeps every step R produced at full precision; write it elsewhere with --out=file.json and point the
// unit test at it with ALM_CUMEST_FIXTURE=file.json for the full comparison.
const allSteps = process.argv.includes('--all-steps');
const kOf = new Map([[EXAMPLE.id, EXAMPLE.te.length]].concat(corpus.map((d) => [d.id, d.te.length])));
if (!allSteps) cases.forEach((c, n) => {
  const k = kOf.get(c.id), steps = c.steps || c.est.map((_, i) => i + 1), keep = [];
  steps.forEach((s, i) => { if (c.id === EXAMPLE.id || s === k) keep.push(i); });
  const o = { ...c };
  for (const f of Object.keys(c)) if (Array.isArray(c[f]) && c[f].length === steps.length) o[f] = keep.map((i) => (c[f][i] === null ? null : Number(c[f][i].toPrecision(13))));
  o.steps = keep.map((i) => steps[i]);
  cases[n] = o;
});
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const fixture = {
  provenance: { generator: 'hub/shared/tests/_cumulative_estimators_gen.mjs', R: ver[1], meta: ver[2], metafor: ver[3],
    corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), kmax: KMAX, meta_full_k: FULL, meta_steps: 'k <= ' + FULL + ': metacum(); above: metagen() at steps 1, 2, 3, round(seq(4, k - 1, length.out = 5)), k', datasets: corpus.length + 1,
    script_md5: md5(program()), methods: METHODS, example: EXAMPLE,
    stored_steps: allSteps ? 'every step, full precision' : 'the last step (k) of every corpus run and every step of the page example, 13 significant digits',
    control: 'threshold = 1e-12, tol = 1e-12, maxiter = 10000; R defaults where that fails (fallback = 1)' },
  cases, refusals, cumul_na: [...cumulNA.values()] };
fs.writeFileSync(arg('out') || path.join(here, 'fixtures/cumulative-estimators-reference.json'), JSON.stringify(fixture) + '\n');
console.log('cumul NA steps re-fitted', cumulNA.size, 'cases', cases.length, 'refusals', refusals.length, 'fallbacks', cases.filter((c) => c.fallback).length);
