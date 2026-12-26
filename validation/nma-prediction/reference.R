# Rscript --vanilla reference.R [library]   needs netmeta, PINMA, jsonlite. Writes reference.json
# 1. netmeta's default prediction interval = the page's "one tau2" column.  2. PINMA::KR = the Kenward-Roger prediction interval of the
# simulation.  3. The averaged interval by brute force: tau2 drawn from its distribution (uniroot on Q), then the new effect drawn.
lib <- commandArgs(TRUE); if (length(lib)) .libPaths(c(lib, .libPaths()))
suppressMessages({ library(jsonlite); library(netmeta); library(PINMA) }); D <- fromJSON("networks.json", simplifyVector = FALSE); out <- list(); set.seed(1); M <- 1e4
m2 <- function(x) do.call(rbind, lapply(x, unlist))
for (d in D) { r <- do.call(rbind, lapply(d$rows, as.data.frame)); tr <- unlist(d$treatments); p <- length(tr) - 1; pr <- combn(length(tr), 2); w <- function(x) x[, 2] - x[, 1]
  n <- netmeta(est, se, t2, t1, study, data = r, common = FALSE, prediction = TRUE, reference.group = tr[1])
  pl <- cbind(n$lower.predict[cbind(tr[pr[2, ]], tr[pr[1, ]])], n$upper.predict[cbind(tr[pr[2, ]], tr[pr[1, ]])]); e1 <- max(abs(pl - m2(d$plain)) / w(pl))
  st <- unique(r$study); Y <- matrix(NA, length(st), p); S <- matrix(NA, length(st), p * (p + 1) / 2); pos <- matrix(NA, p, p); pos[lower.tri(pos, TRUE)] <- seq_len(p * (p + 1) / 2); bl <- list()
  for (s in seq_along(st)) { x <- r[r$study == st[s], ]; a <- tr[tr %in% c(x$t1, x$t2)]; b <- a[1]; v <- e <- matrix(0, length(a), length(a), dimnames = list(a, a))
    for (i in seq_len(nrow(x))) { e[x$t1[i], x$t2[i]] <- x$est[i]; e[x$t2[i], x$t1[i]] <- -x$est[i]; v[x$t1[i], x$t2[i]] <- v[x$t2[i], x$t1[i]] <- x$se[i]^2 }
    o <- if (b == tr[1]) a[-1] else a; k <- if (b == tr[1]) 0 else M; j <- match(o, tr) - 1; Y[s, j] <- e[b, o]
    for (g in seq_along(o)) for (h in seq_len(g)) S[s, pos[j[g], j[h]]] <- k + (v[b, o[g]] + v[b, o[h]] - v[o[g], o[h]]) / 2
    q <- a[-1]; bl[[s]] <- list(y = e[b, q], S = outer(q, q, Vectorize(function(g, h) (v[b, g] + v[b, h] - v[g, h]) / 2)), X = t(sapply(q, function(g) (tr[-1] == g) - (tr[-1] == b)))) }
  kr <- tryCatch({ z <- PINMA::KR(Y, S); m2(d$kr)[seq_len(p), ] - z[["95%PI"]] }, error = function(e) conditionMessage(e))
  e2 <- if (is.character(kr)) kr else max(abs(kr) / w(m2(d$kr))[seq_len(p)])
  gls <- function(t2) { A <- 0; g <- 0; yy <- 0; for (z in bl) { q <- length(z$y); W <- solve(z$S + t2 * 0.5 * (diag(q) + 1)); A <- A + t(z$X) %*% W %*% z$X; g <- g + t(z$X) %*% W %*% z$y; yy <- yy + sum(z$y * (W %*% z$y)) }
    C <- solve(A, tol = 1e-30); b <- drop(C %*% g); list(b = b, C = C, Q = yy - sum(b * g)) }
  df <- sum(sapply(bl, function(z) length(z$y))) - p; Q0 <- gls(0)$Q; B <- 400; u <- qchisq((seq_len(B) - 0.5) / B, df, lower.tail = FALSE)
  X <- sapply(u, function(q) { t2 <- if (q >= Q0) 0 else { hi <- 1; while (gls(hi)$Q > q) hi <- 4 * hi; uniroot(function(t) gls(t)$Q - q, c(0, hi), tol = 1e-9 * hi)$root }; f <- gls(t2)
    apply(pr, 2, function(i) { l <- numeric(p + 1); l[i[2]] <- 1; l[i[1]] <- -1; l <- l[-1]; c(sum(l * f$b), sqrt(sum(l * (f$C %*% l)) + t2)) }) }, simplify = "array")
  lim <- t(sapply(seq_len(ncol(pr)), function(i) { x <- rnorm(1e6, X[1, i, ], X[2, i, ]); quantile(x, c(0.025, 0.975)) })); e3 <- max(abs(lim - m2(d$page)) / w(lim))
  out[[d$name]] <- list(netmetaDefault = e1, PINMA_KR = e2, bruteForce = e3); cat(d$name, "| netmeta", format(e1, digits = 2), "| PINMA KR", if (is.numeric(e2)) format(e2, digits = 2) else e2, "| brute force", format(e3, digits = 2), "\n") }
writeLines(toJSON(list(R = R.version.string, netmeta = as.character(packageVersion("netmeta")), PINMA = as.character(packageVersion("PINMA")), largestDifferenceRelativeToWidth = out), digits = NA, auto_unbox = TRUE, pretty = TRUE), "reference.json")
