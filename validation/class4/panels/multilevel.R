source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])), "../lib.R"))
suppressPackageStartupMessages({ library(metafor); library(clubSandwich) })
cat("metafor", as.character(packageVersion("metafor")), "clubSandwich", as.character(packageVersion("clubSandwich")), "\n")
ctl <- list(rel.tol = 1e-12, iter.max = 5000)
fitmv <- function(expr_fun) {
  r <- try_(expr_fun(ctl)); if (is.null(r)) r <- try_(expr_fun(list(optimizer = "optim", optmethod = "BFGS", reltol = 1e-14, maxit = 10000)))
  if (is.null(r)) r <- try_(expr_fun(list())); r
}
for (d in inp$datasets) {
  dat <- data.frame(study = vapply(d$rows, function(r) r$cluster, ""), yi = num(lapply(d$rows, function(r) r$y)), vi = num(lapply(d$rows, function(r) r$v)), stringsAsFactors = FALSE)
  dat$esid <- seq_len(nrow(dat))
  nC <- length(unique(dat$study)); multi <- nrow(dat) > nC; ident <- multi && nC > 1
  g <- paste(d$id, "ML", sep = "|")
  f <- fitmv(function(ctl) suppressMessages(rma.mv(yi, vi, random = ~ 1 | study / esid, data = dat, method = "REML", control = ctl)))
  put(paste(g, "mu", sep = "|"), if (is.null(f)) NULL else as.numeric(f$beta)); put(paste(g, "se", sep = "|"), if (is.null(f)) NULL else f$se)
  put(paste(g, "logLik", sep = "|"), if (is.null(f)) NULL else as.numeric(logLik(f)))
  if (ident) { put(paste(g, "s2between", sep = "|"), if (is.null(f)) NULL else f$sigma2[1]); put(paste(g, "s2within", sep = "|"), if (is.null(f)) NULL else f$sigma2[2]) }
  else put(paste(g, "s2total", sep = "|"), if (is.null(f)) NULL else sum(f$sigma2))
  dat$esid2 <- ave(seq_along(dat$study), dat$study, FUN = seq_along)
  for (rho in unlist(inp$rhos)) for (model in c("CHE", "CE")) {
    if (model == "CHE" && !multi) next
    g <- paste(d$id, model, paste0("rho", rho), sep = "|")
    V <- vcalc(vi, cluster = study, obs = esid2, data = dat, rho = rho)
    rnd <- if (model == "CHE") ~ 1 | study / esid2 else ~ 1 | study
    f <- fitmv(function(ctl) suppressMessages(rma.mv(yi, V, random = rnd, data = dat, method = "REML", control = ctl)))
    if (is.null(f)) { for (fl in c("mu", "logLik", "tau2", if (model == "CHE") "omega2", "seModel", "seCR2", "dfCR2", "seCR1")) put(paste(g, fl, sep = "|"), NULL); next }
    put(paste(g, "mu", sep = "|"), as.numeric(f$beta)); put(paste(g, "logLik", sep = "|"), as.numeric(logLik(f)))
    put(paste(g, "tau2", sep = "|"), f$sigma2[1]); if (model == "CHE") put(paste(g, "omega2", sep = "|"), f$sigma2[2])
    put(paste(g, "seModel", sep = "|"), f$se)
    ct <- try_(coef_test(f, vcov = "CR2", cluster = dat$study))
    dfc <- if (is.null(ct)) NULL else ct[[grep("^(df|d\\.f\\.)", names(ct))[1]]]
    put(paste(g, "seCR2", sep = "|"), if (is.null(ct)) NULL else ct$SE); put(paste(g, "dfCR2", sep = "|"), dfc)
    rb <- try_(robust(f, cluster = dat$study))
    put(paste(g, "seCR1", sep = "|"), if (is.null(rb)) NULL else rb$se)
  }
}
save()
