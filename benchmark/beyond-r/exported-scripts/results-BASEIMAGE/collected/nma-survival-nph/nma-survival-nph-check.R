# R check of the allmeta Non-PH Survival NMA page (nma-survival-nph).
# Generated 2026-12-23T21:33:50.254Z from http://localhost:61764/nma-survival-nph/index.html (v1.10.0 0000000).
# Requires installed netmeta and metafor; installed package versions are not pinned.
# Tolerance: 1e-6 * max(1, abs(page)); not a replay of the version-pinned paper archive (1e-9).
# The build label is not verified source provenance; retain the source separately.
# Data = the arm-level rows the page analysed when this script was made; page values are copied at full precision.
# Method (as the page): arm log-hazard log((events+cc)/person-time), Var 1/(events+cc); every within-study pair of arms
# is a contrast; each interval is its own NMA. Common effect and DerSimonian-Laird: netmeta::netmeta().
# REML / ML: metafor::rma.mv() with the full multi-arm sampling covariance and between-study covariance tau^2/2
# (struct = "CS", rho = 0.5) -- netmeta's own REML/ML uses a diagonal covariance for multi-arm studies.
# Pooled = inverse-variance average of the interval log-HRs, over intervals whose reference is globalRef (below).
suppressPackageStartupMessages({ library(netmeta); library(metafor) })
rows <- data.frame(
  study     = c("s1", "s1", "s2", "s2", "s3", "s3", "s1", "s1", "s2", "s2", "s3", "s3"),
  treatment = c("A", "B", "A", "C", "B", "C", "A", "B", "A", "C", "B", "C"),
  interval  = c("1", "1", "1", "1", "1", "1", "2", "2", "2", "2", "2", "2"),
  events    = c(40, 30, 45, 20, 28, 22, 20, 35, 25, 30, 33, 24),
  ptime     = c(1000, 1000, 900, 900, 850, 800, 800, 800, 700, 700, 650, 600),
  stringsAsFactors = FALSE)
model <- "fe"; method <- "DL"; cc <- 0.5; ccTo <- "all"
globalRef <- "A"
## ---- values the page displayed (full precision) ----
page <- list(
  "1" = list(ref = "A", tau2 = 0, trt = c("B", "C"), logHR = c(-0.3770669313940432, -0.682194688008369), se = c(0.2039048099959188, 0.21601098106001704)),
  "2" = list(ref = "A", tau2 = 0, trt = c("B", "C"), logHR = c(0.5010255841059894, 0.22403934702548647), se = c(0.22358033178241682, 0.21999178624852841)))
pagePooled <- list(trt = c("B", "C"), logHR = c(0.021649489251128678, -0.23735110523925043), se = c(0.150659152312902, 0.154130982428279))
## ---- R computation from the rows ----
fitInterval <- function(x, ref) {
  c1 <- list(); c2 <- list()
  for (s in unique(x$study)) {
    a <- x[x$study == s, ]; a <- a[order(a$treatment, method = "radix"), ]
    if (nrow(a) < 2) next
    ccS <- if (ccTo == "only0" && !any(a$events == 0)) 0 else cc
    lh <- log((a$events + ccS) / a$ptime); v <- 1 / (a$events + ccS)
    for (i in 1:(nrow(a) - 1)) for (j in (i + 1):nrow(a))
      c1[[length(c1) + 1]] <- data.frame(studlab = s, treat1 = a$treatment[j], treat2 = a$treatment[i],
                                        TE = lh[j] - lh[i], seTE = sqrt(v[i] + v[j]), stringsAsFactors = FALSE)
    c2[[length(c2) + 1]] <- list(study = s, trt = a$treatment, lh = lh, v = v)
  }
  if (!length(c1)) return(NULL)
  pw <- do.call(rbind, c1)
  trts <- sort(unique(c(pw$treat1, pw$treat2)), method = "radix"); nonref <- setdiff(trts, ref)
  if (model == "fe" || method == "DL") {
    n <- suppressWarnings(netmeta(TE, seTE, treat1, treat2, studlab, data = pw, reference.group = ref,
                                  common = TRUE, random = TRUE, method.tau = "DL"))
    TE <- if (model == "fe") n$TE.common else n$TE.random
    SE <- if (model == "fe") n$seTE.common else n$seTE.random
    return(list(ref = ref, trt = nonref, logHR = TE[nonref, ref], se = SE[nonref, ref],
                tau2 = if (model == "re") n$tau2 else NA_real_))
  }
  # REML / ML: contrasts vs each study's first arm, full sampling covariance, CS random effects (rho = 0.5)
  yi <- c(); comp <- c(); sid <- c(); X <- NULL; Vb <- list()
  for (b in c2) {
    m <- length(b$trt); if (m < 2) next
    for (j in 2:m) {
      yi <- c(yi, b$lh[j] - b$lh[1]); comp <- c(comp, b$trt[j]); sid <- c(sid, b$study)
      xr <- setNames(numeric(length(nonref)), nonref)
      if (b$trt[j] %in% nonref) xr[b$trt[j]] <- 1
      if (b$trt[1] %in% nonref) xr[b$trt[1]] <- -1
      X <- rbind(X, xr)
    }
    V <- matrix(b$v[1], m - 1, m - 1); diag(V) <- b$v[1] + b$v[-1]; Vb[[length(Vb) + 1]] <- V
  }
  # a disconnected interval leaves X rank-deficient: rma.mv would silently drop a coefficient; refuse, as the page and netmeta do
  if (qr(X)$rank < length(nonref)) stop("network is disconnected in this interval; not estimated (the page refuses it too)")
  dd <- data.frame(yi = yi, comp = comp, sid = sid)
  f <- rma.mv(yi, bldiag(Vb), mods = X, intercept = FALSE, random = ~ comp | sid, struct = "CS", rho = 0.5,
              method = method, data = dd)
  if (length(coef(f)) != length(nonref)) stop("rma.mv dropped a coefficient; not estimated")
  list(ref = ref, trt = nonref, logHR = setNames(as.numeric(coef(f)), nonref), se = setNames(sqrt(diag(vcov(f))), nonref), tau2 = f$tau2)
}
R <- list()
for (iv in names(page)) {
  x <- rows[rows$interval == iv, ]
  ref <- if (!is.null(page[[iv]])) page[[iv]]$ref else globalRef
  R[[iv]] <- tryCatch(fitInterval(x, ref), error = function(e) { cat("interval", iv, "R error:", conditionMessage(e), "\n"); NULL })
}
sw <- numeric(0); swy <- numeric(0)
for (iv in names(R)) { r <- R[[iv]]; if (is.null(r) || r$ref != globalRef) next
  for (k in seq_along(r$trt)) { t <- r$trt[k]; if (!is.finite(r$se[k]) || r$se[k] <= 0) next
    w <- 1 / r$se[k]^2; sw[t] <- (if (is.na(sw[t])) 0 else sw[t]) + w; swy[t] <- (if (is.na(swy[t])) 0 else swy[t]) + w * r$logHR[k] } }
## ---- comparison (tolerance 1e-6 relative to max(1,|page|): tighter than the page's 4-decimal display) ----
.q <- character(0); .p <- numeric(0); .r <- numeric(0); .e <- logical(0)
# est = FALSE marks a flag or count (fitted?, refused?, rows differing): agreement on it alone is not a check
.add <- function(q, page, r, est = TRUE) { .q <<- c(.q, q); .p <<- c(.p, page); .r <<- c(.r, if (length(r) == 1) r else NA_real_); .e <<- c(.e, est) }
for (iv in names(page)) {
  pg <- page[[iv]]; r <- R[[iv]]
  .add(paste0("interval ", iv, " fitted (1=yes)"), as.numeric(!is.null(pg)), as.numeric(!is.null(r)), est = FALSE)
  if (is.null(pg) || is.null(r)) next
  for (k in seq_along(pg$trt)) { t <- pg$trt[k]; m <- match(t, r$trt)
    .add(paste0("iv", iv, " ", t, " vs ", pg$ref, " logHR"), pg$logHR[k], if (is.na(m)) NA_real_ else r$logHR[m])
    .add(paste0("iv", iv, " ", t, " vs ", pg$ref, " SE"), pg$se[k], if (is.na(m)) NA_real_ else r$se[m]) }
  if (length(setdiff(r$trt, pg$trt))) .add(paste0("iv", iv, " treatments only in R"), 0, length(setdiff(r$trt, pg$trt)), est = FALSE)
  if (model == "re") .add(paste0("iv", iv, " tau2 (", method, ")"), pg$tau2, r$tau2)
}
for (k in seq_along(pagePooled$trt)) { t <- pagePooled$trt[k]
  .add(paste0("pooled ", t, " logHR"), pagePooled$logHR[k], if (is.na(sw[t])) NA_real_ else swy[t] / sw[t])
  .add(paste0("pooled ", t, " SE"), pagePooled$se[k], if (is.na(sw[t])) NA_real_ else sqrt(1 / sw[t])) }
if (length(setdiff(names(sw), pagePooled$trt))) .add("pooled treatments only in R", 0, length(setdiff(names(sw), pagePooled$trt)), est = FALSE)
cat(R.version.string, "| netmeta", as.character(packageVersion("netmeta")), "| metafor", as.character(packageVersion("metafor")), "\n")
.d <- abs(.p - .r)
.ok <- (!is.na(.d) & .d <= 1e-6 * pmax(1, abs(.p))) | (is.na(.p) & is.na(.r))
for (i in seq_along(.q)) cat(sprintf("%-34s page=%15.10f  R=%15.10f  |diff|=%9.2e  %s\n", .q[i], .p[i], .r[i], .d[i], if (.ok[i]) "ok" else "DIFFERENT"))
.nEst <- sum(.e & !is.na(.p) & !is.na(.r))   # estimates computed on BOTH sides and compared
cat(if (length(.q) > 0 && !all(.ok)) sprintf("MISMATCH %d/%d\n", sum(.ok), length(.q)) else if (.nEst == 0) "NOT CHECKED: no estimate (no interval could be estimated, e.g. a disconnected network; netmeta also refuses)\n" else sprintf("MATCH %d/%d\n", sum(.ok), length(.q)))
