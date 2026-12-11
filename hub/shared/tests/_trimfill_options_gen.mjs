// Generates hub/shared/tests/fixtures/trimfill-options-reference.json: metafor::trimfill() under every
// estimator (L0, R0, Q0), side (left, right; and metafor's own side rule) and tau^2 estimator of the model
// (REML, DL, PM, ML, HE, SJ, EB, HS, FE), and meta::trimfill() (type L and R, ma.common = TRUE; and
// ma.common = FALSE with REML) for every dataset of the pinned limit-ma R corpus
// (limit-ma/validate/corpus/corpus.json). Datasets with more than 200 studies use the non-iterative
// estimators FE, DL and HS only (rma.uni forms k x k matrices; webR is too slow for the others there).
//   node _trimfill_options_gen.mjs --print-r [--part=i/n] [--only=id,id]   prints the R program
//   node _trimfill_options_gen.mjs --from=a.txt,b.txt                     builds the fixture from its output
// Iterative estimators run to a tight convergence threshold (threshold 1e-12, maxiter 10000; PM: uniroot
// tol 1e-12) so the comparison measures the method, not rma.uni's default stopping rule (1e-5). trimfill()
// passes the model's control to the side regression and to every trimmed fit, but refits the filled data
// with rma.uni's defaults, so the reference refits the filled data (tf$yi, tf$vi) with the same tight control;
// R's own default-control estimate is kept as est_rdefault. Where the tight fit fails (Fisher scoring cannot reach an
// absolute 1e-12 when tau^2 is large), that call is redone with metafor's defaults (control = "default").
// Results of a later output file replace earlier ones for the same case (re-runs of one dataset with --only).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
export const METHODS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'EB', 'HS', 'FE'];
export const BIG_K = 200, BIG_METHODS = ['FE', 'DL', 'HS'];
export const META_METHODS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'EB', 'HS'], META_BIG = ['DL', 'HS'];
export const ESTIMATORS = ['L0', 'R0', 'Q0'];
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
const q = (a) => 'c(' + a.map((m) => `"${m}"`).join(',') + ')';
const HEAD = `suppressMessages({library(metafor); library(meta)})
f <- function(v) if (length(v) != 1L || is.na(v)) "null" else if (is.infinite(v)) (if (v > 0) '"Inf"' else '"-Inf"') else sprintf("%.17g", v)
J <- function(...) { a <- list(...); paste0("{", paste0('"', names(a), '":', sapply(a, function(z) if (is.character(z)) paste0('"', z, '"') else if (is.logical(z)) tolower(as.character(z)) else f(z)), collapse = ","), "}") }
msg <- function(r) gsub('[\\r\\n"\\\\]+', " ", as.character(attr(r, "condition")$message))
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("metafor")), as.character(packageVersion("meta")), "\\n")
tight <- function(m) if (m == "PM") list(tol = 1e-12, maxiter = 10000) else list(threshold = 1e-12, maxiter = 10000)
fitj <- function(r) paste0('"est":', f(c(r$beta)), ',"se":', f(r$se), ',"zval":', f(r$zval), ',"pval":', f(r$pval), ',"ci_lb":', f(r$ci.lb), ',"ci_ub":', f(r$ci.ub), ',"tau2":', f(r$tau2), ',"I2":', f(r$I2))
one <- function(id, yi, sei, ms, mms) {
  vi <- sei^2
  for (m in ms) {
    ctl <- "tight"
    x <- try(rma(yi, vi, method = m, control = tight(m)), silent = TRUE)
    if (inherits(x, "try-error")) { ctl <- "default"; x <- try(rma(yi, vi, method = m), silent = TRUE) }
    if (inherits(x, "try-error")) { cat("ALMTF", id, m, "ALL", "ALL", "ERR", msg(x), "\\n"); next }
    # Where Fisher scoring cannot reach the tight threshold inside trimfill (an absolute 1e-12 on a large tau^2),
    # redo that call with metafor's default control, as a user would run it.
    xd <- NULL
    dflt <- function() { if (is.null(xd)) xd <<- rma(yi, vi, method = m); xd }
    fisher <- function(r) ctl == "tight" && inherits(r, "try-error") && grepl("Fisher scoring", msg(r))
    # metafor's side rule, exactly as trimfill.rma.uni runs it (same method and control)
    side1 <- function(x) suppressWarnings(rma.uni(yi, vi, mods = sqrt(vi), method = m, control = x$control))
    c1 <- ctl
    sr <- try(side1(x), silent = TRUE)
    if (fisher(sr)) { c1 <- "default"; sr <- try(side1(dflt()), silent = TRUE) }
    if (inherits(sr, "try-error")) cat("ALMSIDE", id, m, c1, "ERR", msg(sr), "\\n")
    else cat("ALMSIDE", id, m, c1, J(side = if (sr$beta[2] < 0) "right" else "left", slope = sr$beta[2]), "\\n")
    for (e in c("L0", "R0", "Q0")) for (sd in c("auto", "left", "right")) {
      if (sd == "auto" && e != "L0") next  # the auto path once per method: the side does not depend on the estimator
      run1 <- function(x) {
        tf <- if (sd == "auto") trimfill(x, estimator = e) else trimfill(x, estimator = e, side = sd)
        r2 <- if (tf$k0 > 0) rma(tf$yi, tf$vi, method = m, control = x$control) else x
        paste0('{"fitted_side":"', tf$side, '","k0":', f(tf$k0), ',"se_k0":', f(tf$se.k0), ',"p_k0":', f(tf$p.k0), ',', fitj(r2), ',"est_rdefault":', f(c(tf$beta)), '}')
      }
      c1 <- ctl
      r <- try(run1(x), silent = TRUE)
      if (fisher(r)) { c1 <- "default"; r <- try(run1(dflt()), silent = TRUE) }
      if (inherits(r, "try-error")) cat("ALMTF", id, m, e, sd, c1, "ERR", msg(r), "\\n") else cat("ALMTF", id, m, e, sd, c1, r, "\\n")
    }
  }
  for (mt in mms) for (ty in c("L", "R")) for (mac in c(TRUE, FALSE)) {
    if (!mac && mt != "REML") next
    r <- try({
      tf <- trimfill(metagen(yi, sei, method.tau = mt, method.tau.ci = ""), type = ty, ma.common = mac)
      c2 <- "tight"
      m2 <- try(metagen(tf$TE, tf$seTE, method.tau = mt, method.tau.ci = "", control = tight(mt)), silent = TRUE)
      if (inherits(m2, "try-error")) { c2 <- "default"; m2 <- metagen(tf$TE, tf$seTE, method.tau = mt, method.tau.ci = "") }
      J(control = c2, left = tf$left, k0 = tf$k0, n_iter = tf$n.iter, est = m2$TE.random, se = m2$seTE.random, lb = m2$lower.random, ub = m2$upper.random,
        p = m2$pval.random, est_c = m2$TE.common, se_c = m2$seTE.common, lb_c = m2$lower.common, ub_c = m2$upper.common, p_c = m2$pval.common,
        tau2 = m2$tau2, I2 = m2$I2, Q = m2$Q, est_rdefault = tf$TE.random)
    }, silent = TRUE)
    cat("ALMMETA", id, mt, ty, if (mac) "common" else "random", if (inherits(r, "try-error")) paste("ERR", msg(r)) else r, "\\n")
  }
}
`;
// Stored compactly (about 1.5 MB instead of 5.7 MB): rows as arrays in the order of the *_fields lists, numbers to 13
// significant digits, zval and the CI left out (R computes them as est / se and est -/+ qnorm(0.975) se), and the fit of
// every k0 = 0 case, which is the unfilled model itself, stored once per dataset, estimator of tau^2 and control in
// "models". expand() restores the case objects; the generator checks the round trip.
export const MF_FIELDS = ['id', 'method', 'estimator', 'side', 'control', 'error', 'fitted_side', 'k0', 'se_k0', 'p_k0', 'est', 'se', 'pval', 'tau2', 'I2', 'est_rdefault'];
export const META_FIELDS = ['id', 'methodTau', 'type', 'ma', 'error', 'control', 'left', 'k0', 'n_iter', 'est', 'se', 'p', 'est_c', 'se_c', 'p_c', 'tau2', 'I2', 'Q', 'est_rdefault'];
const FIT_FIELDS = ['est', 'se', 'pval', 'tau2', 'I2'];
const r13 = (v) => (typeof v === 'number' ? Number(v.toPrecision(13)) : v === undefined ? null : v);
function compact(fx) {
  const models = {};
  const metafor = fx.metafor.map((c) => {
    if (c.k0 === 0) {
      const key = c.id + ' ' + c.method + ' ' + c.control, fit = FIT_FIELDS.map((k) => r13(c[k]));
      if (models[key] && JSON.stringify(models[key]) !== JSON.stringify(fit)) throw Error('k0 = 0 fits differ for ' + key);
      models[key] = fit;
      return MF_FIELDS.map((k) => (FIT_FIELDS.includes(k) ? null : r13(c[k])));
    }
    return MF_FIELDS.map((k) => r13(c[k]));
  });
  const out = { provenance: fx.provenance, sides: fx.sides.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, r13(v)]))),
    metafor_fields: MF_FIELDS, metafor, models, meta_fields: META_FIELDS, meta: fx.meta.map((c) => META_FIELDS.map((k) => r13(c[k]))) };
  const back = expand(JSON.parse(JSON.stringify(out)));
  fx.metafor.forEach((c, i) => { for (const k of MF_FIELDS) if ((c[k] ?? null) !== null && back.metafor[i][k] !== r13(c[k])) throw Error('round trip ' + c.id + ' ' + k); });
  return out;
}
export function expand(fx) {
  const obj = (fields, row) => Object.fromEntries(fields.map((k, i) => [k, row[i]]).filter(([, v]) => v !== null));
  const metafor = fx.metafor.map((row) => {
    const c = obj(fx.metafor_fields, row);
    if (c.k0 === 0) FIT_FIELDS.forEach((k, i) => { c[k] = fx.models[c.id + ' ' + c.method + ' ' + c.control][i]; });
    for (const k of ['se_k0', 'p_k0', ...FIT_FIELDS]) if (!c.error && c[k] === undefined) c[k] = null;
    return c;
  });
  return { provenance: fx.provenance, sides: fx.sides, metafor, meta: fx.meta.map((row) => obj(fx.meta_fields, row)) };
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
export function program(part) {
  const out = [HEAD];
  const only = arg('only').split(',').filter(Boolean);
  const [i, n] = (part || '1/1').split('/').map(Number);
  corpus.forEach((d, j) => {
    if (only.length ? !only.includes(d.id) : j % n !== i - 1) return;
    const big = d.te.length > BIG_K;
    out.push(`one("${d.id}", ${num(d.te)}, ${num(d.se)}, ${q(big ? BIG_METHODS : METHODS)}, ${q(big ? META_BIG : META_METHODS)})`);
  });
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.argv.includes('--print-r')) { process.stdout.write(program(arg('part'))); process.exit(0); }
if (isMain) {
  if (!arg('from')) throw Error('Give --from=out1.txt,out2.txt (R output of --print-r --part=i/n).');
  const texts = arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8'));
  if (!texts.every((t) => /^ALMEND\s*$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
  const text = texts.join('\n'), ver = text.match(/ALMVER (\S+) (\S+) (\S+)/);
  const tf = new Map(), side = new Map(), meta = new Map();
  for (const line of text.split('\n')) {
    let m = line.match(/^ALMTF (\S+) (\S+) (\S+) (\S+) (\S+) (.*?)\s*$/);
    if (m) { tf.set(m.slice(1, 5).join(' '), m[5] === 'ERR' ? { id: m[1], method: m[2], estimator: m[3], side: m[4], error: m[6] } : { id: m[1], method: m[2], estimator: m[3], side: m[4], control: m[5], ...(m[6].startsWith('ERR') ? { error: m[6].slice(4) } : JSON.parse(m[6])) }); continue; }
    m = line.match(/^ALMSIDE (\S+) (\S+) (\S+) (.*?)\s*$/);
    if (m) { side.set(m[1] + ' ' + m[2], { id: m[1], method: m[2], control: m[3], ...(m[4].startsWith('ERR') ? { error: m[4].slice(4) } : JSON.parse(m[4])) }); continue; }
    m = line.match(/^ALMMETA (\S+) (\S+) (\S+) (\S+) (.*?)\s*$/);
    if (m) meta.set(m.slice(1, 5).join(' '), { id: m[1], methodTau: m[2], type: m[3], ma: m[4], ...(m[5].startsWith('ERR') ? { error: m[5].slice(4) } : JSON.parse(m[5])) });
  }
  const cases = [...tf.values()];
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const expectedMetafor = corpus.reduce((s, d) => s + (d.te.length > BIG_K ? BIG_METHODS : METHODS).length * 7, 0);
  const expectedMeta = corpus.reduce((s, d) => s + (d.te.length > BIG_K ? META_BIG.length * 2 : META_METHODS.length * 2 + 2), 0);
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_trimfill_options_gen.mjs', R: ver[1], metafor: ver[2], meta: ver[3],
      corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(program('1/1')),
      methods: METHODS, big_k: BIG_K, big_methods: BIG_METHODS, meta_methods: META_METHODS, meta_big: META_BIG, estimators: ESTIMATORS,
      control: 'threshold = 1e-12, maxiter = 10000 (PM: tol = 1e-12); metafor defaults where that is not reached',
      outputs: texts.length, ...(arg('note') ? { note: arg('note') } : {}),
      expected: { metafor: expectedMetafor, side: corpus.reduce((s, d) => s + (d.te.length > BIG_K ? BIG_METHODS : METHODS).length, 0), meta: expectedMeta } },
    sides: [...side.values()], metafor: cases, meta: [...meta.values()] };
  fs.writeFileSync(path.join(here, 'fixtures/trimfill-options-reference.json'), JSON.stringify(compact(fixture)) + '\n');
  console.log('metafor', cases.length, '/', expectedMetafor, 'errors', cases.filter((c) => c.error).length,
    '| sides', side.size, '| meta', meta.size, '/', expectedMeta, 'errors', [...meta.values()].filter((c) => c.error).length);
}
