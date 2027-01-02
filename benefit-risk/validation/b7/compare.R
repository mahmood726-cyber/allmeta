## compare.R -- benefit-risk page vs smaa (rank acceptabilities) and base-R formulas. Usage: Rscript compare.R <page.json> <result.json> [--plant]
args <- commandArgs(trailingOnly = TRUE)
if (nzchar(Sys.getenv("B7_RLIB"))) .libPaths(c(Sys.getenv("B7_RLIB"), .libPaths()))
suppressPackageStartupMessages({ library(jsonlite); library(smaa) })
here <- dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1]))
P <- fromJSON(file.path(here, "prereg.json"), simplifyVector = FALSE); TOL <- P$tolerance_abs
plant <- "--plant" %in% args
cf <- fromJSON(args[1], simplifyVector = FALSE)$configs
M32 <- 4294967296
xr <- function(a, b) bitwXor(a %/% 65536, b %/% 65536) * 65536 + bitwXor(a %% 65536, b %% 65536)
imul <- function(a, b) (a %% 65536 * b + ((a %/% 65536) * (b %% 65536)) %% 65536 * 65536) %% M32
or_lo <- function(a, m) (a %/% 65536) * 65536 + bitwOr(a %% 65536, m)
mulberry32 <- function(seed, n) { a <- (seed %% M32 + imul(1:n, 1831565813)) %% M32
  t <- imul(xr(a, a %/% 32768), or_lo(a, 1)); t <- xr((t + imul(xr(t, t %/% 128), or_lo(t, 61))) %% M32, t); xr(t, t %/% 16384) / M32 }
acc <- list(smaa = list(n_total = 0L, n_match = 0L, mismatches = list()), base_R = list(n_total = 0L, n_match = 0L, mismatches = list()))
rec <- function(w, id, what, page, ref, planted = FALSE, reason = NULL) {
  a <- acc[[w]]; a$n_total <- a$n_total + 1L
  ok <- is.numeric(page) && length(page) == 1 && is.finite(page) && is.finite(ref) && abs(page - ref) <= TOL
  if (ok) a$n_match <- a$n_match + 1L else a$mismatches[[length(a$mismatches) + 1L]] <- list(id = id, quantity = what,
    page = if (is.numeric(page) && length(page) == 1 && is.finite(page)) page else NULL, ref = if (is.finite(ref)) ref else NULL, planted = planted, reason = reason)
  acc[[w]] <<- a
}
Z95 <- 1.959963984540054; first <- TRUE
for (cs in cf) {
  inp <- cs$input; cr <- inp$criteria; tr <- inp$treatments; K <- length(tr); C <- length(cr); iters <- inp$iterations; seed <- inp$seed
  mean_m <- t(sapply(tr, function(t) sapply(cr, function(c) t$perf[[c$id]]$mean)))
  se_m <- t(sapply(tr, function(t) sapply(cr, function(c) { s <- t$perf[[c$id]]$se; if (is.null(s)) NA_real_ else s })))
  dim(mean_m) <- c(K, C); dim(se_m) <- c(K, C)
  worst <- best <- numeric(C); entered <- sapply(cr, function(c) !is.null(c$worst))
  se0 <- ifelse(is.na(se_m), 0, se_m)
  for (j in 1:C) { if (entered[j]) { worst[j] <- cr[[j]]$worst; best[j] <- cr[[j]]$best; next }
    lo <- min(mean_m[, j] - Z95 * se0[, j]); hi <- max(mean_m[, j] + Z95 * se0[, j]); if (lo == hi) { lo <- lo - .5; hi <- hi + .5 }
    if (cr[[j]]$type == "harm") { worst[j] <- hi; best[j] <- lo } else { worst[j] <- lo; best[j] <- hi } }
  wv <- sapply(cr, function(c) max(0, c$weight)); w <- if (sum(wv) > 0) wv / sum(wv) else rep(1 / C, C)
  pv <- function(x, wo, be) if (be == wo) 0.5 else min(1, max(0, (x - wo) / (be - wo)))
  det <- sapply(1:K, function(k) sum(sapply(1:C, function(j) w[j] * pv(mean_m[k, j], worst[j], best[j]))))
  detr <- sapply(1:K, function(k) 1 + sum(det > det[k]))
  unc <- which(!is.na(t(se_m))); S <- length(unc); need <- 2 * iters * S
  U <- mulberry32(seed, need + 64); U <- U[U != 0]
  Z <- if (S > 0) matrix(sqrt(-2 * log(U[seq(1, need, 2)])) * cos(2 * pi * U[seq(2, need, 2)]), nrow = iters, byrow = TRUE) else matrix(0, iters, 0)
  pvv <- function(x, wo, be, cut) { if (be == wo) return(rep(0.5, length(x))); y <- (x - wo) / (be - wo); if (cut) pmin(1, pmax(0, y)) else y }
  V <- matrix(0, iters, K); col <- 0
  for (k in 1:K) { v <- numeric(iters)
    for (j in 1:C) { x <- if (!is.na(se_m[k, j])) { col <- col + 1; mean_m[k, j] + se_m[k, j] * Z[, col] } else rep(mean_m[k, j], iters)
      v <- v + w[j] * pvv(x, worst[j], best[j], entered[j]) }
    V[, k] <- v }
  ra <- smaa.ra(smaa.ranks(V)); evpi <- max(0, sum(do.call(pmax, as.data.frame(V))) / iters - max(colSums(V) / iters))
  why <- if (!is.null(cs$error)) paste("page refused:", cs$error)
  ids <- sapply(tr, function(t) t$id)
  pg <- if (is.null(cs$page)) NULL else cs$page
  for (k in 1:K) {
    pr <- if (is.null(pg)) NULL else Filter(function(x) x$id == ids[k], pg$smaa)[[1]]
    pd <- if (is.null(pg)) NULL else Filter(function(x) x$id == ids[k], pg$deterministic)[[1]]
    for (r in 1:K) { pl <- plant && first && k == 1 && r == 1; first <- FALSE
      pval <- if (is.null(pr)) NA_real_ else pr$rankAcceptability[[r]]; if (pl) pval <- pval + 1e-3
      rec("smaa", cs$id, sprintf("%s.rank%d", ids[k], r), pval, unname(ra[k, r]), planted = pl, reason = why) }
    rec("base_R", cs$id, paste0(ids[k], ".detvalue"), if (is.null(pd)) NA_real_ else pd$value, det[k], reason = why)
    rec("base_R", cs$id, paste0(ids[k], ".detrank"), if (is.null(pd)) NA_real_ else pd$rank, detr[k], reason = why)
  }
  rec("base_R", cs$id, "evpi", if (is.null(pg)) NA_real_ else pg$evpi, evpi, reason = why)
}
out <- c(list(planted = plant, tolerance_abs = TOL, versions = list(R = R.version.string, smaa = as.character(packageVersion("smaa")))), acc)
write(toJSON(out, auto_unbox = TRUE, digits = 12, null = "null", pretty = TRUE), args[2])
for (w in names(acc)) cat(sprintf("%s: %d of %d\n", w, acc[[w]]$n_match, acc[[w]]$n_total))
