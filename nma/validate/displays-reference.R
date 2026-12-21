# Reference values for nma/displays-panel.js (forest against the reference, rankogram, contribution matrix,
# comparison-adjusted funnel plot). Needs netmeta, meta, mvtnorm, MASS. Reads displays-input.csv (the page's example
# networks, written by displays-input-build.mjs) and prints one line per item; build the JSON with
#   Rscript displays-reference.R > out.txt && node displays-reference-build.mjs out.txt
# (in the browser-free check the same script was run with R 4.5.1 / netmeta 3.4-0 / meta 8.3-0 under webR).
# ALM_INPUT: path of displays-input.csv. ALM_PART "i/n": every n-th dataset. ALM_ONLY: comma list of dataset ids.
suppressMessages({ library(netmeta); library(meta) })
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), "null") }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
s <- function(v) paste0("[", paste0('"', gsub('"', '\\\\"', gsub("\\\\", "\\\\\\\\", as.character(v))), '"', collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(as.matrix(M), 1, j), collapse = ","), "]")
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("netmeta")), as.character(packageVersion("meta")), "\n")
input <- Sys.getenv("ALM_INPUT", "displays-input.csv")
all <- read.delim(input, stringsAsFactors = FALSE, quote = "", check.names = FALSE)
ids <- unique(all$dataset)
only <- Sys.getenv("ALM_ONLY", ""); if (nzchar(only)) ids <- ids[ids %in% strsplit(only, ",")[[1]]]
part <- Sys.getenv("ALM_PART", "all")
if (part != "all") { kn <- as.integer(strsplit(part, "/")[[1]]); ids <- ids[seq_along(ids) %% kn[2] == kn[1] %% kn[2]] }
NSIM <- as.integer(Sys.getenv("ALM_NSIM", "100000"))
ns <- asNamespace("netmeta")

# Rank probabilities of independent normal variables, by numerical integration (the limit of netmeta's rankogram()):
# P(rank of i = r) = integral of dnorm(x; theta_i, s_i) * P(exactly r - 1 of the others are below x) dx.
pb <- function(p) { d <- 1; for (q in p) d <- c(d * (1 - q), 0) + c(0, d * q); d }
exact_rank <- function(theta, v) {
  n <- length(theta); sd <- sqrt(v); out <- matrix(0, n, n)
  for (i in seq_len(n)) {
    lo <- theta[i] - 12 * sd[i]; hi <- theta[i] + 12 * sd[i]
    cuts <- sort(unique(c(lo, hi, as.vector(outer(theta, c(-9, -6, -3, -1, 0, 1, 3, 6, 9), function(a, b) a) + outer(sd, c(-9, -6, -3, -1, 0, 1, 3, 6, 9))))))
    cuts <- cuts[cuts >= lo & cuts <= hi]
    g <- function(x) sapply(x, function(xx) dnorm(xx, theta[i], sd[i]) * pb(pnorm(xx, theta[-i], sd[-i])))
    for (cc in seq_len(length(cuts) - 1)) {
      a <- cuts[cc]; b <- cuts[cc + 1]; if (b - a < 1e-14 * max(1, abs(a))) next
      gl <- gauss; x <- (a + b) / 2 + (b - a) / 2 * gl$x
      out[i, ] <- out[i, ] + (b - a) / 2 * as.vector(g(x) %*% gl$w)
    }
  }
  out
}
# 24-point Gauss-Legendre nodes and weights (Golub-Welsch)
gauss <- local({ n <- 24; i <- 1:(n - 1); b <- i / sqrt(4 * i^2 - 1); J <- matrix(0, n, n); J[cbind(i, i + 1)] <- b; J[cbind(i + 1, i)] <- b
  e <- eigen(J, symmetric = TRUE); list(x = e$values, w = 2 * e$vectors[1, ]^2) })

for (id in ids) {
  d <- all[all$dataset == id, ]
  # the page's estimate is t2 - t1; netmeta's TE is treat1 - treat2
  nm <- suppressWarnings(netmeta(TE = d$est, seTE = d$se, treat1 = d$t2, treat2 = d$t1, studlab = d$study, common = TRUE, random = TRUE, method.tau = "DL"))
  n <- nm$n; trts <- nm$trts; ref <- trts[1]
  cat("ALMNET", id, paste0('{"trts":', s(trts), ',"k":', nm$k, ',"m":', nm$m, ',"tau2":', f(nm$tau^2), ',"comparisons":', s(nm$comparisons), ',"sep":"', nm$sep.trts, '"',
    ',"studlab":', s(nm$studlab), ',"treat1":', s(nm$treat1), ',"treat2":', s(nm$treat2), ',"TE":', j(nm$TE), ',"seTE":', j(nm$seTE),
    ',"seTE_adj_common":', j(nm$seTE.adj.common), ',"seTE_adj_random":', j(nm$seTE.adj.random),
    ',"TE_common":', mat(nm$TE.common), ',"lower_common":', mat(nm$lower.common), ',"upper_common":', mat(nm$upper.common),
    ',"TE_random":', mat(nm$TE.random), ',"lower_random":', mat(nm$lower.random), ',"upper_random":', mat(nm$upper.random),
    ',"lower_predict":', mat(nm$lower.predict), ',"upper_predict":', mat(nm$upper.predict),
    ',"TE_direct_common":', mat(nm$TE.direct.common), ',"TE_direct_random":', mat(nm$TE.direct.random), '}'), "\n")
  for (model in c("common", "random")) {
    H <- ns$hatmatrix.aggr(nm, model, "long")
    cat("ALMHAT", id, model, paste0('{"rows":', s(rownames(H)), ',"cols":', s(colnames(H)), ',"H":', mat(H), '}'), "\n")
    for (method in c("shortestpath", "randomwalk")) {
      # all_simple_paths() of the random walk method needs hours on the 22-treatment network
      if (method == "randomwalk" && n > 12) next
      t0 <- Sys.time()
      cm <- try(ns$contribution.matrix(nm, method, model, FALSE, FALSE, FALSE)$weights, silent = TRUE)
      if (inherits(cm, "try-error")) { cat("ALMCONTRIB", id, method, model, "ERR", gsub("[\r\n]+", " ", as.character(cm)), "\n"); next }
      cat("ALMCONTRIB", id, method, model, paste0('{"rows":', s(rownames(cm)), ',"cols":', s(colnames(cm)), ',"w":', mat(cm), ',"seconds":', f(as.numeric(difftime(Sys.time(), t0, units = "secs"))), '}'), "\n")
    }
    # rankogram: netmeta's sampling model (independent normals), its simulation and the exact limit
    TEp <- if (model == "common") nm$TE.common else nm$TE.random
    Cov <- if (model == "common") nm$Cov.common else nm$Cov.random
    sm <- ns$samples_netmeta(nm, 2, model)
    var.theta <- as.vector(MASS::ginv(sm$compMatrix) %*% diag(Cov)); theta <- TEp[, 1]
    for (sv in c("desirable", "undesirable")) {
      set.seed(20261215)
      rs <- ns$ranksampling(nm, NSIM, model, sv)
      ex <- if (n <= 10 && all(var.theta > 0)) exact_rank(if (sv == "desirable") theta else -theta, var.theta) else NULL
      cat("ALMRANK", id, model, sv, paste0('{"theta":', j(theta), ',"var":', j(var.theta), ',"nsim":', NSIM, ',"sim":', mat(rs$rankogram), ',"sucra_sim":', j(rs$sucras),
        ',"meanrank_sim":', j(rs$meanranks), ',"medianrank_sim":', j(rs$medianranks), ',"exact":', if (is.null(ex)) "null" else mat(ex), '}'), "\n")
    }
    # multivariate normal ranking with the full covariance of the effects against the reference
    comp.ref <- paste(trts[-1], ref, sep = nm$sep.trts); comp.ref2 <- paste(ref, trts[-1], sep = nm$sep.trts)
    idx <- ifelse(comp.ref %in% rownames(Cov), match(comp.ref, rownames(Cov)), match(comp.ref2, rownames(Cov)))
    sg <- ifelse(comp.ref %in% rownames(Cov), 1, -1)
    Cd <- as.matrix(Cov)[idx, idx, drop = FALSE] * outer(sg, sg); dd <- TEp[-1, 1]
    set.seed(20261216)
    X <- cbind(0, mvtnorm::rmvnorm(NSIM, dd, (Cd + t(Cd)) / 2, checkSymmetry = FALSE))
    colnames(X) <- trts; rownames(X) <- seq_len(nrow(X))
    rk <- ns$rankings(X)
    cat("ALMMVN", id, model, paste0('{"ref":"', ref, '","d":', j(dd), ',"cov":', mat(Cd), ',"nsim":', NSIM, ',"sim":', mat(rk$rankogram), ',"sucra_sim":', j(rk$sucras), '}'), "\n")
    # comparison-adjusted funnel plot, two treatment orders
    pdf(NULL)
    for (on in c("alphabetical", "reverse")) {
      ord <- if (on == "alphabetical") trts else rev(trts)
      fr <- funnel(nm, order = ord, pooled = model, legend = FALSE)
      m.adj <- suppressWarnings(metagen(fr$TE.adj, fr$seTE, method.tau = "DL", method.tau.ci = ""))
      tst <- sapply(c("Egger", "Begg", "Thompson"), function(mb) { b <- try(suppressWarnings(metabias(m.adj, method.bias = mb, k.min = 3)), silent = TRUE)
        if (inherits(b, "try-error") || is.null(b$statistic)) return('null')
        paste0('{"statistic":', f(b$statistic), ',"df":', f(if (is.null(b$df)) NA else b$df), ',"p":', f(b$pval), ',"estimate":', j(b$estimate), ',"tau":', f(if (is.null(b$tau)) NA else b$tau), '}') })
      cat("ALMFUNNEL", id, model, on, paste0('{"order":', s(ord), ',"studlab":', s(fr$studlab), ',"treat1":', s(fr$treat1), ',"treat2":', s(fr$treat2), ',"TE":', j(fr$TE),
        ',"TE_direct":', j(fr$TE.direct), ',"TE_adj":', j(fr$TE.adj), ',"seTE":', j(fr$seTE), ',"k":', length(fr$TE),
        ',"egger":', tst[1], ',"begg":', tst[2], ',"thompson":', tst[3], '}'), "\n")
    }
    dev.off()
  }
}
cat("ALMEND", part, "\n")
