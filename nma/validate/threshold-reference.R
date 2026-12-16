# Reference values for the "Threshold analysis" panel of the nma page (nma/threshold.js).
# nmathresh 0.1.6 nma_thresh(); netmeta for the network estimates.
#   Rscript threshold-reference.R > thr.out ; node threshold-reference-build.mjs thr.out
# NMATHRESH_SRC: folder of the nmathresh source (its R/ and data/ are read), or empty to use the installed package.
src <- Sys.getenv("NMATHRESH_SRC")
suppressMessages({ library(netmeta); library(Matrix) })
if (src == "") { suppressMessages(library(nmathresh)); data(Thrombo.post.summary); data(Thrombo.post.cov); ext <- system.file("extdata", package = "nmathresh")
} else {
  for (f in c("indexing.R", "nma_thresh.R")) source(file.path(src, "R", f))
  for (f in list.files(file.path(src, "data"), full.names = TRUE)) load(f)
  ext <- file.path(src, "inst", "extdata")
}
num <- function(x) paste(vapply(as.numeric(x), function(v) if (is.na(v)) "null" else if (is.infinite(v)) (if (v > 0) "\"Inf\"" else "\"-Inf\"") else sprintf("%.17g", v), ""), collapse = ",")
str1 <- function(x) paste0("\"", gsub("[\r\n]+", " ", gsub("\"", "'", x)), "\"")
strs <- function(x) paste(vapply(as.character(x), str1, ""), collapse = ",")
mat <- function(M) { M <- as.matrix(M); paste0("[", paste(apply(M, 1, function(r) paste0("[", num(r), "]")), collapse = ","), "]") }
quiet <- function(expr) suppressMessages(suppressWarnings(expr))
run <- function(args) {
  r <- try(quiet(do.call(nma_thresh, args)), silent = TRUE)
  if (inherits(r, "try-error")) return(sprintf("\"error\":%s", str1(conditionMessage(attr(r, "condition")))))
  t <- r$thresholds
  sprintf("\"kstar\":[%s],\"lo\":[%s],\"hi\":[%s],\"loNew\":[%s],\"hiNew\":[%s]", strs(r$kstar), num(t$lo), num(t$hi), strs(t$lo.newkstar), strs(t$hi.newkstar))
}
optjson <- function(o) sprintf("{\"optMax\":%s,\"trtRank\":%d,\"mcid\":%s,\"mcidType\":\"%s\",\"trtSub\":%s}", tolower(o$opt.max), o$trt.rank, num(o$mcid), o$mcid.type,
                               if (is.null(o$trt.sub)) "null" else paste0("[", strs(o$trt.sub), "]"))
grid <- function(K, d, trt) {
  g <- list(); m1 <- signif(0.15 * max(abs(d)), 2); m2 <- signif(0.6 * max(abs(d)), 2)
  for (om in c(TRUE, FALSE)) {
    for (rk in seq_len(min(K, 3))) g[[length(g) + 1]] <- list(opt.max = om, trt.rank = rk, mcid = 0, mcid.type = "decision", trt.sub = NULL)
    for (mc in c(m1, m2)) for (mt in c("decision", "change")) g[[length(g) + 1]] <- list(opt.max = om, trt.rank = 1, mcid = mc, mcid.type = mt, trt.sub = NULL)
    g[[length(g) + 1]] <- list(opt.max = om, trt.rank = 2, mcid = m1, mcid.type = "change", trt.sub = NULL)
    if (K >= 4) {
      sub <- trt[seq(1, K, by = 2)]
      g[[length(g) + 1]] <- list(opt.max = om, trt.rank = 1, mcid = 0, mcid.type = "decision", trt.sub = sub)
      g[[length(g) + 1]] <- list(opt.max = om, trt.rank = 2, mcid = 0, mcid.type = "decision", trt.sub = sub)
      g[[length(g) + 1]] <- list(opt.max = om, trt.rank = 1, mcid = m1, mcid.type = "decision", trt.sub = sub)
    }
  }
  g
}

## ---- A. the package's own example: thrombolytics, study level (vignette) ----
dw <- read.delim(file.path(ext, "Thrombo_data.txt")); n <- nrow(dw)
dw$lor.1 <- with(dw, log(r.2 * (n.1 - r.1) / ((n.2 - r.2) * r.1))); dw$k.1 <- dw$t.2; dw$b.1 <- dw$t.1
dw$lor.2 <- with(dw, log(r.3 * (n.1 - r.1) / ((n.3 - r.3) * r.1))); dw$k.2 <- dw$t.3; dw$b.2 <- ifelse(is.na(dw$k.2), NA, dw$t.1)
Vd <- vector("list", n)
for (i in 1:n) with(dw, {
  if (n_arms[i] == 2) Vd[[i]] <<- 1 / r.1[i] + 1 / r.2[i] + 1 / (n.1[i] - r.1[i]) + 1 / (n.2[i] - r.2[i])
  else { v1 <- 1 / r.1[i] + 1 / r.2[i] + 1 / (n.1[i] - r.1[i]) + 1 / (n.2[i] - r.2[i]); v2 <- 1 / r.1[i] + 1 / r.3[i] + 1 / (n.1[i] - r.1[i]) + 1 / (n.3[i] - r.3[i])
         c1 <- 1 / r.1[i] + 1 / (n.1[i] - r.1[i]); Vd[[i]] <<- matrix(c(v1, c1, c1, v2), 2) }
})
V <- as.matrix(bdiag(Vd))
dl <- reshape(dw, varying = c("lor.1", "b.1", "k.1", "lor.2", "b.2", "k.2"), timevar = "c", idvar = "studyID", direction = "long")
dl <- dl[order(dl$studyID, dl$c, dl$b, na.last = NA), ]
N <- nrow(dl); K <- length(unique(c(dl$b, dl$k)))
X <- matrix(0, N, K - 1); for (i in 1:N) { X[i, dl$k[i] - 1] <- 1; if (dl$b[i] != 1) X[i, dl$b[i] - 1] <- -1 }
md <- Thrombo.post.summary$statistics[1:(K - 1), "Mean"]
cat(sprintf("EXIN {\"name\":\"thrombo\",\"meanDk\":[%s],\"lhood\":%s,\"post\":%s,\"X\":%s,\"y\":[%s],\"study\":[%s],\"k\":[%s],\"b\":[%s]}\n", num(md), mat(V), mat(Thrombo.post.cov), mat(X), num(dl$lor), num(dl$studyID), num(dl$k), num(dl$b)))
for (o in grid(K, md, 1:K)) cat(sprintf("EX {\"name\":\"thrombo\",\"opts\":%s,%s}\n", optjson(o), run(c(list(mean.dk = md, lhood = V, post = Thrombo.post.cov, nmatype = "fixed", X = X), o))))

## ---- B. networks from netmeta: estimates against netmeta, thresholds against nma_thresh ----
build <- function(d, tau2 = 0) {          # d: studlab, treat1, treat2, TE (treat1 against treat2), seTE
  trt <- sort(unique(c(d$treat1, d$treat2)), method = "radix"); K <- length(trt)
  st <- unique(d$studlab); y <- k <- b <- sl <- NULL; blocks <- list()
  for (s in st) {
    ds <- d[d$studlab == s, ]; A <- trt[trt %in% c(ds$treat1, ds$treat2)]; base <- A[1]
    get <- function(a, bb) { i <- which(ds$treat1 == a & ds$treat2 == bb); if (length(i)) return(c(ds$TE[i], ds$seTE[i]^2)); i <- which(ds$treat1 == bb & ds$treat2 == a); c(-ds$TE[i], ds$seTE[i]^2) }
    vv <- sapply(A[-1], function(a) get(a, base)[2]); yy <- sapply(A[-1], function(a) get(a, base)[1])
    B <- diag(vv + tau2, length(vv))
    if (length(A) > 2) {                   # variance of the baseline arm: (v_ab + v_ac - v_bc) / 2, averaged over pairs
      s0 <- NULL
      for (i in 2:(length(A) - 1)) for (j in (i + 1):length(A)) s0 <- c(s0, (get(A[i], base)[2] + get(A[j], base)[2] - get(A[j], A[i])[2]) / 2)
      B[upper.tri(B)] <- mean(s0) + tau2 / 2; B[lower.tri(B)] <- mean(s0) + tau2 / 2
    }
    blocks[[length(blocks) + 1]] <- B; y <- c(y, yy); k <- c(k, A[-1]); b <- c(b, rep(base, length(A) - 1)); sl <- c(sl, rep(s, length(A) - 1))
  }
  V <- as.matrix(bdiag(blocks)); N <- length(y); X <- matrix(0, N, K - 1)
  for (i in 1:N) { X[i, match(k[i], trt) - 1] <- 1; if (b[i] != trt[1]) X[i, match(b[i], trt) - 1] <- -1 }
  post <- solve(t(X) %*% solve(V) %*% X); list(trt = trt, K = K, y = y, V = V, X = X, post = post, d = as.vector(post %*% t(X) %*% solve(V) %*% y), k = k, b = b, study = sl)
}
sets <- list()
add <- function(name, d, note) { d <- data.frame(studlab = as.character(d$studlab), treat1 = as.character(d$treat1), treat2 = as.character(d$treat2), TE = d$TE, seTE = d$seTE, stringsAsFactors = FALSE)
  d <- d[!is.na(d$TE) & !is.na(d$seTE), ]
  # a study must keep every comparison between its arms: drop the studies that lost one to a missing value
  for (s in unique(d$studlab)) { i <- d$studlab == s; m <- length(unique(c(d$treat1[i], d$treat2[i]))); if (sum(i) != m * (m - 1) / 2) d <- d[!i, ] }
  sets[[name]] <<- list(name = name, d = d, note = note) }
data(Senn2013); add("Senn2013", with(Senn2013, data.frame(studlab, treat1, treat2, TE, seTE)), "Glucose-lowering drugs, mean difference in HbA1c (netmeta Senn2013)")
data(smokingcessation); add("smokingcessation", quiet(pairwise(list(treat1, treat2, treat3), event = list(event1, event2, event3), n = list(n1, n2, n3), data = smokingcessation, sm = "OR")), "Smoking cessation, log odds ratio (netmeta smokingcessation)")
data(Dong2013); add("Dong2013", quiet(pairwise(treatment, death, randomized, studlab = id, data = Dong2013, sm = "OR")), "Inhaled drugs in COPD, deaths, log odds ratio (netmeta Dong2013)")
data(Woods2010); add("Woods2010", quiet(pairwise(treatment, event = r, n = N, studlab = author, data = Woods2010, sm = "OR")), "COPD, deaths, log odds ratio (netmeta Woods2010)")
data(Franchini2012); add("Franchini2012", quiet(pairwise(list(Treatment1, Treatment2, Treatment3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = Franchini2012, studlab = Study, sm = "MD")), "Parkinson's disease, mean off-time reduction (netmeta Franchini2012)")
data(Linde2015); add("Linde2015", quiet(pairwise(list(treatment1, treatment2, treatment3), event = list(resp1, resp2, resp3), n = list(n1, n2, n3), studlab = id, data = Linde2015, sm = "OR")), "Depression in primary care, response, log odds ratio (netmeta Linde2015)")
data(Stowe2010); add("Stowe2010", quiet(pairwise(list(t1, t2, t3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = Stowe2010, studlab = study, sm = "MD")), "Parkinson's disease adjuvant treatment (netmeta Stowe2010)")
# constructed: ties and a study with no influence on the choice
add("tied", data.frame(studlab = c("s1", "s2", "s3", "s4"), treat1 = c("B", "C", "D", "D"), treat2 = c("A", "A", "A", "C"), TE = c(0.5, 0.5, 0.2, -0.3), seTE = c(0.2, 0.2, 0.25, 0.3)), "constructed: B and C estimated exactly equal")
add("two", data.frame(studlab = c("s1", "s2", "s3"), treat1 = c("B", "B", "B"), treat2 = c("A", "A", "A"), TE = c(0.3, 0.1, 0.45), seTE = c(0.1, 0.2, 0.15)), "constructed: two treatments, three studies")
for (s in sets) {
  d <- s$d
  cat(sprintf("SET {\"name\":%s,\"note\":%s,\"study\":[%s],\"t1\":[%s],\"t2\":[%s],\"te\":[%s],\"se\":[%s]}\n", str1(s$name), str1(s$note), strs(d$studlab), strs(d$treat1), strs(d$treat2), num(d$TE), num(d$seTE)))
  f <- try(build(d), silent = TRUE)
  if (inherits(f, "try-error")) { cat(sprintf("NM {\"set\":%s,\"error\":%s}\n", str1(s$name), str1(conditionMessage(attr(f, "condition"))))); next }
  nm <- try(quiet(netmeta(TE, seTE, treat1, treat2, studlab, data = d, reference.group = f$trt[1], tol.multiarm = 1, tol.multiarm.se = 1)), silent = TRUE)
  if (inherits(nm, "try-error")) { cat(sprintf("NM {\"set\":%s,\"error\":%s}\n", str1(s$name), str1(conditionMessage(attr(nm, "condition"))))); next }
  fr <- build(d, nm$tau^2)
  cat(sprintf("NM {\"set\":%s,\"trt\":[%s],\"d\":[%s],\"se\":[%s],\"tau2\":%s,\"dR\":[%s],\"seR\":[%s],\"own\":{\"d\":[%s],\"se\":[%s],\"dR\":[%s],\"seR\":[%s]},\"pstudy\":[%s],\"pk\":[%s],\"pb\":[%s],\"py\":[%s]}\n", str1(s$name), strs(f$trt),
              num(nm$TE.common[f$trt[-1], f$trt[1]]), num(nm$seTE.common[f$trt[-1], f$trt[1]]), num(nm$tau^2), num(nm$TE.random[f$trt[-1], f$trt[1]]), num(nm$seTE.random[f$trt[-1], f$trt[1]]),
              num(f$d), num(sqrt(diag(f$post))), num(fr$d), num(sqrt(diag(fr$post))), strs(f$study), strs(f$k), strs(f$b), num(f$y)))
  for (t2 in list(0, nm$tau^2)) {
    ff <- if (t2 == 0) f else fr
    for (o in grid(ff$K, ff$d, ff$trt))
      cat(sprintf("TH {\"set\":%s,\"tau2\":%s,\"opts\":%s,%s}\n", str1(s$name), num(t2), optjson(o), run(c(list(mean.dk = ff$d, lhood = ff$V, post = ff$post, nmatype = "fixed", X = ff$X, trt.code = ff$trt), o))))
    if (t2 == 0 && nm$tau == 0) break
  }
}

## ---- C. synthetic inputs for the random-effects form and for infinite variances (seed 20261216) ----
set.seed(20261216)
rpd <- function(n) { A <- matrix(rnorm(n * n), n); crossprod(A) / n + diag(runif(n, 0.05, 0.3), n) }
id <- 0
for (K in c(3, 4, 6)) for (N in c(K + 1, 2 * K)) for (m in c(0, 2)) {
  id <- id + 1; nd <- N; post <- rpd(K - 1 + nd + m); lh <- rpd(N); md <- round(rnorm(K - 1, 0, 0.5), 3)
  dd <- diag(N); mu <- if (m > 0) matrix(rnorm(N * m), N, m) else NULL
  cat(sprintf("SYNIN {\"id\":%d,\"type\":\"random\",\"meanDk\":[%s],\"lhood\":%s,\"post\":%s,\"muDesign\":%s}\n", id, num(md), mat(lh), mat(post), if (is.null(mu)) "null" else mat(mu)))
  for (o in grid(K, md, 1:K)) cat(sprintf("SYN {\"id\":%d,\"opts\":%s,%s}\n", id, optjson(o), run(c(list(mean.dk = md, lhood = lh, post = post, nmatype = "random", mu.design = mu), o))))
}
for (K in c(3, 5)) {                      # fixed effects, diagonal likelihood with infinite variances (as recon_vcov gives)
  id <- id + 1; N <- K + 2; X <- matrix(0, N, K - 1); for (i in 1:N) { a <- sample(0:(K - 1), 2); if (a[1] > 0) X[i, a[1]] <- 1; if (a[2] > 0) X[i, a[2]] <- -1 }
  X[1:(K - 1), ] <- diag(K - 1); v <- runif(N, 0.02, 0.2); v[N] <- Inf; lh <- diag(v)
  post <- solve(t(X) %*% diag(1 / v) %*% X); md <- round(rnorm(K - 1, 0, 0.5), 3)
  cat(sprintf("SYNIN {\"id\":%d,\"type\":\"fixed\",\"meanDk\":[%s],\"lhood\":%s,\"post\":%s,\"X\":%s}\n", id, num(md), mat(lh), mat(post), mat(X)))
  for (o in grid(K, md, 1:K)) cat(sprintf("SYN {\"id\":%d,\"opts\":%s,%s}\n", id, optjson(o), run(c(list(mean.dk = md, lhood = lh, post = post, nmatype = "fixed", X = X), o))))
}
cat("DONE\n")
