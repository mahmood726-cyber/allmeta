lib <- Sys.getenv("R_LIBS_USER_BENCH", "F:/claude-temp/b4bench/lib"); .libPaths(c(lib, .libPaths()))
suppressMessages(library(MBNMAdose))
cat("MBNMAdose", as.character(packageVersion("MBNMAdose")), " rjags", tryCatch(as.character(packageVersion("rjags")), error = function(e) "MISSING"), " R2jags", tryCatch(as.character(packageVersion("R2jags")), error = function(e) "MISSING"), "\n")
cat("JAGS version:", tryCatch(as.character(rjags::jags.version()), error = function(e) conditionMessage(e)), "\n")
chk <- function(id, expr) { cat("\n==== ", id, " ====\n", sep = ""); r <- tryCatch(withCallingHandlers(expr, warning = function(w) {cat("WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")}), error = function(e) { cat("ERROR:", conditionMessage(e), "\n"); NULL }); invisible(r) }

chk("M2 + M1 rank.relative.array on a hand-made relative.array (no JAGS)", {
  set.seed(1); tr <- c("Placebo_0", "A_1", "B_1", "C_1"); S <- 4000
  truth <- c(0, 1, 2, 3)                                   # relative effect of each treatment vs the first; C is largest
  arr <- array(NA_real_, dim = c(4, 4, S), dimnames = list(tr, tr, NULL))
  draws <- sapply(truth, function(m) rnorm(S, m, 0.3)); draws[, 1] <- 0
  for (i in 1:4) for (j in 1:4) if (i != j) arr[i, j, ] <- draws[, j] - draws[, i]
  cat("is the reference's own cell NA? ", all(is.na(arr[1, 1, ])), "\n")
  ra <- list(relarray = arr, mean = apply(arr, c(1, 2), mean)); class(ra) <- "relative.array"
  for (lb in c(FALSE, TRUE)) { rk <- rank(ra, lower_better = lb); cat("lower_better =", lb, "(true effects vs reference: A 1, B 2, C 3)\n"); print(rk$RelativeEffects$summary[, 1:3]) }
  # what a real get.relative() object holds in that cell is shown in the JAGS block below
})

fit <- chk("M5 mbnma.run on triptans, Emax", {
  network <- mbnma.network(triptans)
  mbnma.run(network, fun = demax(emax = "rel", ed50 = "rel"), method = "random", n.iter = 6000, n.burnin = 3000, jags.seed = 890421)
})
if (is.null(fit)) {
  chk("M5 detail: plain R2jags call on a toy model", {
    mf <- tempfile(fileext = ".txt"); writeLines("model { for (i in 1:5) { y[i] ~ dnorm(mu, 1) } mu ~ dnorm(0, 0.01) }", mf)
    j <- R2jags::jags(data = list(y = c(1,2,3,2,1)), parameters.to.save = "mu", model.file = mf, n.chains = 2, n.iter = 500, progress.bar = "none"); print(j$BUGSoutput$summary)
  })
  chk("M5 detail: rjags directly", {
    mf <- tempfile(fileext = ".txt"); writeLines("model { for (i in 1:5) { y[i] ~ dnorm(mu, 1) } mu ~ dnorm(0, 0.01) }", mf)
    m <- rjags::jags.model(mf, data = list(y = c(1,2,3,2,1)), quiet = TRUE); s <- rjags::coda.samples(m, "mu", 500); print(summary(s)$statistics)
  })
  chk("M5 detail: mbnma.run with parameters.to.save given", {
    network <- mbnma.network(triptans)
    f2 <- mbnma.run(network, fun = demax(), method = "common", n.iter = 3000, n.burnin = 1000, parameters.to.save = c("emax", "ed50", "totresdev")); print(f2$BUGSoutput$summary[1:5, 1:3])
  })
}
if (!is.null(fit)) {
  chk("M1 rank.mbnma, lower_better = FALSE", {
    s <- fit$BUGSoutput$summary; print(round(s[grep("^emax", rownames(s)), c("mean", "2.5%", "97.5%")], 3))
    cat("agents:", fit$network$agents, "\n")
    rk <- rank(fit, params = "emax", lower_better = FALSE); print(rk$emax$summary[, 1:3]); print(rk)
    rk2 <- rank(fit, params = "emax", lower_better = TRUE); cat("lower_better = TRUE:\n"); print(rk2$emax$summary[, 1:3])
  })
  chk("M1 rank.mbnma.predict", {
    pr <- predict(fit, E0 = 0.2, n.doses = 3); rk <- rank(pr, lower_better = FALSE); print(summary(pr)[, c("agent", "dose", "mean")]); print(rk$Predictions$summary[, 1:3])
  })
  chk("M1/M2 rank.relative.array from the fitted model", {
    rel <- get.relative(fit); cat("reference own cell NA?", all(is.na(rel$relarray[1, 1, ])), "\n")
    rk <- rank(rel, lower_better = FALSE); m <- rel$mean; cat("mean relative effects, row 1:\n"); print(round(m[1, ], 3)); print(rk$RelativeEffects$summary[, 1:3])
    rk <- rank(rel, lower_better = TRUE); cat("lower_better = TRUE:\n"); print(rk$RelativeEffects$summary[, 1:3])
  })
  chk("M4a cumrank without zoo", {
    rk <- rank(fit, params = "emax", lower_better = FALSE); cat("zoo installed:", requireNamespace("zoo", quietly = TRUE), " zoo in Imports:", grepl("zoo", packageDescription("MBNMAdose")$Imports), " in Suggests:", grepl("zoo", packageDescription("MBNMAdose")$Suggests), "\n")
    cr <- cumrank(rk, plot = FALSE); print(head(cr$sucra))
  })
}
chk("M3 calc.edx with p.expon = TRUE", {
  network <- mbnma.network(triptans)
  f3 <- tryCatch(mbnma.run(network, fun = demax(emax = "rel", ed50 = "rel", p.expon = TRUE), method = "common", n.iter = 6000, n.burnin = 3000, jags.seed = 890421), error = function(e) { cat("fit failed:", conditionMessage(e), "\n-> using a hand-made mbnma object\n"); NULL })
  if (is.null(f3)) { set.seed(5); ag <- c("Placebo", "A", "B"); f3 <- list(model.arg = list(fun = suppressMessages(demax(p.expon = TRUE))), network = list(agents = ag),
      BUGSoutput = list(sims.list = list(ed50 = cbind(rnorm(3000, log(133), .1), rnorm(3000, log(20), .1))))); class(f3) <- "mbnma"; cat("hand-made: log ED50 means", log(133), log(20), "\n") }
  e <- calc.edx(f3, x = 50); print(e[, c("agent", "mean", "50%")])
  cat("posterior mean of exp(ed50) by agent (natural-scale ED50):", round(colMeans(exp(f3$BUGSoutput$sims.list$ed50)), 3), "\n")
  cat("posterior mean of ed50 as stored (log scale):", round(colMeans(f3$BUGSoutput$sims.list$ed50), 3), "\n")
})
chk("M4b R-side f closures", {
  src <- deparse(body(dexp)); i <- grep("beta.1 \\* \\(1", src); cat(src[i], sep = "\n")
  src <- deparse(body(demax)); i <- grep("y <- ", src); cat(src[i], sep = "\n")
  src <- deparse(body(dfpoly)); i <- grep("y <- |beta", src); cat(head(src[i], 12), sep = "\n")
  cat("is `f` returned in the dosefun object? names(demax()):", names(suppressMessages(demax())), "\n")
})
chk("M4a zoo guard (source)", { src <- deparse(body(MBNMAdose:::calcauc)); cat(src, sep = "\n") })
cat("\nDONE MBNMAdose\n")
