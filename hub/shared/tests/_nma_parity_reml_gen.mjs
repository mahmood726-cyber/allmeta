// Ground truth for the REML/ML part of the NMA parity tests (b4-nma-reml-ml-parity.test.mjs).
//
// Uses the contrasts already stored in _nma_parity_fixture.json (the 13 datasets shipped with netmeta, built
// with pairwise()), so the two fixtures share their inputs exactly. For each dataset it fits
//   netmeta(TE, seTE, treat1, treat2, studlab, sm = <dataset sm>, method.tau = "REML" | "ML",
//           prediction = TRUE)   (normal "classic" random-effects CIs; see the note below on t-dist)
// with reference.group = the first treatment (the page's default), and stores tau^2, the random-effects league
// table (estimate, SE, CI, p), prediction intervals and random P-scores (netrank, small values desirable and
// undesirable), 17 significant digits. Two likelihoods per method:
//   "netmeta": netmeta's own REML/ML (if netmeta stops, e.g. Baker2009 REML, whose per-comparison REML in
//              rma.uni does not converge, its network tau^2 step is run by hand with rma.mv as in netmeta's
//              source and the league comes from netmeta(tau.preset = sqrt(tau^2)); "via" records which);
//   "exact":   the same rma.mv model with each multi-arm study's full sampling covariance, then
//              netmeta(tau.preset).
//
//   node hub/shared/tests/_nma_parity_reml_gen.mjs              # runs Rscript, writes _nma_parity_reml_fixture.json
//   node hub/shared/tests/_nma_parity_reml_gen.mjs --print-r    # prints the R program instead (e.g. to run in webR)
//   node hub/shared/tests/_nma_parity_reml_gen.mjs --from=out.txt  # builds the fixture from that program's output
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const here = (f) => new URL('./' + f, import.meta.url);
const SRC = JSON.parse(readFileSync(here('_nma_parity_fixture.json'), 'utf-8'));
const q = (s) => JSON.stringify(String(s));
const num = (x) => x.toPrecision(17);

function program() {
  const lines = String.raw`suppressMessages({ library(metafor); library(netmeta) })
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
vec <- function(x) paste0("[", paste(num(as.numeric(x)), collapse = ","), "]")
mat <- function(M, tr) vec(t(M[tr, tr]))
cat("ALMVERSION|", as.character(getRversion()), "|", as.character(packageVersion("netmeta")), "|", as.character(packageVersion("meta")), "|", as.character(packageVersion("metafor")), "\n", sep = "")
# netmeta's own REML/ML step (netmeta 3.x source, contrast input): per study keep the contrasts against
# the reference group when the study has it, else against its last sorted treatment; V = diag(seTE^2)
# (exact = FALSE) or each study's full sampling covariance of those contrasts (exact = TRUE).
handtau <- function(p, ref, method, exact) {
  d <- p[order(p$studlab, p$treat1, p$treat2), ]; keep <- logical(0); wo <- logical(0)
  for (s in unique(d$studlab)) {
    di <- d[d$studlab == s, ]; tr <- unique(sort(c(di$treat1, di$treat2)))
    r <- if (ref %in% tr) ref else rev(tr)[1]
    keep <- c(keep, !(di$treat1 != r & di$treat2 != r)); wo <- c(wo, di$treat1 == r)
  }
  full <- d; d <- d[keep, ]; wo <- wo[keep]
  d$TE[wo] <- -d$TE[wo]; t2 <- d$treat2; d$treat2[wo] <- d$treat1[wo]; d$treat1[wo] <- t2[wo]
  V <- diag(d$seTE^2, nrow(d))
  if (exact) for (ix in split(seq_len(nrow(d)), d$studlab)) for (i in ix) for (j in ix) if (i != j) {
    a <- d$treat1[i]; b <- d$treat1[j]; s <- d$studlab[i]
    vab <- full$seTE[full$studlab == s & ((full$treat1 == a & full$treat2 == b) | (full$treat1 == b & full$treat2 == a))]^2
    V[i, j] <- (d$seTE[i]^2 + d$seTE[j]^2 - vab) / 2
  }
  X <- contrmat(d[, c("treat1", "treat2")], grp1 = "treat1", grp2 = "treat2", append = FALSE); X <- X[, -ncol(X), drop = FALSE]
  dd <- data.frame(TE = d$TE, cmp = paste(d$treat1, d$treat2), studlab = d$studlab)
  m <- rma.mv(TE, V, mods = X, intercept = FALSE, random = ~ factor(cmp) | studlab, rho = 0.5, method = method, data = dd)
  m$tau2
}
emit <- function(name, method, lik, ci, f, via) {
  tr <- f$trts; pd <- netrank(f, small.values = "desirable"); pu <- netrank(f, small.values = "undesirable")
  pr <- if (is.matrix(f$lower.predict)) paste0(",\"lower_predict\":", mat(f$lower.predict, tr), ",\"upper_predict\":", mat(f$upper.predict, tr)) else ""
  cat("ALMFIT|", name, "|", method, "|", lik, "|", ci, "|{\"ok\":true,\"via\":\"", via, "\",\"trts\":[", paste0("\"", tr, "\"", collapse = ","), "]",
    ",\"tau2\":", num(f$tau^2), ",\"Q\":", num(f$Q), ",\"df_Q\":", num(f$df.Q),
    ",\"TE_random\":", mat(f$TE.random, tr), ",\"seTE_random\":", mat(f$seTE.random, tr),
    ",\"lower_random\":", mat(f$lower.random, tr), ",\"upper_random\":", mat(f$upper.random, tr),
    ",\"pval_random\":", mat(f$pval.random, tr), pr,
    ",\"pscore_desirable\":", vec(pd$ranking.random[tr]), ",\"pscore_undesirable\":", vec(pu$ranking.random[tr]), "}\n", sep = "")
}
nm <- function(p, sm, ci, ref, ...) suppressWarnings(netmeta(TE, seTE, treat1, treat2, studlab, data = p, sm = sm, common = TRUE,
  random = TRUE, prediction = TRUE, method.random.ci = ci, reference.group = ref, ...))
fitone <- function(name, p, sm, method, ci) {
  r <- try(fitone0(name, p, sm, method, ci), silent = TRUE)
  if (inherits(r, "try-error")) for (lik in c("netmeta", "exact")) cat("ALMFIT|", name, "|", method, "|", lik, "|", ci, "|{\"ok\":false}\n", sep = "")
}
fitone0 <- function(name, p, sm, method, ci) {
  chk <- try(nm(p, sm, ci, sort(unique(c(p$treat1, p$treat2)), method = "radix")[1]), silent = TRUE)
  if (inherits(chk, "try-error")) stop("netmeta refuses the network")
  ref <- sort(unique(c(p$treat1, p$treat2)), method = "radix")[1]
  # netmeta likelihood: netmeta itself; if netmeta stops, its own tau2 step by hand, then netmeta(tau.preset)
  f <- try(nm(p, sm, ci, ref, method.tau = method), silent = TRUE)
  if (!inherits(f, "try-error")) emit(name, method, "netmeta", ci, f, "netmeta")
  else {
    t2 <- try(handtau(p, ref, method, FALSE), silent = TRUE)
    if (inherits(t2, "try-error")) cat("ALMFIT|", name, "|", method, "|netmeta|", ci, "|{\"ok\":false}\n", sep = "")
    else emit(name, method, "netmeta", ci, nm(p, sm, ci, ref, tau.preset = sqrt(t2)), "rma.mv+tau.preset (netmeta stopped)")
  }
  t2 <- try(handtau(p, ref, method, TRUE), silent = TRUE)
  if (inherits(t2, "try-error")) cat("ALMFIT|", name, "|", method, "|exact|", ci, "|{\"ok\":false}\n", sep = "")
  else emit(name, method, "exact", ci, nm(p, sm, ci, ref, tau.preset = sqrt(t2)), "rma.mv exact V+tau.preset")
}
`.split('\n');
  for (const ds of SRC.datasets) {
    const c = ds.contrasts;
    lines.push('#--CHUNK--');   // a comment to R; lets a webR runner evaluate and flush one dataset at a time
    lines.push(`p <- data.frame(studlab = c(${c.map((r) => q(r.studlab)).join(',')}), treat1 = c(${c.map((r) => q(r.treat1)).join(',')}),` +
      ` treat2 = c(${c.map((r) => q(r.treat2)).join(',')}), TE = c(${c.map((r) => num(r.TE)).join(',')}), seTE = c(${c.map((r) => num(r.seTE)).join(',')}))`);
    for (const m of ['REML', 'ML']) for (const ci of ['classic']) lines.push(`fitone(${q(ds.dataset)}, p, ${q(ds.sm)}, ${q(m)}, ${q(ci)})`);
  }
  return lines.join('\n') + '\n';
}

function build(out) {
  const ver = out.split('\n').find((l) => l.startsWith('ALMVERSION|'));
  if (!ver) throw new Error('no ALMVERSION line in the R output');
  const [, R, netmeta, meta, metafor] = ver.trim().split('|');
  const fits = {};
  for (const l of out.split('\n')) {
    if (!l.startsWith('ALMFIT|')) continue;
    const [, name, method, likelihood, ci, json] = l.trim().split('|');
    // netmeta 3.4 (the webR build) has no method.random.ci argument and silently returns normal CIs for "t-dist"
    // (absorbed by ...), so t-dist rows from older runs are not a reference. The t-dist critical value is the
    // estimator-independent part, already checked against netmeta 3.7 in nma-edge-parity.test.mjs.
    if (ci !== 'classic') continue;
    (fits[name] ||= []).push({ method, likelihood, method_random_ci: ci, ...JSON.parse(json) });
  }
  const datasets = SRC.datasets.map((d) => ({ dataset: d.dataset, sm: d.sm, fits: fits[d.dataset] || [] }));
  if (datasets.some((d) => d.fits.length !== 4)) throw new Error('expected 4 fits per dataset');
  return { generator: '_nma_parity_reml_gen.mjs (contrasts from _nma_parity_fixture.json)', R, netmeta, meta, metafor, datasets };
}

const args = process.argv.slice(2);
if (args.includes('--print-r')) process.stdout.write(program());
else {
  const from = args.find((a) => a.startsWith('--from='));
  let out;
  if (from) out = readFileSync(from.slice(7), 'utf-8');
  else {
    const r = spawnSync('Rscript', ['--vanilla', '-'], { input: program(), encoding: 'utf8', maxBuffer: 64 << 20 });
    if (r.error || r.status !== 0) throw new Error('Rscript failed: ' + (r.error || r.stderr));
    out = r.stdout;
  }
  const fx = build(out);
  writeFileSync(here('_nma_parity_reml_fixture.json'), JSON.stringify(fx) + '\n');
  console.log('wrote _nma_parity_reml_fixture.json:', fx.datasets.map((d) => d.dataset + ' ' + d.fits.filter((f) => f.ok).length).join(', '));
}
