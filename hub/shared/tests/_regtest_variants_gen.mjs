// Generates hub/shared/tests/fixtures/regtest-variants-reference.json: metafor::regtest() under every model,
// predictor, tau^2 estimator and test, and metafor::ranktest() with exact = TRUE / FALSE.
//   Part A: every dataset of the pinned limit-ma R corpus (limit-ma/validate/corpus/corpus.json; te/se only, so the
//           predictors sei and vi).
//   Part B: the two-by-two configurations of the pubbias-tests corpus (pubbias-tests/validate/corpus/corpus.json),
//           read as the page reads 2x2 input (log odds ratio, 0.5 added to every cell of a study with a zero cell,
//           double-zero and all-event studies dropped) with ni = n1 + n2 (escalc's ni), for the sample-size
//           predictors ni, ninv, sqrtni and sqrtninv.
//   node _regtest_variants_gen.mjs --print-r [--part=A|B]   prints the R program (run it with Rscript or webR)
//   node _regtest_variants_gen.mjs --from=a.txt,b.txt         builds the fixture from the program output(s)
//   node _regtest_variants_gen.mjs --print-verify-r           prints the verification program for the cases where the
//                                                              reference stops (reads the fixture built by --from)
//   node _regtest_variants_gen.mjs --from=a.txt,b.txt --verify-from=v.txt   builds the final fixture
// Run here as: --print-r --maxk=200 and --print-r --mink=201 (two webR runs, 77 and 63 min), then the verify program.
// The reference ("tight") fit is regtest(rma(yi, vi, ni = ni, method = m, test = t, control = ctl), model = "rma",
// predictor = pr) with ctl = list(threshold = 1e-12, tol = 1e-12, maxiter = 100000), so the comparison measures the
// method, not metafor's default stopping rule. When that parent fit stops, the regression model itself is fitted
// as regtest() fits it (rma.uni(yi, vi, mods = cbind(1, predictor), intercept = FALSE, ...)) and marked "direct".
// regtest() with metafor's defaults (vector interface) is also run and recorded ("def") to see where R stops.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusAPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusBPath = path.join(root, 'pubbias-tests/validate/corpus/corpus.json');
const corpusAText = fs.readFileSync(corpusAPath, 'utf8'), corpusA = JSON.parse(corpusAText);
const corpusBText = fs.readFileSync(corpusBPath, 'utf8'), corpusB = JSON.parse(corpusBText);
export const METHODS = ['REML', 'FE', 'DL', 'HE', 'HS', 'HSk', 'SJ', 'ML', 'EB', 'PM'];
export const EXTRA_TESTS = ['t', 'knha', 'adhoc']; // run with REML and DL; every estimator runs with test = "z"
export const PRED_A = ['sei', 'vi'], PRED_B = ['ni', 'ninv', 'sqrtni', 'sqrtninv'];
export const RANK_EXACT_MAXK = 170; // R's exact Kendall p divides by gamma(k + 1), which overflows above k = 170
const num = (a) => 'c(' + a.map((v) => (Number.isInteger(v) ? String(v) : v.toPrecision(17))).join(',') + ')';

// The page's two-by-two reading (pubbias-tests/index.html parseBinary + binaryStudySet).
export function binaryRows(bin) {
  const out = [];
  for (const r of bin) {
    if (r.e1 + r.e2 === 0 || (r.e1 === r.n1 && r.e2 === r.n2)) continue;
    let { e1, n1, e2, n2 } = r;
    if (e1 === 0 || e2 === 0 || e1 === n1 || e2 === n2) { e1 += 0.5; n1 += 1; e2 += 0.5; n2 += 1; }
    const te = Math.log((e1 / (n1 - e1)) / (e2 / (n2 - e2)));
    const vi = 1 / e1 + 1 / (n1 - e1) + 1 / e2 + 1 / (n2 - e2);
    out.push({ yi: te, vi, ni: r.n1 + r.n2 });
  }
  return out;
}
export function inputs() {
  const A = corpusA.map((d) => ({ part: 'A', id: d.id, key: 'A:' + d.id.replace(/ /g, '_'), yi: d.te, vi: d.se.map((s) => s * s), ni: null }));
  const B = corpusB.filter((d) => d.binary && d.binary.length).map((d) => {
    const r = binaryRows(d.binary);
    return { part: 'B', id: d.id, key: 'B:' + d.id.replace(/ /g, '_'), yi: r.map((x) => x.yi), vi: r.map((x) => x.vi), ni: r.map((x) => x.ni) };
  });
  return [...A, ...B];
}

function program(part) {
  const out = [`suppressMessages(library(metafor))
f <- function(v) if (is.null(v) || length(v) == 0) "null" else sprintf("%.17g", v)
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("metafor")), "\\n")
ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 100000)
clean <- function(e) gsub("[\\r\\n\\"]+", " ", as.character(e))
js <- function(r, tau2) paste0('{"zval":', f(r$zval), ',"pval":', f(r$pval), ',"ddf":', f(if (is.na(r$ddf)) NULL else r$ddf),
  ',"est":', f(r$est), ',"ci_lb":', f(r$ci.lb), ',"ci_ub":', f(r$ci.ub), ',"tau2":', f(tau2), '}')
rt <- function(id, yi, vi, ni, pr, model, m, tt) {
  key <- paste(id, pr, model, m, tt)
  if (model == "lm") {
    r <- try(if (is.null(ni)) regtest(yi, vi, model = "lm", predictor = pr) else regtest(yi, vi, ni = ni, model = "lm", predictor = pr), silent = TRUE)
    if (inherits(r, "try-error")) cat("ALMRT", key, "tight ERR", clean(r), "\\n") else cat("ALMRT", key, "tight", js(r, NULL), "\\n")
    return(invisible())
  }
  r <- try(suppressWarnings({ fit0 <- if (is.null(ni)) rma(yi, vi, method = m, test = tt, control = ctl) else rma(yi, vi, ni = ni, method = m, test = tt, control = ctl)
    regtest(fit0, model = "rma", predictor = pr) }), silent = TRUE)
  if (!inherits(r, "try-error")) cat("ALMRT", key, "tight", js(r, r$fit$tau2), "\\n") else {
    e1 <- clean(r)
    X <- cbind(1, switch(pr, sei = sqrt(vi), vi = vi, ni = ni, ninv = 1/ni, sqrtni = sqrt(ni), sqrtninv = 1/sqrt(ni)))
    d <- try(suppressWarnings(rma.uni(yi, vi, mods = X, intercept = FALSE, method = m, test = tt, control = ctl)), silent = TRUE)
    if (inherits(d, "try-error")) cat("ALMRT", key, "tight ERR", e1, "| direct:", clean(d), "\\n") else {
      lim <- pr %in% c("sei", "vi", "ninv", "sqrtninv")
      cat("ALMRT", key, "direct", paste0('{"zval":', f(d$zval[2]), ',"pval":', f(d$pval[2]), ',"ddf":', f(if (is.na(d$ddf)) NULL else d$ddf),
        ',"est":', f(if (lim) d$beta[1] else NULL), ',"ci_lb":', f(if (lim) d$ci.lb[1] else NULL), ',"ci_ub":', f(if (lim) d$ci.ub[1] else NULL),
        ',"tau2":', f(d$tau2), ',"parent_error":"', e1, '"}'), "\\n")
    }
  }
  r <- try(suppressWarnings(if (is.null(ni)) regtest(yi, vi, model = "rma", predictor = pr, method = m, test = tt) else regtest(yi, vi, ni = ni, model = "rma", predictor = pr, method = m, test = tt)), silent = TRUE)
  if (inherits(r, "try-error")) cat("ALMRT", key, "def ERR", clean(r), "\\n") else cat("ALMRT", key, "def", js(r, r$fit$tau2), "\\n")
}
rk <- function(id, yi, vi, ex) {
  r <- try(suppressWarnings(ranktest(yi, vi, exact = ex)), silent = TRUE)
  if (inherits(r, "try-error")) cat("ALMRK", id, ex, "ERR", clean(r), "\\n") else cat("ALMRK", id, ex, paste0('{"tau":', f(r$tau), ',"pval":', f(r$pval), '}'), "\\n")
}
one <- function(id, yi, vi, ni, preds, rank) {
  for (pr in preds) {
    rt(id, yi, vi, ni, pr, "lm", "-", "-")
    for (m in c(${METHODS.map((m) => `"${m}"`).join(',')})) {
      rt(id, yi, vi, ni, pr, "rma", m, "z")
      if (m %in% c("REML", "DL")) for (tt in c(${EXTRA_TESTS.map((t) => `"${t}"`).join(',')})) rt(id, yi, vi, ni, pr, "rma", m, tt)
    }
  }
  if (rank) { if (length(yi) <= ${RANK_EXACT_MAXK}) rk(id, yi, vi, TRUE); rk(id, yi, vi, FALSE) }
}`];
  const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  const maxk = Number((process.argv.find((a) => a.startsWith('--maxk=')) || '--maxk=1e9').slice(7));
  const mink = Number((process.argv.find((a) => a.startsWith('--mink=')) || '--mink=0').slice(7));
  inputs().filter((d) => (!part || d.part === part) && (!only.length || only.includes(d.id)) && d.yi.length <= maxk && d.yi.length >= mink)
    .forEach((d) => out.push(`one("${d.key}", ${num(d.yi)}, ${num(d.vi)}, ${d.ni ? num(d.ni) : 'NULL'}, c(${(d.part === 'A' ? PRED_A : PRED_B).map((p) => `"${p}"`).join(',')}), ${d.part === 'A' ? 'TRUE' : 'FALSE'})`));
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
// Second program: re-fit, in an equivalent way, the cases where the tight reference stops, to check the app's answer.
//   "Model matrix not of full rank": rma.uni's .chkpd() needs every eigenvalue of X'X above 1e-7 (absolute), which
//   fails when the predictor values are tiny (1/ni, small vi). The slope z, p, intercept, its CI and tau^2 do not
//   change when the predictor is divided by a constant, so R fits mods = cbind(1, x / max(|x|)).
//   "Fisher scoring algorithm did not converge": an absolute threshold of 1e-12 is below the spacing of doubles
//   when tau^2 is in the thousands; R refits with threshold = 1e-9, stepadj = 0.5 (help(rma)'s remedy).
function verifyProgram(fixtureFits) {
  const byKey = new Map(inputs().map((d) => [d.key, d]));
  const out = [`suppressMessages(library(metafor))
f <- function(v) if (is.null(v) || length(v) == 0) "null" else sprintf("%.17g", v)
clean <- function(e) gsub("[\\r\\n\\"]+", " ", as.character(e))
vf <- function(key, yi, vi, ni, pr, m, tt, how) {
  x <- switch(pr, sei = sqrt(vi), vi = vi, ni = ni, ninv = 1/ni, sqrtni = sqrt(ni), sqrtninv = 1/sqrt(ni))
  ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 100000)
  if (how == "scaled") x <- x / max(abs(x)) else ctl <- list(threshold = 1e-9, tol = 1e-12, maxiter = 100000, stepadj = 0.5)
  d <- try(suppressWarnings(rma.uni(yi, vi, mods = cbind(1, x), intercept = FALSE, method = m, test = tt, control = ctl)), silent = TRUE)
  lim <- pr %in% c("sei", "vi", "ninv", "sqrtninv")
  if (inherits(d, "try-error")) cat("ALMVF", key, how, "ERR", clean(d), "\\n") else
  cat("ALMVF", key, how, paste0('{"zval":', f(d$zval[2]), ',"pval":', f(d$pval[2]), ',"ddf":', f(if (is.na(d$ddf)) NULL else d$ddf),
    ',"est":', f(if (lim) d$beta[1] else NULL), ',"ci_lb":', f(if (lim) d$ci.lb[1] else NULL), ',"ci_ub":', f(if (lim) d$ci.ub[1] else NULL), ',"tau2":', f(d$tau2), '}'), "\\n")
}`];
  for (const packed of fixtureFits) {
    // The fixture file keeps only `key` ("id predictor model method test", see pack()); the in-memory fits of --from
    // have the fields. Accept both.
    let c = packed;
    if (c.id === undefined && typeof c.key === 'string') { const [id, predictor, model, method, test] = c.key.split(' '); c = { ...c, id, predictor, model, method, test }; }
    if (c.model !== 'rma' || !c.ref || !c.ref.error) continue;
    const how = /full rank/.test(c.ref.error) ? 'scaled' : /Fisher scoring/.test(c.ref.error) ? 'stepadj' : null;
    if (!how) continue;
    const d = byKey.get(c.id);
    out.push(`vf("${[c.id, c.predictor, c.model, c.method, c.test].join(' ')}", ${num(d.yi)}, ${num(d.vi)}, ${d.ni ? num(d.ni) : 'NULL'}, "${c.predictor}", "${c.method}", "${c.test}", "${how}")`);
  }
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.argv.includes('--print-r')) { process.stdout.write(program(arg('part'))); process.exit(0); }
if (isMain && process.argv.includes('--print-verify-r')) {
  process.stdout.write(verifyProgram(JSON.parse(fs.readFileSync(path.join(here, 'fixtures/regtest-variants-reference.json'), 'utf8')).fits)); process.exit(0);
}
if (isMain) {
  if (!arg('from')) throw Error('Give --from=out1.txt[,out2.txt]: R output of --print-r.');
  const texts = arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8'));
  if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
  // Ids with spaces were printed unescaped by an earlier version of the program: map them to their keys.
  let text = texts.join('\n');
  for (const d of inputs()) if (d.key !== d.part + ':' + d.id) text = text.split(' ' + d.part + ':' + d.id + ' ').join(' ' + d.key + ' ');
  const ver = text.match(/ALMVER (\S+) (\S+)/);
  const fits = new Map(), ranks = new Map();
  for (const line of text.split('\n')) {
    let m = line.match(/^ALMRT (\S+) (\S+) (\S+) (\S+) (\S+) (tight|direct|def) (.*?)\s*$/);
    if (m) {
      const key = [m[1], m[2], m[3], m[4], m[5]].join(' ');
      const c = fits.get(key) || { id: m[1], predictor: m[2], model: m[3], method: m[4] === '-' ? null : m[4], test: m[5] === '-' ? null : m[5] };
      const kind = m[6] === 'def' ? 'def' : 'ref';
      if (m[7].startsWith('ERR')) c[kind] = { error: m[7].slice(4).trim() };
      else if (kind === 'def') c.def = { zval: JSON.parse(m[7].replace(/\bNaN\b|\bNA\b/g, 'null')).zval }; // metafor defaults: kept only to see where R stops
      else c[kind] = { ...JSON.parse(m[7].replace(/\bNaN\b|\bNA\b/g, 'null')), ...(m[6] === 'direct' ? { direct: true } : {}) };
      fits.set(key, c); continue;
    }
    m = line.match(/^ALMRK (\S+) (TRUE|FALSE) (.*?)\s*$/);
    if (m) ranks.set(m[1] + ' ' + m[2], { id: m[1], exact: m[2] === 'TRUE', ...(m[3].startsWith('ERR') ? { error: m[3].slice(4).trim() } : JSON.parse(m[3])) });
  }
  // --verify-from=v.txt: output of --print-verify-r (run on the fixture built without it).
  if (arg('verify-from')) {
    const vt = fs.readFileSync(arg('verify-from'), 'utf8');
    if (!/^ALMEND$/m.test(vt)) throw Error('The verify output is incomplete (no ALMEND line).');
    for (const line of vt.split('\n')) {
      const m = line.match(/^ALMVF (\S+) (\S+) (\S+) (\S+) (\S+) (scaled|stepadj) (.*?)\s*$/);
      if (!m) continue;
      const c = fits.get([m[1], m[2], m[3], m[4], m[5]].join(' '));
      c.verify = m[7].startsWith('ERR') ? { how: m[6], error: m[7].slice(4).trim() } : { how: m[6], ...JSON.parse(m[7].replace(/\bNaN\b|\bNA\b/g, 'null')) };
    }
  }
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const sig = (v) => (v === null || v === undefined ? null : Number(v.toPrecision(13)));
  const vec = (r) => ['zval', 'pval', 'ddf', 'est', 'ci_lb', 'ci_ub', 'tau2'].map((k) => sig(r[k]));
  const pack = (c) => {
    const o = { key: [c.id, c.predictor, c.model, c.method || '-', c.test || '-'].join(' ') };
    o.ref = c.ref.error ? { error: c.ref.error } : vec(c.ref);
    if (c.ref.direct) { o.direct = true; o.parent_error = c.ref.parent_error; }
    if (c.def && c.def.error) o.def_error = c.def.error;
    if (c.verify) o.verify = c.verify.error ? c.verify : { how: c.verify.how, ref: vec(c.verify) };
    return o;
  };
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_regtest_variants_gen.mjs', R: ver[1], metafor: ver[2],
      corpus_A: 'limit-ma/validate/corpus/corpus.json', corpus_A_md5: md5(corpusAText),
      corpus_B: 'pubbias-tests/validate/corpus/corpus.json (two-by-two configurations)', corpus_B_md5: md5(corpusBText),
      script_md5: md5(program('')), verify_script_md5: arg('verify-from') ? md5(verifyProgram([...fits.values()])) : null, methods: METHODS, extra_tests: EXTRA_TESTS, predictors_A: PRED_A, predictors_B: PRED_B,
      control: 'reference: threshold = 1e-12, tol = 1e-12, maxiter = 100000 (rma parent fit, inherited by regtest); "def": metafor defaults' },
    format: 'fits[i] = { key: "id predictor model method test", ref: [zval, pval, ddf, est, ci_lb, ci_ub, tau2] (null where regtest() gives none) or { error }, def_error?, direct?, parent_error?, verify? }; numbers to 13 significant digits',
    fits: [...fits.values()].map(pack), ranks: [...ranks.values()].map((r) => ({ ...r, ...(r.error ? {} : { tau: sig(r.tau), pval: sig(r.pval) }) })) };
  fs.writeFileSync(path.join(here, 'fixtures/regtest-variants-reference.json'), JSON.stringify(fixture) + '\n');
  console.log('fits', fixture.fits.length, 'ranks', fixture.ranks.length);
}
