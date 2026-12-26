# Recalculates the networks stored by path-simulation.mjs with netmeta: node-split p-value of a:b (netsplit), the
# design-by-treatment Q (decomp.design), and the path statistic from its definition (all paths listed).
#   Rscript path-simulation-check.R path-simulation.json
suppressMessages({ library(netmeta); library(jsonlite) })
s <- fromJSON(commandArgs(TRUE)[1], simplifyVector = FALSE)$sample
d.split <- d.global <- d.path <- c()
for (x in s) {
  d <- do.call(rbind, lapply(x$rows, function(r) data.frame(A = r$A, B = r$B, TE = r$te, seTE = r$se, study = r$study)))
  nm <- netmeta(TE, seTE, A, B, study, data = d, common = FALSE, random = TRUE, tau.preset = sqrt(x$tau2))
  if (!is.null(x$split)) {
    ns <- netsplit(nm); i <- which(ns$comparison %in% c("a:b", "b:a"))
    d.split <- c(d.split, abs(ns$compare.random$p[i] - x$split))
  }
  dd <- decomp.design(nm, tau.preset = sqrt(x$tau2)); g <- dd$Q.inc.random.preset
  d.global <- c(d.global, abs(g$Q - x$global$Q), abs(g$df - x$global$df))
  # definition: directed flow network of a:b, every path, independent subset, quadratic form
  t2 <- x$tau2; w <- 1 / (d$seTE^2 + t2); s1 <- ifelse(d$A < d$B, 1, -1)
  lo <- pmin(d$A, d$B); hi <- pmax(d$A, d$B); id <- paste(lo, hi); e <- unique(id)
  We <- as.vector(tapply(w, id, sum)[e]); de <- as.vector(tapply(w * s1 * d$TE, id, sum)[e]) / We
  from <- lo[match(e, id)]; to <- hi[match(e, id)]; tr <- nm$trts
  B <- outer(from, tr, "==") - outer(to, tr, "=="); Lp <- MASS::ginv(t(B) %*% (We * B))
  f <- We * drop(B %*% Lp %*% ((tr == "a") - (tr == "b")))
  P <- list()
  walk <- function(at, v) { if (at == "b") { P[[length(P) + 1]] <<- v; return(invisible()) }
    for (k in which(abs(f) > 1e-9)) { st <- if (f[k] > 0) from[k] else to[k]; en <- if (f[k] > 0) to[k] else from[k]
      if (st == at) { v2 <- v; v2[k] <- sign(f[k]); walk(en, v2) } } }
  walk("a", rep(0, length(e))); P <- do.call(rbind, P); q <- qr(t(P)); P <- P[q$pivot[seq_len(q$rank)], , drop = FALSE]
  r <- drop(P %*% de) - nm$TE.random["a", "b"]
  Q <- drop(t(r) %*% solve(P %*% diag(1 / We) %*% t(P)) %*% r)
  d.path <- c(d.path, abs(Q - x$path$Q), abs(nrow(P) - 1 - x$path$df))
}
cat(length(s), "networks; largest difference: netsplit p", max(d.split), "(", length(d.split), "networks ); decomp.design Q, df", max(d.global),
  "; path Q, df from the definition", max(d.path), "\n")
stopifnot(length(s) == 70, max(d.split) < 1e-8, max(d.global) < 1e-8, max(d.path) < 1e-8)
cat("OK", R.version.string, "netmeta", as.character(packageVersion("netmeta")), "\n")
