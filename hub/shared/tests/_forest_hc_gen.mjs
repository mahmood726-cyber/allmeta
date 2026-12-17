// Generates hub/shared/tests/fixtures/forest-henmi-copas-reference.json: metafor::hc() (Henmi & Copas 2010)
// for every dataset of the pinned R corpus (limit-ma/validate/corpus/corpus.json) plus a few edge inputs.
//   node _forest_hc_gen.mjs --print-r          prints the R program (run it with Rscript or webR)
//   node _forest_hc_gen.mjs --from=out.txt     builds the fixture from that program's output
//   node _forest_hc_gen.mjs                    runs Rscript, then builds the fixture
// Two R references per input:
//   "hc":      hc(rma(yi, vi, method = "DL")) with hc()'s own control defaults (uniroot tol = eps^0.25 on [0, 2],
//              integrate() at its default rel.tol = eps^0.25). The panel reproduces this, step for step.
//   "precise": the same equation (hc.rma.uni's code, copied) solved with integrate(rel.tol = 1e-12) and
//              uniroot(tol = 1e-13, extendInt = "downX"): the answer hc()'s defaults approximate, and the check
//              for inputs where hc() itself stops.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
// Edge inputs (te, se) the unit test also checks: k = 2, equal SEs, extreme heterogeneity, tiny and huge scales.
export const EDGE = [
  { id: 'edge:k2', te: [0.1, 0.5], se: [0.1, 0.2] },
  { id: 'edge:k3-homog', te: [0.1, 0.12, 0.09], se: [0.1, 0.2, 0.3] },
  { id: 'edge:equal-se-low-Q', te: [0, 0.01, 0.02], se: [0.1, 0.1, 0.1] },
  { id: 'edge:equal-se-high-Q', te: [0, 1, 2], se: [0.1, 0.1, 0.1] },
  { id: 'edge:extreme-het', te: [-5, 0, 5, 10], se: [0.01, 0.02, 0.03, 0.04] },
  { id: 'edge:tiny-scale', te: [-0.9e-6, -1.6e-6, -0.4e-6, -1.4e-6, -0.2e-6, -0.8e-6], se: [0.3e-6, 0.4e-6, 0.2e-6, 0.5e-6, 0.25e-6, 0.35e-6] },
  { id: 'edge:vi-ratio-1e12', te: [0, 5, -5], se: [1e-6, 1, 1] },
  { id: 'edge:k2-extreme-het', te: [-10, 10], se: [0.001, 0.002] },
  { id: 'edge:k50-extreme-het', te: Array.from({ length: 50 }, (_, i) => (i % 2 ? 100 : -100)), se: Array.from({ length: 50 }, (_, i) => 0.01 * (1 + i)) },
  { id: 'edge:se-1e-150', te: [0.1, 0.2, 0.3], se: [1e-150, 2e-150, 1e-150] },
  { id: 'edge:huge-scale', te: [-0.9e6, -1.6e6, -0.4e6, -1.4e6, -0.2e6, -0.8e6], se: [0.3e6, 0.4e6, 0.2e6, 0.5e6, 0.25e6, 0.35e6] },
];
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
function program() {
  const out = [`suppressMessages(library(metafor))
f <- function(v) sprintf("%.17g", v)
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("metafor")), "\\n")
# hc.rma.uni's equation (metafor 4.8-0), with the integration and root-finding tolerances as arguments.
hcx <- function(yi, vi, rel.tol, tol, ext) {
  k <- length(yi); level <- 0.05
  wi <- 1/vi; W1 <- sum(wi); W2 <- sum(wi^2)/W1; W3 <- sum(wi^3)/W1; W4 <- sum(wi^4)/W1
  beta <- sum(wi * yi)/W1; Q <- sum(wi * ((yi - beta)^2)); tau2 <- max(0, (Q - (k - 1))/(W1 - W2))
  vb <- (tau2 * W2 + 1)/W1; se <- sqrt(vb); VR <- 1 + tau2 * W2; SDR <- sqrt(VR)
  EQ <- function(r) (k - 1) + tau2 * (W1 - W2) + (tau2^2) * ((1/VR^2) * (r^2) - 1/VR) * (W3 - W2^2)
  VQ <- function(r) { rsq <- r^2; recipvr2 <- 1/VR^2
    2 * (k - 1) + 4 * tau2 * (W1 - W2) + 2 * tau2^2 * (W1 * W2 - 2 * W3 + W2^2) + 4 * tau2^2 * (recipvr2 * rsq - 1/VR) * (W3 - W2^2) +
    4 * tau2^3 * (recipvr2 * rsq - 1/VR) * (W4 - 2 * W2 * W3 + W2^3) + 2 * tau2^4 * (recipvr2 - 2 * (1/VR^3) * rsq) * (W3 - W2^2)^2 }
  scale <- function(r) VQ(r)/EQ(r); shape <- function(r) EQ(r)^2/VQ(r)
  finv <- function(f) (W1/W2 - 1) * ((f^2) - 1) + (k - 1)
  eqn <- function(x) integrate(function(r) pgamma(finv(r/x), scale = scale(SDR * r), shape = shape(SDR * r)) * dnorm(r),
    lower = x, upper = Inf, rel.tol = rel.tol, subdivisions = 1000L)$value - level/2
  t0 <- uniroot(eqn, lower = 0, upper = 2, tol = tol, maxiter = 10000, extendInt = ext)$root
  u0 <- SDR * t0
  c(beta = beta, se = se, lower = beta - u0 * se, upper = beta + u0 * se, tau2 = tau2, t0 = t0)
}
js <- function(v) paste0("{", paste0('"', names(v), '":', f(v), collapse = ","), "}")
msg <- function(e) gsub('["\\\\\\\\]', "'", gsub("[\\r\\n]+", " ", conditionMessage(e)))
one <- function(id, te, se) {
  yi <- te; vi <- se^2; w <- character(0)
  r <- tryCatch(withCallingHandlers({ h <- hc(rma(yi, vi, method = "DL"))
      c(beta = h$beta, se = h$se, lower = h$ci.lb, upper = h$ci.ub, tau2 = h$tau2, t0 = (h$ci.ub - h$beta) / h$se / sqrt(1 + h$tau2 * sum(1/vi^2) / sum(1/vi))) },
    warning = function(e) { w <<- c(w, msg(e)); invokeRestart("muffleWarning") }), error = function(e) paste("ERR", msg(e)))
  wj <- paste0('"warnings":[', if (length(w)) paste0('"', unique(w), '"', collapse = ",") else "", "]")
  if (is.character(r)) cat("ALMHC", id, paste0('{"error":"', substring(r, 5), '",', wj, "}"), "\\n")
  else cat("ALMHC", id, sub("}$", paste0(",", wj, "}"), js(r)), "\\n")
  p <- tryCatch(js(hcx(yi, vi, 1e-12, 1e-13, "downX")), error = function(e) paste0('{"error":"', msg(e), '"}'))
  cat("ALMHCP", id, p, "\\n")
}`];
  const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  corpus.concat(EDGE).filter((d) => !only.length || only.includes(d.id)).forEach((d) => { out.push(`one("${d.id}", ${num(d.te)}, ${num(d.se)})`); });
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.argv.includes('--print-r')) { process.stdout.write(program()); process.exit(0); }
if (isMain) {
  const text = arg('from') ? fs.readFileSync(arg('from'), 'utf8') : execFileSync('Rscript', ['-e', program()], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (!/^ALMEND$/m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
  const ver = text.match(/ALMVER (\S+) (\S+)/);
  const hc = new Map(), precise = new Map();
  for (const line of text.split('\n')) {
    const m = line.match(/^(ALMHCP?) (\S+) (.*?)\s*$/);
    if (m) (m[1] === 'ALMHC' ? hc : precise).set(m[2], JSON.parse(m[3]));
  }
  const ids = corpus.concat(EDGE).map((d) => d.id);
  if (!ids.every((id) => hc.has(id) && precise.has(id))) throw Error('Missing R results for ' + ids.filter((id) => !hc.has(id) || !precise.has(id)).join(', '));
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_forest_hc_gen.mjs', R: ver[1], metafor: ver[2],
      corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(program()),
      call: 'hc(rma(yi, vi, method = "DL")) with hc() control defaults; precise: same equation, integrate(rel.tol = 1e-12), uniroot(tol = 1e-13, extendInt = "downX")' },
    cases: ids.map((id) => ({ id, hc: hc.get(id), precise: precise.get(id) })) };
  fs.writeFileSync(path.join(here, 'fixtures/forest-henmi-copas-reference.json'), JSON.stringify(fixture) + '\n');
  console.log('cases', fixture.cases.length, 'hc errors', fixture.cases.filter((c) => c.hc.error).length);
}
