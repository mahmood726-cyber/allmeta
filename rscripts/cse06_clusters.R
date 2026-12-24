# Prelude: native R uses installed packages; webR (cloud) sources clubSandwich 0.7.1 code.
if (file.exists("/host/rh/load_cs.R")) { source("/host/cse/sandwich/bread.R"); source("/host/rh/load_cs.R"); WEBR <- TRUE
} else { suppressPackageStartupMessages({library(clubSandwich); library(nlme)}); WEBR <- FALSE }
options(width=200, digits=7)
sg <- function(x, d=6) format(signif(as.numeric(x), d))
if (!WEBR) { cat("R", as.character(getRversion()), "clubSandwich", as.character(packageVersion("clubSandwich")), "\n") }
# reference: clubSandwich with matrix_power cut-off lowered from 1e-12 to 1e-300
mp_patched <- function(x, p, symmetric = TRUE, tol = -300) { eig <- eigen(x, symmetric = symmetric); val_p <- with(eig, ifelse(values > 10^tol, values^p, 0)); with(eig, vectors %*% (val_p * t(vectors))) }
with_patch <- function(expr) { ns <- if ("clubSandwich" %in% loadedNamespaces()) asNamespace("clubSandwich") else globalenv()
  old <- get("matrix_power", ns); if (!identical(ns, globalenv())) unlockBinding("matrix_power", ns); assign("matrix_power", mp_patched, ns)
  on.exit(assign("matrix_power", old, ns)); force(expr) }
ct <- function(...) { r <- tryCatch(as.data.frame(coef_test(..., test = "Satterthwaite")), error = function(e) { cat("  ERROR (coef_test Satterthwaite):", conditionMessage(e), "\n"); NULL })
  if (!is.null(r)) r$p_saddle <- tryCatch(coef_test(..., test = "saddlepoint")$p_saddle, error = function(e) NA_real_)
  r }
cat("\n##### cse06: clustering variable handling; NA rows, subset=, na.exclude, zero weights; nesting checks #####\n")
set.seed(601)
J <- 12; nj <- sample(3:6, J, TRUE); idn <- rep(seq_len(J), nj); N <- length(idn)
d <- data.frame(idn = idn, trt = as.numeric(idn %% 2 == 0), x = rnorm(N), tm = unlist(lapply(nj, seq_len)))
d$y <- 0.3 * d$trt + 0.4 * d$x + rnorm(J)[idn] + rnorm(N); d <- d[sample(N), ]; rownames(d) <- NULL   # rows in random order
d$idc <- as.character(d$idn); d$idf <- factor(d$idn); d$idf_extra <- factor(d$idn, levels = 0:20)
one <- function(lbl, expr, k = 2) { r <- tryCatch(withCallingHandlers(as.data.frame(expr), warning = function(w) { cat("   [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }), error = function(e) paste("ERROR:", conditionMessage(e)))
  if (is.character(r)) cat(sprintf("%-62s %s\n", lbl, r)) else cat(sprintf("%-62s n=%s  SE %s | df %s\n", lbl, nrow(r), paste(sg(r$SE), collapse = " "), paste(sg(r$df_Satt, 5), collapse = " "))); invisible(r) }

cat("\n== A. lm: type of the clustering variable (numeric, character with '10' < '2', factor, factor with unused levels)\n")
f <- lm(y ~ trt + x, d)
one("numeric id", coef_test(f, vcov = "CR2", cluster = d$idn)); one("character id", coef_test(f, vcov = "CR2", cluster = d$idc)); one("factor id", coef_test(f, vcov = "CR2", cluster = d$idf)); one("factor with 9 unused levels", coef_test(f, vcov = "CR2", cluster = d$idf_extra))
ds <- d[order(d$idn), ]; one("data sorted by id (refit)", coef_test(lm(y ~ trt + x, ds), vcov = "CR2", cluster = ds$idn))
dn <- d; dn$idn[5] <- NA; one("cluster with one NA", coef_test(f, vcov = "CR2", cluster = dn$idn))

cat("\n== B. lm with NA rows / subset= / na.exclude / zero weights: cluster passed at full length or at fitted length; reference = refit on the rows used\n")
dm <- d; dm$x[c(3, 17, 40)] <- NA; dm$y[c(8, 22)] <- NA; keep <- dm$tm <= 4; cc <- complete.cases(dm[, c("y", "trt", "x")])
ref1 <- one("REFERENCE refit on complete rows", coef_test(lm(y ~ trt + x, dm[cc, ]), vcov = "CR2", cluster = dm$idn[cc]))
f1 <- lm(y ~ trt + x, dm); one("na.omit (default), cluster full length", coef_test(f1, vcov = "CR2", cluster = dm$idn)); one("na.omit, cluster of fitted length", coef_test(f1, vcov = "CR2", cluster = dm$idn[cc]))
f2 <- lm(y ~ trt + x, dm, na.action = na.exclude); one("na.exclude, cluster full length", coef_test(f2, vcov = "CR2", cluster = dm$idn)); one("na.exclude, cluster of fitted length", coef_test(f2, vcov = "CR2", cluster = dm$idn[cc]))
ref2 <- one("REFERENCE refit on subset & complete rows", coef_test(lm(y ~ trt + x, dm[cc & keep, ]), vcov = "CR2", cluster = dm$idn[cc & keep]))
f3 <- lm(y ~ trt + x, dm, subset = keep); one("subset=, cluster full length", coef_test(f3, vcov = "CR2", cluster = dm$idn)); one("subset=, cluster[keep] (NA rows still in)", coef_test(f3, vcov = "CR2", cluster = dm$idn[keep])); one("subset=, cluster of fitted length", coef_test(f3, vcov = "CR2", cluster = dm$idn[cc & keep]))
dm$w <- ifelse(dm$tm <= 4, 1 + (seq_len(N) %% 3), 0)
ref3 <- one("REFERENCE WLS refit on positive-weight complete rows", coef_test(lm(y ~ trt + x, dm[cc & dm$w > 0, ], weights = w), vcov = "CR2", cluster = dm$idn[cc & dm$w > 0]))
f4 <- lm(y ~ trt + x, dm, weights = w); one("zero weights + NA rows, cluster full length", coef_test(f4, vcov = "CR2", cluster = dm$idn)); one("zero weights + NA rows, cluster of na.omit length", coef_test(f4, vcov = "CR2", cluster = dm$idn[cc]))
one("zero weights + NA rows, cluster of fitted (w>0) length", coef_test(f4, vcov = "CR2", cluster = dm$idn[cc & dm$w > 0]))
cat("-- zero weights sitting in the LAST rows, cluster given at na.omit length (one plausible way to get a silently shifted cluster vector):\n")
dz <- dm[order(dm$w == 0), ]; ccz <- complete.cases(dz[, c("y", "trt", "x")]); f5 <- lm(y ~ trt + x, dz, weights = w)
one("REFERENCE", coef_test(lm(y ~ trt + x, dz[ccz & dz$w > 0, ], weights = w), vcov = "CR2", cluster = dz$idn[ccz & dz$w > 0])); one("cluster full length", coef_test(f5, vcov = "CR2", cluster = dz$idn)); one("cluster of na.omit length", coef_test(f5, vcov = "CR2", cluster = dz$idn[ccz]))

cat("\n== C. glm: NA rows, na.exclude, subset, zero prior weights\n")
dm$cnt <- rpois(N, exp(0.5 + 0.3 * dm$trt)); dm$cnt[c(8, 22)] <- NA
one("REFERENCE poisson refit on complete rows", coef_test(glm(cnt ~ trt + x, poisson, dm[cc, ]), vcov = "CR2", cluster = dm$idn[cc]))
g1 <- glm(cnt ~ trt + x, poisson, dm); one("na.omit, cluster full length", coef_test(g1, vcov = "CR2", cluster = dm$idn))
g2 <- glm(cnt ~ trt + x, poisson, dm, na.action = na.exclude); one("na.exclude, cluster full length", coef_test(g2, vcov = "CR2", cluster = dm$idn)); one("na.exclude, cluster of fitted length", coef_test(g2, vcov = "CR2", cluster = dm$idn[cc]))
g3 <- glm(cnt ~ trt + x, poisson, dm, subset = keep); one("subset=, cluster full length", coef_test(g3, vcov = "CR2", cluster = dm$idn)); one("subset=, cluster of fitted length", coef_test(g3, vcov = "CR2", cluster = dm$idn[cc & keep]))
one("REFERENCE (refit on subset & complete)", coef_test(glm(cnt ~ trt + x, poisson, dm[cc & keep, ]), vcov = "CR2", cluster = dm$idn[cc & keep]))
g4 <- glm(cnt ~ trt + x, poisson, dm, weights = w); one("REFERENCE weighted refit on w > 0 rows", coef_test(glm(cnt ~ trt + x, poisson, dm[cc & dm$w > 0, ], weights = w), vcov = "CR2", cluster = dm$idn[cc & dm$w > 0]))
one("zero prior weights, cluster full length, CR2", coef_test(g4, vcov = "CR2", cluster = dm$idn)); one("zero prior weights, cluster full length, CR0", coef_test(g4, vcov = "CR0", cluster = dm$idn)); one("zero prior weights, cluster of fitted (w>0) length, CR2", coef_test(g4, vcov = "CR2", cluster = dm$idn[cc & dm$w > 0]))
one("zero prior weights, cluster of na.omit length, CR0", coef_test(g4, vcov = "CR0", cluster = dm$idn[cc]))

cat("\n== D. lme / gls: NA rows with na.action = na.omit, subset=, both together (rows of subset scattered through the data)\n")
dl <- d; dl$x[c(3, 17, 40)] <- NA; keepl <- dl$tm <= 4; ccl <- !is.na(dl$x)
one("REFERENCE lme refit on complete rows", coef_test(lme(y ~ trt + x, random = ~ 1 | idf, data = dl[ccl, ]), vcov = "CR2"))
m1 <- lme(y ~ trt + x, random = ~ 1 | idf, data = dl, na.action = na.omit); one("lme na.omit, default cluster", coef_test(m1, vcov = "CR2")); one("lme na.omit, cluster = full-length id", coef_test(m1, vcov = "CR2", cluster = dl$idf))
m1e <- tryCatch(lme(y ~ trt + x, random = ~ 1 | idf, data = dl, na.action = na.exclude), error = function(e) NULL); if (!is.null(m1e)) one("lme na.exclude, default cluster", coef_test(m1e, vcov = "CR2"))
one("REFERENCE lme refit on subset rows (no NA in play)", coef_test(lme(y ~ trt + x, random = ~ 1 | idf, data = d[keepl, ]), vcov = "CR2"))
m2 <- lme(y ~ trt + x, random = ~ 1 | idf, data = d, subset = keepl); one("lme subset= (no NA), default cluster", coef_test(m2, vcov = "CR2"))
one("REFERENCE lme refit on subset & complete rows", coef_test(lme(y ~ trt + x, random = ~ 1 | idf, data = dl[ccl & keepl, ]), vcov = "CR2"))
m3 <- lme(y ~ trt + x, random = ~ 1 | idf, data = dl, subset = keepl, na.action = na.omit); cat("   lme with subset= and na.omit: nobs =", nobs(m3), "; rows used by clubSandwich model_matrix:", nrow((if (WEBR) model_matrix else getFromNamespace("model_matrix", "clubSandwich"))(m3)), "\n")
one("lme subset= + na.omit, default cluster, CR2", coef_test(m3, vcov = "CR2")); one("lme subset= + na.omit, default cluster, CR0", coef_test(m3, vcov = "CR0"))
X_cs <- (if (WEBR) model_matrix else getFromNamespace("model_matrix", "clubSandwich"))(m3); X_true <- model.matrix(~ trt + x, dl[ccl & keepl, ])
cat("   rows of clubSandwich's X identical to the rows the model was fitted to:", isTRUE(all.equal(unname(X_cs), unname(X_true))), "| rows that differ:", if (nrow(X_cs) == nrow(X_true)) sum(rowSums(abs(X_cs - X_true)) > 1e-12) else NA, "of", nrow(X_true), "\n")
one("REFERENCE gls refit on subset & complete rows", coef_test(gls(y ~ trt + x, correlation = corCompSymm(form = ~ 1 | idf), data = dl[ccl & keepl, ]), vcov = "CR2"))
m4 <- gls(y ~ trt + x, correlation = corCompSymm(form = ~ 1 | idf), data = dl, subset = keepl, na.action = na.omit); one("gls subset= + na.omit, default cluster, CR2", coef_test(m4, vcov = "CR2")); one("gls subset= + na.omit, default cluster, CR0", coef_test(m4, vcov = "CR0"))
one("REFERENCE gls refit on complete rows", coef_test(gls(y ~ trt + x, correlation = corCompSymm(form = ~ 1 | idf), data = dl[ccl, ]), vcov = "CR2"))
m5 <- gls(y ~ trt + x, correlation = corCompSymm(form = ~ 1 | idf), data = dl, na.action = na.omit); one("gls na.omit only, default cluster", coef_test(m5, vcov = "CR2"))

cat("\n== E. lme / gls / lmer: cluster not nested within (crossed with) the random-effects grouping\n")
set.seed(602); T8 <- 8; pb <- expand.grid(id = 1:T8, time = 1:T8); pb$x <- rnorm(nrow(pb)); pb$y <- 0.3 * pb$x + rnorm(T8)[pb$id] + 0.5 * rnorm(T8)[pb$time] + rnorm(nrow(pb)); pb <- pb[order(pb$id, pb$time), ]
mb <- lme(y ~ x, random = ~ 1 | id, data = pb)
one("lme ~1|id, default cluster (id)", coef_test(mb, vcov = "CR2")); one("lme ~1|id, cluster = time, balanced 8 x 8, both labelled 1..8", coef_test(mb, vcov = "CR2", cluster = pb$time))
pb$time_l <- letters[pb$time]; one("same, time labelled a..h", coef_test(mb, vcov = "CR2", cluster = pb$time_l)); pb$time10 <- pb$time + 10; one("same, time labelled 11..18", coef_test(mb, vcov = "CR2", cluster = pb$time10))
cat("   what a time-clustered CR2 SE is for this model via the general formula (lm on the lme GLS-transformed data is not available; shown: lm CR2 clustered by time):", sg(coef_test(lm(y ~ x, pb), vcov = "CR2", cluster = pb$time)$SE), "\n")
gb <- gls(y ~ x, correlation = corCompSymm(form = ~ 1 | id), data = pb); one("gls corCompSymm(~1|id), cluster = time (1..8)", coef_test(gb, vcov = "CR2", cluster = pb$time)); one("gls corCompSymm(~1|id), cluster = time (a..h)", coef_test(gb, vcov = "CR2", cluster = pb$time_l))
pu <- pb[-c(1, 2, 3), ]; mu <- lme(y ~ x, random = ~ 1 | id, data = pu); one("lme unbalanced, cluster = time (1..8)", coef_test(mu, vcov = "CR2", cluster = pu$time))
if (requireNamespace("lme4", quietly = TRUE)) { lb <- suppressMessages(lme4::lmer(y ~ x + (1 | id), data = pb)); one("lmer (1|id), cluster = time (1..8)", coef_test(lb, vcov = "CR2", cluster = pb$time))
  one("lmer (1|id), cluster finer than id (id:time halves)", coef_test(lb, vcov = "CR2", cluster = interaction(pb$id, pb$time > 4))) }
one("lme, cluster finer than id", coef_test(mb, vcov = "CR2", cluster = interaction(pb$id, pb$time > 4)))

cat("\n== F. lme / gls: unsorted data and character ids ('10' sorts before '2'); varIdent + corAR1; compare with the fit on sorted data\n")
set.seed(603); d$g2 <- factor(ifelse(d$idn <= 6, "A", "B")); d$y2 <- d$y * ifelse(d$g2 == "A", 1, 2)
dso <- d[order(d$idn, d$tm), ]; dch <- d[order(d$idc, d$tm), ]
fL <- function(dd) lme(y2 ~ trt + x, random = ~ 1 | idc, weights = varIdent(form = ~ 1 | g2), correlation = corAR1(form = ~ tm | idc), data = dd)
a <- one("lme, rows in random order", coef_test(fL(d), vcov = "CR2")); b <- one("lme, sorted by numeric id, tm", coef_test(fL(dso), vcov = "CR2")); c2 <- one("lme, sorted by character id, tm", coef_test(fL(dch), vcov = "CR2"))
one("lme random order, cluster = numeric id vector", coef_test(fL(d), vcov = "CR2", cluster = d$idn))
g_d <- gls(y2 ~ trt + x, weights = varIdent(form = ~ 1 | g2), correlation = corAR1(form = ~ tm | idc), data = d); g_dso <- gls(y2 ~ trt + x, weights = varIdent(form = ~ 1 | g2), correlation = corAR1(form = ~ tm | idc), data = dso); g_dch <- gls(y2 ~ trt + x, weights = varIdent(form = ~ 1 | g2), correlation = corAR1(form = ~ tm | idc), data = dch)
a <- one("gls, rows in random order", coef_test(g_d, vcov = "CR2")); b <- one("gls, sorted by numeric id, tm", coef_test(g_dso, vcov = "CR2")); c2 <- one("gls, sorted by character id, tm", coef_test(g_dch, vcov = "CR2"))
one("gls random order, cluster = numeric id vector", coef_test(g_d, vcov = "CR2", cluster = d$idn))

cat("\n== F2. gls: clubSandwich rebuilds the design matrix by re-evaluating the `data` argument when vcovCR is called (gls.R get_data(), lines 56-90)\n")
fit_in_function <- function(dd) gls(y ~ trt + x, correlation = corCompSymm(form = ~ 1 | idf), data = dd)
gF <- fit_in_function(d); one("gls fitted inside a function, then coef_test at top level", coef_test(gF, vcov = "CR2"))
gl <- lapply(list(d), function(z) gls(y ~ trt + x, correlation = corCompSymm(form = ~ 1 | idf), data = z))[[1]]; one("gls fitted inside lapply()", coef_test(gl, vcov = "CR2"))
work <- d; gW <- gls(y ~ trt + x, correlation = corCompSymm(form = ~ 1 | idf), data = work); refW <- one("REFERENCE gls, data unchanged since the fit", coef_test(gW, vcov = "CR2"))
work <- work[order(work$x), ]; one("same fitted object after the data frame was re-sorted by x", coef_test(gW, vcov = "CR2")); one("  ... CR0", coef_test(gW, vcov = "CR0"))
work <- d; work$x <- work$x * 10; one("same fitted object after x was rescaled in the data frame", coef_test(gW, vcov = "CR2"))
work <- d; lW <- lme(y ~ trt + x, random = ~ 1 | idf, data = work); one("REFERENCE lme, data unchanged", coef_test(lW, vcov = "CR2")); work <- work[order(work$x), ]; one("lme after the data frame was re-sorted (lme stores its data)", coef_test(lW, vcov = "CR2"))

cat("\n== D2. lme with subset= AND na.omit where the row COUNT happens to match (search over random NA positions)\n")
mmf <- if (WEBR) model_matrix else getFromNamespace("model_matrix", "clubSandwich"); found <- FALSE
for (sd_ in 1:300) { set.seed(7000 + sd_); dq <- d; dq$x[sample(N, 3)] <- NA; kq <- dq$tm <= 4; cq <- !is.na(dq$x)
  mq <- tryCatch(lme(y ~ trt + x, random = ~ 1 | idf, data = dq, subset = kq, na.action = na.omit), error = function(e) NULL); if (is.null(mq) || is.null(mq$na.action)) next
  Xc <- tryCatch(mmf(mq), error = function(e) NULL); if (is.null(Xc)) next; Xt <- model.matrix(~ trt + x, dq[cq & kq, ])
  if (nrow(Xc) == nrow(Xt) && !isTRUE(all.equal(unname(Xc), unname(Xt)))) { found <- TRUE; break } }
if (found) { cat("seed", 7000 + sd_, ": nobs", nobs(mq), "; NA rows at", which(!cq), "; rows of clubSandwich X that are not the fitted rows:", sum(rowSums(abs(Xc - Xt)) > 1e-12), "of", nrow(Xt), "\n")
  one("REFERENCE lme refit on subset & complete rows", coef_test(lme(y ~ trt + x, random = ~ 1 | idf, data = dq[cq & kq, ]), vcov = "CR2")); one("lme subset= + na.omit, default cluster, CR2", coef_test(mq, vcov = "CR2")); one("lme subset= + na.omit, default cluster, CR0", coef_test(mq, vcov = "CR0"))
  one("REFERENCE CR0", coef_test(lme(y ~ trt + x, random = ~ 1 | idf, data = dq[cq & kq, ]), vcov = "CR0"))
} else cat("no coincidental case found in 300 draws\n")

cat("\n== G. metafor rma.uni / rma.mv with subset= and a full-length cluster\n")
if (requireNamespace("metafor", quietly = TRUE)) { suppressPackageStartupMessages(library(metafor)); dat <- metadat::dat.konstantopoulos2011; ks <- dat$year > 1980; dat$yi2 <- dat$yi; dat$yi2[c(4, 30)] <- NA
  one("REFERENCE rma.uni refit", coef_test(rma(yi2, vi, mods = ~ year, data = dat[ks & !is.na(dat$yi2), ]), vcov = "CR2", cluster = dat$district[ks & !is.na(dat$yi2)]))
  r1 <- rma(yi2, vi, mods = ~ year, data = dat, subset = ks); one("rma.uni subset= + NA, cluster full length", coef_test(r1, vcov = "CR2", cluster = dat$district)); one("rma.uni subset= + NA, cluster[subset]", coef_test(r1, vcov = "CR2", cluster = dat$district[ks])); one("rma.uni subset= + NA, cluster of fitted length", coef_test(r1, vcov = "CR2", cluster = dat$district[ks & !is.na(dat$yi2)]))
  one("REFERENCE rma.mv refit", coef_test(rma.mv(yi2, vi, mods = ~ year, random = ~ 1 | district/school, data = dat[ks & !is.na(dat$yi2), ]), vcov = "CR2"))
  r2 <- rma.mv(yi2, vi, mods = ~ year, random = ~ 1 | district/school, data = dat, subset = ks); one("rma.mv subset= + NA, default cluster", coef_test(r2, vcov = "CR2")); one("rma.mv subset= + NA, cluster full length", coef_test(r2, vcov = "CR2", cluster = dat$district)); one("rma.mv subset= + NA, cluster[subset]", coef_test(r2, vcov = "CR2", cluster = dat$district[ks]))
} else cat("metafor not installed: skipped\n")
