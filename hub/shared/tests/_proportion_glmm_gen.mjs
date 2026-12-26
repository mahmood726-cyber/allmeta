// Generates hub/shared/tests/fixtures/proportion-glmm-reference.json: R's binomial-normal GLMM for single
// proportions (meta::metaprop(method = "GLMM") with its defaults, and metafor::rma.glmm(measure = "PLO") with
// nAGQ = 7 and nAGQ = 1 under tight glmer control) for every configuration of the pinned proportion-ma corpus
// (proportion-ma/validate/corpus/corpus.json, 240 configurations from 62 metadat datasets) plus synthetic extremes.
// It also evaluates lme4's own deviance function (devFunOnly, tolPwrss 1e-12) at R's and at the page's estimates,
// so "which fit is the better maximum" is decided by lme4, not by the page.
//   node _proportion_glmm_gen.mjs --print-r          prints the R program (run it with Rscript or webR)
//   node _proportion_glmm_gen.mjs --from=out.txt     builds the fixture from that program's output
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
globalThis.AlmTail = require(path.join(root, 'shared/upper-tail.js'));
const G = require(path.join(root, 'proportion-ma/glmm-browser.js'));
const corpusPath = path.join(root, 'proportion-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
// md5 of the corpus file as committed (LF): a Windows checkout with core.autocrlf has CRLF line ends.
export const corpusMd5 = (text) => crypto.createHash('md5').update(String(text).replace(/\r\n/g, '\n')).digest('hex');

// Synthetic extremes: k = 2..3, zeros, all-events studies, tau^2 = 0, huge n, very rare events, large k, and
// inputs without a finite MLE.
function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function largeK(k, seed) {
  const r = lcg(seed), rows = [];
  for (let i = 0; i < k; i++) {
    const z = Math.sqrt(-2 * Math.log(r() || 1e-12)) * Math.cos(2 * Math.PI * r()), p = 1 / (1 + Math.exp(-(-1.5 + 0.8 * z)));
    const n = 20 + Math.floor(r() * 480); rows.push([Math.min(n, Math.max(0, Math.round(n * p + (r() - 0.5) * Math.sqrt(n * p)))), n]);
  }
  return rows;
}
export const SYNTHETIC = {
  'syn::k2': [[3, 50], [10, 60]],
  'syn::k2-zero': [[0, 30], [5, 40]],
  'syn::k2-identical': [[5, 50], [5, 50]],
  'syn::k3-zero-full': [[0, 15], [4, 20], [12, 12]],
  'syn::k3-small': [[1, 10], [2, 12], [0, 8]],
  'syn::k3-extreme-het': [[1, 100], [50, 100], [99, 100]],
  'syn::homogeneous': [[10, 100], [11, 100], [9, 100], [10, 100], [10, 101]],
  'syn::mostly-zero': [[0, 10], [0, 10], [0, 10], [0, 10], [0, 10], [0, 10], [0, 10], [0, 10], [1, 10], [2, 15]],
  'syn::several-full': [[10, 10], [8, 10], [5, 12], [9, 9], [20, 25]],
  'syn::huge-n': [[5000, 100000], [4800, 98000], [6100, 101000], [5200, 99000]],
  'syn::rare': [[0, 1000], [1, 1200], [0, 900], [2, 1500], [0, 1100], [1, 800]],
  'syn::large-k300': largeK(300, 20261209),
  'syn::divergent-0-and-all': [[0, 20], [20, 20]],
  'syn::all-zero': [[0, 10], [0, 20], [0, 30]],
  'syn::all-events': [[5, 5], [7, 7]],
  'syn::single': [[3, 10]]
};
export function cases() {
  return corpus.map((d) => ({ id: d.id, rows: d.rows.map((r) => ({ x: r.x, n: r.n })) }))
    .concat(Object.entries(SYNTHETIC).map(([id, a]) => ({ id, rows: a.map(([x, n]) => ({ x, n })) })));
}
const f17 = (v) => Number.isFinite(v) ? v.toPrecision(17) : 'NA';
function program() {
  const out = [`suppressMessages({library(meta); library(metafor); library(lme4)})
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("meta")), as.character(packageVersion("metafor")), as.character(packageVersion("lme4")), "\\n")
for (fn in c("set_df_predict", "calcH", "isquared")) { cat("ALMSRC meta:::", fn, "\\n", sep = ""); print(get(fn, envir = asNamespace("meta"))) }
cat("ALMSRC lme4:::optwrap\\n"); print(lme4:::optwrap)
f <- function(v) if (is.null(v) || length(v) == 0 || is.na(v[1])) "null" else sprintf("%.17g", as.numeric(v[1]))
emit <- function(id, block, l) cat("ALMG", id, block, paste0("{", paste0('"', names(l), '":', vapply(l, f, ""), collapse = ","), "}"), "\\n")
catchw <- function(expr) { w <- character(); r <- tryCatch(withCallingHandlers(expr, warning = function(c) { w <<- c(w, conditionMessage(c)); invokeRestart("muffleWarning") },
  message = function(c) { w <<- c(w, conditionMessage(c)); invokeRestart("muffleMessage") }), error = function(e) e); list(r = r, w = unique(gsub("[\\r\\n\\"]+", " ", w))) }
note <- function(id, block, x) { if (inherits(x$r, "error")) cat("ALMERR", id, block, gsub("[\\r\\n]+", " ", conditionMessage(x$r)), "\\n")
  if (length(x$w)) cat("ALMWARN", id, block, paste(x$w, collapse = " | "), "\\n") }
# Tight control first; where glmer's PIRLS cannot meet tolPwrss = 1e-12 ("Cannot fit ML model"), relax tolPwrss only
# (1e-10, then lme4's default 1e-7), keeping bobyqa with rhoend 1e-10. The level used is recorded.
ctl <- function(tp) list(glmerCtrl = list(optimizer = "bobyqa", tolPwrss = tp, optCtrl = list(maxfun = 1e5, rhoend = 1e-10)))
TP <- c(1e-12, 1e-10, 1e-7)
one <- function(id, x, n, page7, page1) {
  for (q in c(7, 1)) {
    for (tp in TP) { t <- catchw(rma.glmm(measure = "PLO", xi = x, ni = n, nAGQ = q, control = ctl(tp))); if (!inherits(t$r, "error")) break }
    note(id, paste0("tight", q), t)
    if (!inherits(t$r, "error")) { r <- t$r; emit(id, paste0("tight", q), list(mu = r$b, se = r$se, tau2 = r$tau2, ciLo = r$ci.lb, ciHi = r$ci.ub,
      QE_Wld = r$QE.Wld, QE_LRT = r$QE.LRT, I2metafor = r$I2, H2metafor = r$H2, vt = r$vt, tolPwrss = tp)) }
    for (tp in TP) { d <- catchw(glmer(cbind(x, n - x) ~ 1 + (1 | study), data = data.frame(x = x, n = n, study = factor(seq_along(x))), family = binomial,
      nAGQ = q, devFunOnly = TRUE, control = glmerControl(tolPwrss = tp))); if (!inherits(d$r, "error")) break }
    if (!inherits(d$r, "error")) { pg <- if (q == 7) page7 else page1
      ev <- function(p) tryCatch(d$r(p), error = function(e) NA)
      # SE from a Richardson-extrapolated Hessian of the same devfun (numDeriv), next to lme4's deriv12 (delta 1e-4).
      seND <- if (!inherits(t$r, "error") && sqrt(t$r$tau2) >= 1e-4) tryCatch(sqrt(2 * solve(numDeriv::hessian(d$r, c(sqrt(t$r$tau2), t$r$b)))[2, 2]), error = function(e) NA) else NA
      emit(id, paste0("dev", q), list(R = if (!inherits(t$r, "error")) ev(c(sqrt(t$r$tau2), t$r$b)) else NA, page = if (all(is.finite(pg))) ev(pg) else NA, tolPwrss = tp, seNumDeriv = seND)) }
  }
  # The Wald heterogeneity statistic of rma.glmm's saturated glm, computed directly from that glm's working weights
  # and linear predictors (sum W (eta - weighted mean)^2, which the dummy-coded Wald test equals algebraically), and
  # rma.glmm's QE.Wld with the studies in reverse order (the statistic does not depend on the order).
  g <- catchw(glm(cbind(x, n - x) ~ -1 + X, family = binomial, data = list(X = model.matrix(~ -1 + I(rep(1, length(x))) + factor(seq_along(x))))))
  rv <- catchw(rma.glmm(measure = "PLO", xi = rev(x), ni = rev(n), method = "FE"))
  if (!inherits(g$r, "error") && length(x) > 1) { W <- g$r$weights; e <- g$r$linear.predictors
    emit(id, "satglm", list(QE_Wld_exact = sum(W * (e - sum(W * e) / sum(W))^2), iter = g$r$iter, QE_Wld_reversed = if (inherits(rv$r, "error")) NA else rv$r$QE.Wld)) }
  m <- catchw(metaprop(x, n, method = "GLMM")); note(id, "metaprop", m)
  if (!inherits(m$r, "error")) { r <- m$r; emit(id, "metaprop", list(mu = r$TE.random, se = r$seTE.random, ciLo = r$lower.random, ciHi = r$upper.random,
    tau2 = r$tau2, commonMu = r$TE.common, commonSe = r$seTE.common, commonLo = r$lower.common, commonHi = r$upper.common,
    I2 = r$I2, I2Lo = r$lower.I2, I2Hi = r$upper.I2, H = r$H, HLo = r$lower.H, HHi = r$upper.H, QE_Wld = r$Q[1], QE_LRT = r$Q[2],
    QEp_Wld = r$pval.Q[1], QEp_LRT = r$pval.Q[2], piLo = r$lower.predict, piHi = r$upper.predict, k = r$k))}
}`];
  for (const c of cases()) {
    const p7 = G.fit(c.rows, { nAGQ: 7 }), p1 = G.fit(c.rows, { nAGQ: 1 });
    const pv = (p) => p.status === 'ok' ? `c(${f17(p.tau)}, ${f17(p.mu)})` : 'c(NA, NA)';
    out.push(`one("${c.id}", c(${c.rows.map((r) => r.x).join(',')}), c(${c.rows.map((r) => r.n).join(',')}), ${pv(p7)}, ${pv(p1)})`);
  }
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv.includes('--print-r')) { fs.writeFileSync(1, program()); process.exit(0); }
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const texts = arg('from').split(',').filter(Boolean).map((f) => fs.readFileSync(f, 'utf8'));
  if (!texts.length) throw Error('usage: --print-r | --from=out.txt');
  if (!texts.every((t) => /^ALMEND\s*$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
  const text = texts.join('\n').replace(/\r\n/g, '\n'), ver = text.match(/ALMVER (\S+) (\S+) (\S+) (\S+)/);
  const byId = new Map(cases().map((c) => [c.id, { id: c.id, R: {}, errors: {}, warnings: {} }]));
  // Configuration ids may contain spaces (they are printed unquoted): match the longest known id after the tag.
  const ids = [...byId.keys()].sort((a, b) => b.length - a.length);
  for (const line of text.split('\n')) {
    const tag = (line.match(/^(ALMG|ALMERR|ALMWARN) /) || [])[1];
    if (!tag) continue;
    const id = ids.find((i) => line.startsWith(tag + ' ' + i + ' '));
    const m = line.slice(tag.length + id.length + 2).match(/^(\S+) (.*?)\s*$/);
    if (tag === 'ALMG') byId.get(id).R[m[1]] = JSON.parse(m[2]);
    else byId.get(id)[tag === 'ALMERR' ? 'errors' : 'warnings'][m[1]] = m[2];
  }
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_proportion_glmm_gen.mjs', runtime: 'webR (R in WebAssembly, node)', R: ver[1], meta: ver[2], metafor: ver[3], lme4: ver[4],
      corpus: 'proportion-ma/validate/corpus/corpus.json', corpus_md5: corpusMd5(corpusText), script_md5: md5(program()),
      calls: {
        metaprop: 'meta::metaprop(x, n, method = "GLMM") -- all defaults (rma.glmm measure PLO, ML, nAGQ 7; glmer bobyqa then Nelder_Mead, tolPwrss 1e-7)',
        tight: 'metafor::rma.glmm(measure = "PLO", xi, ni, nAGQ = 7 or 1, control = list(glmerCtrl = list(optimizer = "bobyqa", tolPwrss = 1e-12, optCtrl = list(maxfun = 1e5, rhoend = 1e-10)))); tolPwrss relaxed to 1e-10, then 1e-7, only where glmer stops (recorded per case)',
        dev: 'lme4::glmer(cbind(x, n - x) ~ 1 + (1 | study), binomial, nAGQ, devFunOnly = TRUE, control = glmerControl(tolPwrss = 1e-12, relaxed as above)) evaluated at c(sqrt(tau2), mu) of the tight R fit (R) and of the page (page)'
      } },
    cases: [...byId.values()]
  };
  fs.writeFileSync(path.join(here, 'fixtures/proportion-glmm-reference.json'), JSON.stringify(fixture, null, 1) + '\n');
  console.log('cases', fixture.cases.length);
}
