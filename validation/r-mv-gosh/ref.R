# R side of the comparison. Reads inputs.json, writes ref.json. Synthetic inputs only.
suppressMessages({library(jsonlite); library(metafor); library(clubSandwich); library(aod); library(zcurve)})
inp <- fromJSON("inputs.json", simplifyVector = FALSE)
vec <- function(x) as.numeric(unlist(x))
chr <- function(x) as.character(unlist(x))
out <- list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
  clubSandwich = as.character(packageVersion("clubSandwich")), zcurve = as.character(packageVersion("zcurve")),
  aod = as.character(packageVersion("aod"))))

## three-level: rma.mv(yi, vi, random = ~ 1 | cluster/es, REML)
out$threelevel <- lapply(inp$threelevel, function(c) {
  d <- data.frame(yi = vec(c$yi), vi = vec(c$vi), cluster = chr(c$cluster)); d$es <- seq_len(nrow(d))
  f <- rma.mv(yi, vi, random = ~ 1 | cluster/es, data = d, method = "REML")
  list(estimate = unname(coef(f)), se = f$se, sigma2_between = f$sigma2[1], sigma2_within = f$sigma2[2],
       logLik = as.numeric(logLik(f)))
})

## multivariate: within-study correlation rho fixed; the page fixes the between-outcome correlation of the
## random effects at 0.5 and estimates one tau2 per outcome  =>  struct = "HCS", rho = 0.5 fixed
out$multivariate <- lapply(inp$multivariate, function(c) {
  d <- data.frame(yi = vec(c$yi), vi = vec(c$vi), study = chr(c$study), outcome = chr(c$outcome))
  V <- matrix(0, nrow(d), nrow(d))
  for (s in unique(d$study)) { ix <- which(d$study == s); v <- d$vi[ix]; m <- c$rho * sqrt(outer(v, v)); diag(m) <- v; V[ix, ix] <- m }
  no <- length(unique(d$outcome))
  f <- try(rma.mv(yi, V, mods = ~ 0 + outcome, random = ~ outcome | study, struct = "HCS", rho = 0.5,
                  data = d, method = "REML"), silent = TRUE)
  if (inherits(f, "try-error")) return(list(error = as.character(f)))
  list(logLik = as.numeric(logLik(f)), outcomes = lapply(seq_len(no), function(o) list(outcome = sub("^outcome", "", names(coef(f))[o]),
         estimate = unname(coef(f)[o]), se = f$se[o], tau2 = f$tau2[o])))
})

## CR2 (Tipton-Pustejovsky) with clubSandwich::coef_test, Satterthwaite df
out$cr2 <- lapply(inp$cr2, function(c) {
  yi <- vec(c$yi); vi <- vec(c$vi)
  if (c$mode == "weighted") f <- rma(yi, vi, tau2 = c$tau2, method = "REML") else f <- rma(yi, vi, method = "FE")
  ct <- coef_test(f, vcov = "CR2", cluster = factor(chr(c$cluster)), test = "Satterthwaite")
  list(theta = unname(coef(f)), se_cr2 = ct$SE[1], df = ct$df_Satt[1], t = ct$tstat[1], p = ct$p_Satt[1])
})

## GOSH: metafor::gosh on the DL random-effects model; join subsets by inclusion pattern
out$gosh <- lapply(inp$gosh, function(c) {
  yi <- vec(c$yi); vi <- vec(c$vi); k <- length(yi)
  res <- rma(yi, vi, method = "DL")
  g <- gosh(res, subsets = 2^k - 1, progbar = FALSE, parallel = "no")
  inc <- g$incl; d <- g$res
  key <- apply(inc, 1, function(r) paste(which(r) - 1, collapse = ","))
  keep <- rowSums(inc) >= 2
  list(key = key[keep], k = d$k[keep], theta = d$estimate[keep], tau2 = d$tau2[keep], QE = d$QE[keep], I2 = d$I2[keep])
})

## z-curve package (EM) on the significant z; and the independent formula for the page's statistic
out$zcurve <- lapply(inp$zcurve, function(c) {
  z <- abs(vec(c$yi) / vec(c$sei)); crit <- qnorm(.975); zs <- z[z > crit]   # the page now cuts at qnorm(.975) (exact), not 1.96
  mop <- mean(pnorm(-(crit - zs)) + pnorm(-crit - zs))   # P(|Z| > 1.96) at ncp = observed z
  r <- list(nSignificant = length(zs), mop_formula = mop, ncp_true = c$ncp)
  f <- try(zcurve(z = z, method = "EM", bootstrap = 0), silent = TRUE)
  if (!inherits(f, "try-error")) {
    s <- try(summary(f, all = TRUE), silent = TRUE)
    cf <- try(s$coefficients, silent = TRUE)
    if (!inherits(cf, "try-error") && !is.null(cf)) { r$ERR <- unname(cf["ERR", 1]); r$EDR <- unname(cf["EDR", 1]) }
    else r$zcurve_note <- paste(capture.output(str(s)), collapse = " | ")
  } else r$zcurve_note <- as.character(f)
  r
})

## beta-binomial: formula of the page (arithmetic check) and aod::betabin (different model)
out$betabin <- lapply(inp$betabin, function(c) {
  a <- vec(c$ai); b <- vec(c$bi); cc <- vec(c$ci); dd <- vec(c$di); k <- length(a)
  n1 <- a + b; n2 <- cc + dd; p1 <- a / n1; p2 <- cc / n2
  m1 <- mean(p1); m2 <- mean(p2); v1 <- sum((p1 - m1)^2) / (k - 1); v2 <- sum((p2 - m2)^2) / (k - 1)
  r1 <- max(0, (v1 - m1 * (1 - m1) / k) / (m1 * (1 - m1))); r2 <- max(0, (v2 - m2 * (1 - m2) / k) / (m2 * (1 - m2)))
  lor <- log((m1 / (1 - m1 + 1e-10)) / (m2 / (1 - m2 + 1e-10) + 1e-10))
  se <- sqrt(1 / (k * m1 * (1 - m1)) * (1 + r1) + 1 / (k * m2 * (1 - m2)) * (1 + r2))
  long <- data.frame(ev = c(a, cc), n = c(n1, n2), grp = factor(rep(c("t", "c"), each = k), levels = c("c", "t")))
  bb <- try(betabin(cbind(ev, n - ev) ~ grp, ~ 1, data = long), silent = TRUE)
  r <- list(logOR = lor, se = se, rho1 = r1, rho2 = r2)
  if (!inherits(bb, "try-error")) { cf <- coef(bb); r$aod_logOR <- unname(cf["grptt"]); if (is.na(r$aod_logOR)) r$aod_logOR <- unname(cf[grep("grp", names(cf))[1]])
    r$aod_se <- sqrt(diag(vcov(bb)))[grep("grp", names(cf))[1]] } else r$aod_note <- as.character(bb)
  r
})

## conversions via escalc
out$conv <- lapply(inp$conv, function(c) {
  o <- list()
  g <- function(nm, e) { o[[paste0(nm, "_yi")]] <<- as.numeric(e$yi); o[[paste0(nm, "_vi")]] <<- as.numeric(e$vi) }
  if (c$kind == "binary") { v <- vec(c$cells)
    for (m in c("OR", "RR", "RD")) g(m, escalc(measure = m, ai = v[1], bi = v[2], ci = v[3], di = v[4], add = 1/2, to = "only0", drop00 = FALSE))
  } else if (c$kind == "cont") { v <- vec(c$v)
    for (m in c("SMD", "MD")) g(m, escalc(measure = m, m1i = v[1], sd1i = v[2], n1i = v[3], m2i = v[4], sd2i = v[5], n2i = v[6]))
  } else { x <- c$x; n <- c$n
    for (m in c("PLO", "PR")) g(m, escalc(measure = m, xi = x, ni = n, add = 1/2, to = "only0"))
    ## PAS, PFT: the page applies no continuity correction (the transforms are defined at 0 and n) = escalc(add = 0);
    ## the page's PFT is twice metafor's (documented; its R export divides by 2): yi x 2, vi x 4
    a0 <- escalc(measure = "PAS", xi = x, ni = n, add = 0); g("PAS", a0)
    f0 <- escalc(measure = "PFT", xi = x, ni = n, add = 0); o[["PFT_yi"]] <- 2 * as.numeric(f0$yi); o[["PFT_vi"]] <- 4 * as.numeric(f0$vi)
    ## with escalc's default add = 1/2, to = "only0" (differs only when x = 0 or x = n)
    a1 <- escalc(measure = "PAS", xi = x, ni = n, add = 1/2, to = "only0"); o[["PASdefault_yi"]] <- as.numeric(a1$yi); o[["PASdefault_vi"]] <- as.numeric(a1$vi)
    f1 <- escalc(measure = "PFT", xi = x, ni = n, add = 1/2, to = "only0"); o[["PFTdefault_yi"]] <- 2 * as.numeric(f1$yi); o[["PFTdefault_vi"]] <- 4 * as.numeric(f1$vi)
  }
  o
})
## HR reported with CI: log HR and SE = (log hi - log lo)/(2*qnorm(.975))
out$hrconv <- lapply(inp$hrconv, function(c) list(yi = log(c$hr), vi = ((log(c$hi) - log(c$lo)) / (2 * qnorm(.975)))^2))
## OR <-> RR at baseline risk p0 (Zhang & Yu 1998); metafor has no counterpart, formula written here
out$orrr <- lapply(inp$orrr, function(c) list(rr_from_or = c$or / (1 - c$p0 + c$p0 * c$or), or_from_rr = c$rr * (1 - c$p0) / (1 - c$rr * c$p0)))
write(toJSON(out, auto_unbox = TRUE, digits = NA, na = "null"), "ref.json")
cat("ref.json written\n")
