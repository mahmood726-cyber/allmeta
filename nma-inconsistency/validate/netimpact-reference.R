# nma-inconsistency: reference for the "Impact of single studies and pairwise meta-analyses" panel (net-impact.js).
# netmeta 3.4-0 netimpact() and netpairwise() on netmeta's own data sets and seeded simulated networks.
# Run: Rscript netimpact-reference.R > netimpact-reference.json   (ALM_OUT=<file> writes there; NI_ONLY=<id,id> runs those networks only)
# netimpact: impact.common / impact.random at the network's DerSimonian-Laird tau (netmeta default) and, as a second
#   setting (networks up to 20 studies), at a preset tau (netmeta(tau.preset = half the median SE)); netimpact passes tau.preset = x$tau to every refit.
# netpairwise: method.tau DL (netmeta default), REML and ML; REML/ML with control = list(threshold = 1e-13, maxiter = 10000)
#   handed through to metafor, so the reference is converged (the threshold used is stored as "control").
suppressMessages(library(netmeta))
vec <- function(x) paste0("[", paste(ifelse(is.na(unname(x)) | !is.finite(unname(x)), "null", formatC(unname(x), digits = 17, format = "g")), collapse = ","), "]")
num <- function(x) if (length(x) != 1 || is.na(x) || !is.finite(x)) "null" else formatC(unname(x), digits = 17, format = "g")
str1 <- function(x) paste0("\"", gsub("\"", "\\\\\"", gsub("\\\\", "\\\\\\\\", x)), "\"")
strs <- function(x) if (length(x) == 0) "[]" else paste0("[", paste(str1(x), collapse = ","), "]")
obj <- function(...) { a <- list(...); paste0("{", paste(paste0("\"", names(a), "\":", unlist(a)), collapse = ","), "}") }
mat <- function(M) paste0("[", paste(apply(M, 1, vec), collapse = ","), "]")

nets <- list()
only <- strsplit(Sys.getenv("NI_ONLY"), ",", fixed = TRUE)[[1]]
add <- function(id, expr) { if (length(only) && !(id %in% only)) return(invisible(NULL)); r <- tryCatch(suppressWarnings(expr), error = function(e) { message(id, ": ", conditionMessage(e)); NULL }); if (!is.null(r)) nets[[id]] <<- r }
data(Senn2013); add("Senn2013", netmeta(TE, seTE, treat1, treat2, studlab, data = Senn2013, sm = "MD"))
data(Linde2016); add("Linde2016", netmeta(lnOR, selnOR, treat1, treat2, id, data = Linde2016, sm = "OR"))
data(smokingcessation); pw <- pairwise(list(treat1, treat2, treat3), event = list(event1, event2, event3), n = list(n1, n2, n3), data = smokingcessation, sm = "OR"); add("smokingcessation", netmeta(pw))
# Dong2013 is not used: netmeta() stops on it (studies left without an estimable comparison).
data(Woods2010); pw <- pairwise(treatment, event = r, n = N, studlab = author, data = Woods2010, sm = "OR"); add("Woods2010", netmeta(pw))
data(Franchini2012); pw <- pairwise(list(Treatment1, Treatment2, Treatment3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = Franchini2012, studlab = Study); add("Franchini2012", netmeta(pw))
data(parkinson); pw <- pairwise(list(Treatment1, Treatment2, Treatment3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = parkinson, studlab = Study); add("parkinson", netmeta(pw))
data(Baker2009); pw <- pairwise(treatment, exac, total, studlab = paste(study, year), data = Baker2009, sm = "OR"); add("Baker2009", netmeta(pw))
data(Gurusamy2011); pw <- pairwise(treatment, death, n, studlab = study, data = Gurusamy2011, sm = "OR"); add("Gurusamy2011", netmeta(pw))
data(Stowe2010); pw <- pairwise(list(t1, t2, t3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = Stowe2010, studlab = study); add("Stowe2010", netmeta(pw))
data(dietaryfat); pw <- pairwise(list(treat1, treat2, treat3), list(d1, d2, d3), time = list(years1, years2, years3), studlab = ID, data = dietaryfat, sm = "IRR"); add("dietaryfat", netmeta(pw))
data(Linde2015); pw <- pairwise(list(treatment1, treatment2, treatment3), event = list(resp1, resp2, resp3), n = list(n1, n2, n3), studlab = id, data = Linde2015, sm = "OR"); add("Linde2015", netmeta(pw))
sim <- function(id, seed, ntrt, nstud, multi, tau) {
  set.seed(seed); trts <- LETTERS[seq_len(ntrt)]; eff <- setNames(c(0, round(rnorm(ntrt - 1, 0, 0.4), 2)), trts); rows <- list()
  for (s in seq_len(nstud)) {
    k <- if (s <= multi) sample(3:4, 1) else 2
    arms <- if (s < ntrt && k == 2) trts[c(s, s + 1)] else sort(sample(trts, k))
    v <- runif(k, 0.01, 0.06); y <- eff[arms] + rnorm(k, 0, sqrt(v)) + c(0, rep(rnorm(1, 0, tau), k - 1))
    for (i in 1:(k - 1)) for (j in (i + 1):k) rows[[length(rows) + 1]] <- data.frame(studlab = sprintf("S%02d", s), treat1 = arms[i], treat2 = arms[j], TE = round(y[i] - y[j], 4), seTE = round(sqrt(v[i] + v[j]), 4), stringsAsFactors = FALSE)
  }
  d <- do.call(rbind, rows); add(id, netmeta(d$TE, d$seTE, d$treat1, d$treat2, d$studlab))
}
sim("sim-5t-2arm", 31, 5, 16, 0, 0.15); sim("sim-6t-multi", 32, 6, 20, 6, 0.2); sim("sim-4t-homog", 33, 4, 10, 2, 0); sim("sim-8t-multi", 34, 8, 30, 8, 0.3); sim("sim-3t", 35, 3, 7, 1, 0.1); sim("sim-7t-2arm", 36, 7, 14, 0, 0.4)

# netimpact refits the network once per study; in webR the two largest networks (Linde2016, 93 studies; Linde2015) would
# take hours, so networks above NI_MAXK studies (default 30: Linde2016, Linde2015, Dong2013, Baker2009) enter the
# netpairwise check only.
maxk <- as.numeric(Sys.getenv("NI_MAXK", "30"))
maxk2 <- as.numeric(Sys.getenv("NI_PRESET_MAXK", "20"))   # second setting (preset tau): networks up to 20 studies
# netimpact() takes the standard errors of the refits from netmeta's seTE.common / seTE.random. In netmeta 3.4 these go
# through MASS::ginv(Cov0), which drops every contrast whose variance is below sqrt(.Machine$double.eps) times the largest
# variance; with one SE set to 1000 * max(SE) this silently removes all studies with SE < 0.122 * max(SE) from the refit
# (dietaryfat: "2 DART" 0.792 instead of 0.162). The same refits also carry Lplus.matrix.*, which is not affected:
# "common_lplus" / "random_lplus" are netimpact's formula on the standard errors taken from Lplus (the correct values).
seL <- function(L) { n <- nrow(L); R <- matrix(0, n, n); for (i in 1:n) for (j in 1:n) R[i, j] <- L[i, i] + L[j, j] - 2 * L[i, j]; R[R < 0] <- 0; netmeta:::lowertri(sqrt(R)) }
imp <- function(net) { if (net$k > maxk) return("null"); ni <- suppressWarnings(netimpact(net))
  ex <- function(m) { M <- t(sapply(net$studies, function(s) { x <- 1 - (seL(net[[paste0("Lplus.matrix.", m)]]) / seL(ni$nets[[s]][[paste0("Lplus.matrix.", m)]]))^2; x[abs(x) < .Machine$double.eps^0.5] <- 0; x })); M }
  obj(tau = num(net$tau), seTE_ignore = num(ni$seTE.ignore), studies = strs(rownames(ni$impact.common)), comparisons = strs(colnames(ni$impact.common)), common = mat(ni$impact.common), random = mat(ni$impact.random), common_lplus = mat(ex("common")), random_lplus = mat(ex("random"))) }
pwise <- function(net, method) {
  ctl <- "none"
  np <- if (method == "DL") suppressWarnings(netpairwise(net, method.tau = method, common = TRUE, random = TRUE)) else {
    # converged reference (threshold 1e-13). On Baker2009 (Placebo vs Salmeterol, 15 studies) metafor's Fisher scoring
    # does not converge, with this control or with metafor's defaults, and netpairwise() stops with an error; the
    # step is then halved (stepadj = 0.5), which converges. The control used is stored.
    r <- NULL
    for (sa in c(1, 0.5, 0.25)) { r <- tryCatch(suppressWarnings(netpairwise(net, method.tau = method, common = TRUE, random = TRUE, control = list(threshold = 1e-13, maxiter = 10000, stepadj = sa))), error = function(e) NULL); if (!is.null(r)) { ctl <- paste("threshold 1e-13, stepadj", sa); break } }
    if (is.null(r)) stop("Fisher scoring did not converge")
    r }
  f <- function(n) vec(np[[n]])
  obj(control = str1(ctl), comparisons = strs(np$subgroup.levels), k = f("k.w"), TE_common = f("TE.common.w"), se_common = f("seTE.common.w"), lower_common = f("lower.common.w"), upper_common = f("upper.common.w"), p_common = f("pval.common.w"),
      TE_random = f("TE.random.w"), se_random = f("seTE.random.w"), lower_random = f("lower.random.w"), upper_random = f("upper.random.w"), p_random = f("pval.random.w"),
      tau2 = f("tau2.w"), Q = f("Q.w"), df_Q = f("df.Q.w"), p_Q = f("pval.Q.w"), I2 = f("I2.w"), lower_I2 = f("lower.I2.w"), upper_I2 = f("upper.I2.w"))
}
# ALM_PARTS=<dir>: every network's result is kept in a file there and reused, so an interrupted run can be resumed.
cached <- function(key, f) { dir <- Sys.getenv("ALM_PARTS"); if (!nzchar(dir)) return(f()); fn <- file.path(dir, paste0(gsub("[^A-Za-z0-9_.+-]", "-", key), ".json")); if (file.exists(fn)) return(paste(readLines(fn), collapse = "")); r <- f(); writeLines(r, fn); r }
cases <- character(0)
nets <- nets[order(sapply(nets, function(n) n$k * n$m))]   # small networks first
for (id in names(nets)) cases <- c(cases, cached(id, function() {
  net <- nets[[id]]
  message(id, " k=", net$k, " n=", net$n)
  tp <- round(0.5 * median(net$seTE), 4)
  net2 <- if (net$k > maxk2) NULL else suppressWarnings(netmeta(net$TE, net$seTE, net$treat1, net$treat2, net$studlab, tau.preset = tp))
  pw <- sapply(c("DL", "REML", "ML"), function(m) tryCatch(pwise(net, m), error = function(e) obj(error = str1(conditionMessage(e)))))
  obj(id = str1(id), k = num(net$k), n = num(net$n), m = num(net$m), sep_trts = str1(net$sep.trts),
    input = obj(studlab = strs(net$studlab), treat1 = strs(net$treat1), treat2 = strs(net$treat2), TE = vec(net$TE), seTE = vec(net$seTE)),
    tau = num(net$tau), impact = imp(net), tau_preset = num(tp), impact_preset = if (is.null(net2)) "null" else imp(net2),
    pairwise = obj(DL = pw[["DL"]], REML = pw[["REML"]], ML = pw[["ML"]]))
}))
out <- obj(provenance = obj(script = str1("nma-inconsistency/validate/netimpact-reference.R"), R = str1(paste(R.version$major, R.version$minor, sep = ".")), netmeta = str1(as.character(packageVersion("netmeta"))), meta = str1(as.character(packageVersion("meta"))), metafor = str1(as.character(packageVersion("metafor")))),
  cases = paste0("[", paste(cases, collapse = ","), "]"))
f <- Sys.getenv("ALM_OUT"); if (nzchar(f)) writeLines(out, f) else cat(out, "\n")
