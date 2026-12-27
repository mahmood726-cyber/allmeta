suppressPackageStartupMessages({ library(jsonlite); library(netmeta); library(metafor) })
cat("netmeta", as.character(packageVersion("netmeta")), "| metafor", as.character(packageVersion("metafor")), "\n")
args <- commandArgs(FALSE); here <- dirname(sub("--file=", "", args[grep("--file=", args)])); out <- file.path(here, "out")
source(file.path(here, "common.R"))
P <- fromJSON(file.path(out, "page_nma_survival.json"), simplifyVector = FALSE)
cc <- 0.5
for (key in names(P)) {
  p <- P[[key]]; parts <- strsplit(key, "|", fixed = TRUE)[[1]]; model <- parts[2]; meth <- parts[3]; case <- parts[1]
  rows <- do.call(rbind, lapply(p$rows, function(r) data.frame(study = r$study, treatment = r$treatment, interval = r$interval, events = r$events, ptime = r$ptime, stringsAsFactors = FALSE)))
  ref <- p$res$globalRef; est_iv <- list()
  for (iv in p$res$intervalIds) {
    d <- rows[rows$interval == iv, ]
    pr <- list()
    for (s in unique(d$study)) { a <- d[d$study == s, ]; a <- a[order(a$treatment), ]; lh <- log((a$events + cc) / a$ptime); v <- 1 / (a$events + cc)
      if (nrow(a) < 2) next
      for (i in 1:(nrow(a) - 1)) for (j in (i + 1):nrow(a)) pr[[length(pr) + 1]] <- data.frame(study = s, t1 = a$treatment[i], t2 = a$treatment[j], est = lh[j] - lh[i], se = sqrt(v[i] + v[j])) }
    pr <- do.call(rbind, pr)
    multiarm <- any(table(pr$study) > 1)
    pg <- p$res$intervals[[iv]]
    label <- paste0("[", case, " ", model, "/", meth, " int ", iv, "]")
    if (model == "re" && meth == "REML" && multiarm) {
      # netmeta's REML uses a diagonal covariance for multi-arm studies, the page (and metafor::rma.mv here) the full CS one: see below
      next }
    nm <- suppressWarnings(netmeta(TE = -pr$est, seTE = pr$se, treat1 = pr$t1, treat2 = pr$t2, studlab = pr$study, sm = "HR", reference.group = ref,
                                   method.tau = meth, common = TRUE, random = TRUE, details.chkmultiarm = FALSE))
    TE <- if (model == "fe") nm$TE.common else nm$TE.random; SE <- if (model == "fe") nm$seTE.common else nm$seTE.random
    for (t in names(pg$effects)) {
      add_claim(paste0("nma:", case), paste(label, t, "vs", ref, "log HR"), pg$effects[[t]]$logHR, TE[t, ref], 1e-6, paste0("netmeta ", as.character(packageVersion("netmeta"))))
      add_claim(paste0("nma:", case), paste(label, t, "vs", ref, "SE"), pg$effects[[t]]$se, SE[t, ref], 1e-6, paste0("netmeta ", as.character(packageVersion("netmeta"))))
      est_iv[[paste(iv, t)]] <- c(TE[t, ref], SE[t, ref], t) }
    if (model == "re") add_claim(paste0("nma:", case), paste(label, "tau2"), pg$tau2, nm$tau^2, 1e-6, paste0("netmeta ", as.character(packageVersion("netmeta"))))
  }
  if (!(model == "re" && meth == "REML" && any(sapply(split(rows, paste(rows$interval, rows$study)), nrow) > 2))) {
    # pooled across intervals: inverse-variance average of the interval estimates against the reference (own R, from netmeta's interval values)
    tr <- unique(sapply(est_iv, function(z) z[3]))
    for (t in tr) { z <- est_iv[sapply(est_iv, function(z) z[3] == t)]; y <- as.numeric(sapply(z, `[`, 1)); w <- 1 / as.numeric(sapply(z, `[`, 2))^2
      add_claim(paste0("nma:", case), paste0("[", case, " ", model, "/", meth, "] pooled ", t, " vs ", ref, " log HR"), p$res$pooled[[t]]$logHR, sum(w * y) / sum(w), 1e-6, "inverse-variance average of netmeta interval estimates (independent R)")
      add_claim(paste0("nma:", case), paste0("[", case, " ", model, "/", meth, "] pooled ", t, " vs ", ref, " SE"), p$res$pooled[[t]]$se, sqrt(1 / sum(w)), 1e-6, "inverse-variance average of netmeta interval estimates (independent R)") }
  }
}
# REML with a three-arm study: metafor rma.mv with the full multi-arm covariance (tau^2/2 off-diagonal, struct CS rho = .5), per interval
for (key in grep("synthetic.*re\\|REML", names(P), value = TRUE)) {
  p <- P[[key]]; ref <- p$res$globalRef
  rows <- do.call(rbind, lapply(p$rows, function(r) data.frame(study = r$study, treatment = r$treatment, interval = r$interval, events = r$events, ptime = r$ptime, stringsAsFactors = FALSE)))
  for (iv in p$res$intervalIds) {
    d <- rows[rows$interval == iv, ]; trts <- sort(unique(d$treatment)); nonref <- setdiff(trts, ref)
    yi <- c(); Vl <- list(); X <- NULL; st <- c(); cn <- c()
    for (s in unique(d$study)) { a <- d[d$study == s, ]; a <- a[order(a$treatment), ]; base <- a[1, ]; oth <- a[-1, ]
      lh <- function(z) log((z$events + cc) / z$ptime); vv <- function(z) 1 / (z$events + cc)
      y <- lh(oth) - lh(base); V <- matrix(vv(base), nrow(oth), nrow(oth)); diag(V) <- vv(base) + vv(oth)
      Xs <- t(sapply(seq_len(nrow(oth)), function(i) { x <- setNames(rep(0, length(nonref)), nonref); if (oth$treatment[i] != ref) x[oth$treatment[i]] <- x[oth$treatment[i]] + 1; if (base$treatment != ref) x[base$treatment] <- x[base$treatment] - 1; x }))
      yi <- c(yi, y); Vl[[s]] <- V; X <- rbind(X, Xs); st <- c(st, rep(s, nrow(oth))); cn <- c(cn, seq_len(nrow(oth))) }
    V <- bldiag(Vl)
    m <- rma.mv(yi, V, mods = ~ X - 1, random = ~ factor(cn) | st, struct = "CS", rho = 0.5, method = "REML")
    pg <- p$res$intervals[[iv]]
    for (t in nonref) {
      add_claim("nma:synthetic_4trt_3arm", paste0("[REML multi-arm int ", iv, "] ", t, " vs ", ref, " log HR"), pg$effects[[t]]$logHR, unname(coef(m)[paste0("X", t)]), 1e-5, "metafor rma.mv (CS, rho 0.5, REML)")
      add_claim("nma:synthetic_4trt_3arm", paste0("[REML multi-arm int ", iv, "] ", t, " vs ", ref, " SE"), pg$effects[[t]]$se, unname(m$se[paste0("X", t) == names(coef(m))]), 1e-5, "metafor rma.mv (CS, rho 0.5, REML)") }
    add_claim("nma:synthetic_4trt_3arm", paste0("[REML multi-arm int ", iv, "] tau2"), pg$tau2, m$tau2[1], 1e-5, "metafor rma.mv (CS, rho 0.5, REML)")
  }
}
d <- write_claims(file.path(out, "claims_nma_survival.csv"))
