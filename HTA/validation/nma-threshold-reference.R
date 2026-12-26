# Reference values for the NMA threshold analysis of the HTA page
# (HTA/src/engine/frontierMeta.js ThresholdAnalysis.phillippoThreshold, core in HTA/src/engine/nmaThreshold.js).
#   nmathresh 0.1.6 nma_thresh(); netmeta for the network estimates and the DerSimonian-Laird tau2.
#   Rscript nma-threshold-reference.R > thr.out ; node nma-threshold-reference-build.mjs thr.out
# NMATHRESH_SRC: folder of the nmathresh source (R/indexing.R and R/nma_thresh.R are sourced), or empty to use the installed package.
src <- Sys.getenv("NMATHRESH_SRC")
suppressMessages({ library(netmeta); library(Matrix) })
if (src == "") suppressMessages(library(nmathresh)) else for (f in c("indexing.R", "nma_thresh.R")) source(file.path(src, "R", f))
num <- function(x) paste(vapply(as.numeric(x), function(v) if (is.na(v)) "null" else if (is.infinite(v)) (if (v > 0) "\"Inf\"" else "\"-Inf\"") else sprintf("%.17g", v), ""), collapse = ",")
str1 <- function(x) paste0("\"", gsub("[\r\n]+", " ", gsub("\"", "'", x)), "\"")
strs <- function(x) paste(vapply(as.character(x), str1, ""), collapse = ",")
quiet <- function(expr) suppressMessages(suppressWarnings(expr))

# the data points and their covariance, built here independently of the page:
# one comparison with the study's baseline arm per further arm; multi-arm studies share the baseline arm's variance
build <- function(d, tau2 = 0) {
  trt <- sort(unique(c(d$treat1, d$treat2)), method = "radix"); K <- length(trt)
  y <- k <- b <- sl <- NULL; blocks <- list()
  for (s in unique(d$studlab)) {
    ds <- d[d$studlab == s, ]; A <- trt[trt %in% c(ds$treat1, ds$treat2)]; base <- A[1]
    get <- function(a, bb) { i <- which(ds$treat1 == a & ds$treat2 == bb); if (length(i)) return(c(ds$TE[i], ds$seTE[i]^2)); i <- which(ds$treat1 == bb & ds$treat2 == a); c(-ds$TE[i], ds$seTE[i]^2) }
    vv <- sapply(A[-1], function(a) get(a, base)[2]); yy <- sapply(A[-1], function(a) get(a, base)[1])
    B <- diag(vv + tau2, length(vv))
    if (length(A) > 2) {
      s0 <- NULL
      for (i in 2:(length(A) - 1)) for (j in (i + 1):length(A)) s0 <- c(s0, (get(A[i], base)[2] + get(A[j], base)[2] - get(A[j], A[i])[2]) / 2)
      B[upper.tri(B)] <- mean(s0) + tau2 / 2; B[lower.tri(B)] <- mean(s0) + tau2 / 2
    }
    blocks[[length(blocks) + 1]] <- B; y <- c(y, yy); k <- c(k, A[-1]); b <- c(b, rep(base, length(A) - 1)); sl <- c(sl, rep(s, length(A) - 1))
  }
  V <- as.matrix(bdiag(blocks)); N <- length(y); X <- matrix(0, N, K - 1)
  for (i in 1:N) { X[i, match(k[i], trt) - 1] <- 1; if (b[i] != trt[1]) X[i, match(b[i], trt) - 1] <- -1 }
  post <- solve(t(X) %*% solve(V) %*% X)
  list(trt = trt, K = K, y = y, V = V, X = X, post = post, d = as.vector(post %*% t(X) %*% solve(V) %*% y), k = k, b = b, study = sl)
}
sets <- list()
add <- function(name, d, note) { d <- data.frame(studlab = as.character(d$studlab), treat1 = as.character(d$treat1), treat2 = as.character(d$treat2), TE = d$TE, seTE = d$seTE, stringsAsFactors = FALSE)
  d <- d[!is.na(d$TE) & !is.na(d$seTE), ]
  for (s in unique(d$studlab)) { i <- d$studlab == s; m <- length(unique(c(d$treat1[i], d$treat2[i]))); if (sum(i) != m * (m - 1) / 2) d <- d[!i, ] }
  sets[[name]] <<- list(name = name, d = d, note = note) }
data(Senn2013); add("Senn2013", with(Senn2013, data.frame(studlab, treat1, treat2, TE, seTE)), "Glucose-lowering drugs, mean difference in HbA1c (netmeta Senn2013)")
data(smokingcessation); add("smokingcessation", quiet(pairwise(list(treat1, treat2, treat3), event = list(event1, event2, event3), n = list(n1, n2, n3), data = smokingcessation, sm = "OR")), "Smoking cessation, log odds ratio (netmeta smokingcessation)")
data(Dong2013); add("Dong2013", quiet(pairwise(treatment, death, randomized, studlab = id, data = Dong2013, sm = "OR")), "Inhaled drugs in COPD, deaths, log odds ratio (netmeta Dong2013)")
data(Woods2010); add("Woods2010", quiet(pairwise(treatment, event = r, n = N, studlab = author, data = Woods2010, sm = "OR")), "COPD, deaths, log odds ratio (netmeta Woods2010)")
data(Franchini2012); add("Franchini2012", quiet(pairwise(list(Treatment1, Treatment2, Treatment3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = Franchini2012, studlab = Study, sm = "MD")), "Parkinson's disease, mean off-time reduction (netmeta Franchini2012)")
data(Linde2015); add("Linde2015", quiet(pairwise(list(treatment1, treatment2, treatment3), event = list(resp1, resp2, resp3), n = list(n1, n2, n3), studlab = id, data = Linde2015, sm = "OR")), "Depression in primary care, response, log odds ratio (netmeta Linde2015)")
data(Stowe2010); add("Stowe2010", quiet(pairwise(list(t1, t2, t3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = Stowe2010, studlab = study, sm = "MD")), "Parkinson's disease adjuvant treatment (netmeta Stowe2010)")
add("two", data.frame(studlab = c("s1", "s2", "s3"), treat1 = c("B", "B", "B"), treat2 = c("A", "A", "A"), TE = c(0.3, 0.1, 0.45), seTE = c(0.1, 0.2, 0.15)), "constructed: two treatments, three studies")

for (s in sets) {
  d <- s$d; f <- build(d)
  nm <- quiet(netmeta(TE, seTE, treat1, treat2, studlab, data = d, reference.group = f$trt[1], tol.multiarm = 1, tol.multiarm.se = 1))
  fr <- build(d, nm$tau^2)
  cat(sprintf("SET {\"name\":%s,\"note\":%s,\"study\":[%s],\"t1\":[%s],\"t2\":[%s],\"te\":[%s],\"se\":[%s],\"trt\":[%s],\"tau2\":%s,\"d\":[%s],\"sed\":[%s],\"dR\":[%s],\"sedR\":[%s]}\n", str1(s$name), str1(s$note), strs(d$studlab), strs(d$treat1), strs(d$treat2), num(d$TE), num(d$seTE),
              strs(f$trt), num(nm$tau^2), num(nm$TE.common[f$trt[-1], f$trt[1]]), num(nm$seTE.common[f$trt[-1], f$trt[1]]), num(nm$TE.random[f$trt[-1], f$trt[1]]), num(nm$seTE.random[f$trt[-1], f$trt[1]])))
  m1 <- signif(0.15 * max(abs(f$d)), 2); m2 <- signif(0.6 * max(abs(f$d)), 2)
  for (t2 in unique(c(0, nm$tau^2))) {
    ff <- if (t2 == 0) f else fr
    for (hi in c(TRUE, FALSE)) for (o in list(c(1, 0), c(2, 0), c(3, 0), c(1, m1), c(1, m2))) {
      if (o[1] > ff$K) next
      r <- try(quiet(nma_thresh(mean.dk = ff$d, lhood = ff$V, post = ff$post, nmatype = "fixed", X = ff$X, trt.code = ff$trt, opt.max = hi, trt.rank = o[1], mcid = o[2], mcid.type = "decision")), silent = TRUE)
      head <- sprintf("\"set\":%s,\"tau2\":%s,\"higher\":%s,\"rank\":%d,\"mcid\":%s", str1(s$name), num(t2), tolower(hi), o[1], num(o[2]))
      if (inherits(r, "try-error")) { cat(sprintf("TH {%s,\"error\":%s}\n", head, str1(conditionMessage(attr(r, "condition"))))); next }
      t <- r$thresholds
      cat(sprintf("TH {%s,\"kstar\":[%s],\"study\":[%s],\"k\":[%s],\"b\":[%s],\"y\":[%s],\"sd\":[%s],\"lo\":[%s],\"hi\":[%s],\"loNew\":[%s],\"hiNew\":[%s]}\n", head, strs(r$kstar), strs(ff$study), strs(ff$k), strs(ff$b), num(ff$y), num(sqrt(diag(ff$V))), num(t$lo), num(t$hi), strs(t$lo.newkstar), strs(t$hi.newkstar)))
    }
  }
}
cat("DONE\n")
