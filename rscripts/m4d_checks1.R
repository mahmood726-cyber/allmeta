## meta4diag 2.1.1: checks that need no INLA fit. INLA calls are replaced by recording stubs.
cat(R.version.string, "\n")
src <- Sys.getenv("M4D_SRC", "/host/cran/meta4diag/R")
if (!file.exists(file.path(src, "makeData.R"))) {
  src <- file.path(tempdir(), "m4d"); dir.create(src, showWarnings = FALSE)
  for (f in c("makeData.R","runModel.R","AUC.R","makePriors.R","meta4diag.R"))
    download.file(paste0("https://raw.githubusercontent.com/cran/meta4diag/master/R/", f), file.path(src, f), quiet = TRUE)
}
requireNamespace <- function(...) TRUE                 # pretend INLA is installed
attach(list(), name = "package:INLA")                   # and attached (search() test)
INLA_inla.make.lincomb  <- function(...) list(lc = list(...))
INLA_inla.make.lincombs <- function(...) { a <- list(...); n <- max(lengths(a)); lapply(seq_len(n), function(i) { r <- lapply(a, function(v) v[i]); names(r) <- names(a); r }) }
INLA_inla <- function(formula, ..., lincomb) structure(list(ok = TRUE, formula = formula, lincomb = lincomb), class = "stub")
trapz <- function(x, y) { i <- 2:length(x); as.double((x[i] - x[i-1]) %*% (y[i] + y[i-1]))/2 }  # caTools::trapz
for (f in c("makeData.R","runModel.R","AUC.R","makePriors.R","meta4diag.R")) {
  txt <- gsub("INLA::", "INLA_", readLines(file.path(src, f), warn = FALSE), fixed = TRUE)
  eval(parse(text = txt), envir = globalenv())
}
pri <- list(wishart.flag = FALSE, prec1 = 1, prec2 = 1, cor = 1)
tryc <- function(expr) tryCatch(expr, error = function(e) cat("ERROR:", conditionMessage(e), "\n"))
lcshow <- function(m) for (n in names(m$lincomb)) cat(sprintf("  %-28s <- %s\n", n, paste(names(m$lincomb[[n]]), collapse = " + ")))
base <- data.frame(TP = c(40,35,50,22,61,30,44,18), FN = c(10,12,5,9,14,6,11,7),
                   FP = c(8,6,12,4,15,5,9,3), TN = c(90,80,70,60,110,75,88,52))

cat("\n== 01 modality levels PET / PET-CT (one name a prefix of the other)\n")
d <- cbind(base, test = rep(c("PET","PET-CT"), each = 4))
m <- runModel(makeData(d, modality = "test"), pri); lcshow(m)
cat("\n== 01b numeric codes 1, 10\n")
d <- cbind(base, test = rep(c(1,10), each = 4)); m <- runModel(makeData(d, modality = "test"), pri); lcshow(m)
cat("\n== 01c CT / CTA, order reversed (CTA first)\n")
d <- cbind(base, test = rep(c("CTA","CT"), each = 4)); m <- runModel(makeData(d, modality = "test"), pri); lcshow(m)

cat("\n== NEW-A level containing '/' : basename() keeps only the part after the slash\n")
d <- cbind(base, test = rep(c("CT","PET/CT"), each = 4))
od <- makeData(d, modality = "test"); print(names(od$internaldata)); m <- runModel(od, pri); lcshow(m)
d <- cbind(base, test = rep(c("MRI","PET/CT"), each = 4)); cat("levels MRI, PET/CT:\n"); tryc({m <- runModel(makeData(d, modality = "test"), pri); lcshow(m)})

cat("\n== 08 level names with a space or brackets\n")
d <- cbind(base, test = rep(c("CT","CT angiography"), each = 4)); od <- makeData(d, modality = "test"); print(names(od$internaldata))
tryc({m <- runModel(od, pri); lcshow(m)})
d <- cbind(base, test = rep(c("US","MRI (1.5T)"), each = 4)); tryc({m <- runModel(makeData(d, modality = "test"), pri); lcshow(m)})
d <- cbind(base, test = rep(c("PET-CT","PET CT"), each = 4)); od <- makeData(d, modality = "test"); print(names(od$internaldata)); tryc({m <- runModel(od, pri); lcshow(m)})

cat("\n== 02 two covariates\n")
d <- cbind(base, age = c(50,55,60,65,52,58,63,70), yr = 2001:2008)
tryc(str(makeData(d, covariates = c("age","yr"))$internaldata))
tryc(invisible(makeData(d, covariates = "age"))); cat("one covariate: ok\n")
tryc(invisible(makeData(d, covariates = c(5,6))))

cat("\n== NEW-B covariate named with capitals (column 'Age', covariates = 'Age')\n")
d2 <- d; names(d2)[5] <- "Age"; tryc(invisible(makeData(d2, covariates = "Age"))); tryc({invisible(makeData(d2, covariates = "age")); cat("lower-case 'age' accepted\n")})
tryc({invisible(makeData(cbind(d2, Test = rep(c("a","b"), 4)), modality = "Test")); cat("modality 'Test' accepted (it is lower-cased)\n")})

cat("\n== 03 factor / character covariate\n")
d <- cbind(base, risk = factor(c("low","high","low","mid","mid","high","low","mid")))
print(makeData(d, covariates = "risk")$internaldata[seq(1,16,2), c("alpha.risk")])
d$risk <- as.character(d$risk); od <- tryc(makeData(d, covariates = "risk")); if (!is.null(od)) str(od$internaldata$alpha.risk)

cat("\n== NEW-C covariate whose name contains 'mu' / 'nu' / 'alpha' / 'beta' (no modality)\n")
for (nm in c("multicentre", "num_readers", "betablocker")) {
  d <- cbind(base, z = c(0,1,0,1,1,0,1,0)); names(d)[5] <- nm
  m <- runModel(makeData(d, covariates = nm), pri)
  cat(nm, ":\n  Se lincomb terms:", paste(names(m$lincomb[[1]]), collapse = " + "), "\n  Sp lincomb terms:", paste(names(m$lincomb[[9]]), collapse = " + "), "\n")
}
d <- cbind(base, z = c(0,1,0,1,1,0,1,0)); m <- runModel(makeData(d, covariates = "z"), pri)
cat("z (control):\n  Se lincomb terms:", paste(names(m$lincomb[[1]]), collapse = " + "), "\n  Sp lincomb terms:", paste(names(m$lincomb[[9]]), collapse = " + "), "\n")

cat("\n== 04 NA in modality\n")
d <- cbind(base, test = c("A","A","A",NA,"B","B","B","B")); tryc(invisible(makeData(d, modality = "test")))
cat("\n== 06 NA count; zero diseased; zero non-diseased\n")
d <- base; d$TP[2] <- NA; tryc(invisible(makeData(d)))
d <- base; d$TP[2] <- 0; d$FN[2] <- 0; od <- makeData(d); print(od$internaldata[3:4,])
d <- base; d$FP[2] <- 0; d$TN[2] <- 0; od <- makeData(d); print(od$internaldata[3:4,])
cat("\n== 07 covariate called n1 / data / mu\n")
for (nm in c("n1","n0","data","mu","ind","um","i")) { d <- cbind(base, z = c(0,1,0,1,1,0,1,0)); names(d)[5] <- nm
  r <- tryCatch({od <- makeData(d, covariates = nm); paste("ok; Ntrials[1:4] =", paste(od$internaldata$Ntrials[1:4], collapse = ","), "; cols:", paste(names(od$internaldata), collapse = ","))}, error = function(e) paste("ERROR:", conditionMessage(e)))
  cat(nm, "->", r, "\n") }
cat("with modality + covariate called ind / um / i / data:\n")
for (nm in c("ind","um","i","data","n1")) { d <- cbind(base, z = c(0,1,0,1,1,0,1,0), test = rep(c("A","B"), each = 4)); names(d)[5] <- nm
  r <- tryCatch({od <- makeData(d, covariates = nm, modality = "test"); paste("ok; cols:", paste(names(od$internaldata), collapse = ","), "; mu.B =", paste(od$internaldata$mu.B[seq(1,16,2)], collapse = ""))}, error = function(e) paste("ERROR:", conditionMessage(e)))
  cat(nm, "->", r, "\n") }


cat("\n== 07b covariate called mu / nu / data / j / covariates: what comes back\n")
for (nm in c("mu","nu","data","j","covariates","z")) { d <- cbind(base, z = c(0,1,0,1,1,0,1,0)); names(d)[5] <- nm
  r <- tryCatch({od <- makeData(d, covariates = nm); id <- od$internaldata
    paste0("mu col = ", paste(id$mu[1:6], collapse = ""), "; nu col = ", paste(id$nu[1:6], collapse = ""), "; originaldata is ", class(od$originaldata)[1],
           "; covariates.setting = ", paste(od$covariates.setting, collapse = ","), "; cols: ", paste(names(id), collapse = ","))}, error = function(e) paste("ERROR:", conditionMessage(e)))
  cat(sprintf("%-10s -> %s\n", nm, r)) }
cat("\n== 09 link not validated\n")
m <- tryc(runModel(makeData(base), pri, link = "loglog")); if (!is.null(m)) cat("model returned; linkfunc is", class(m$linkfunc), "\n")
cat("\n== model.type not validated in makeData (exported)\n")
od <- makeData(base, model.type = 5); print(od$internaldata$Y[1:6])

cat("\n== 05 AUC modality branch: indexing with a list\n")
xx <- 1:5; ni <- list(integer(0), 2L); tryc(xx[-ni])

cat("\n== NEW-D AUC for model.type 3 / 4 (1-Se modelled)\n")
mk <- function(mt, mu, nu, v1, v2, rho) { hp <- matrix(c(v1, v2, rho), 3, 1, dimnames = list(NULL, "0.5quant"))
  ea <- matrix(c(mu, nu), 2, 1, dimnames = list(NULL, "0.5quant"))
  x <- list(data = data.frame(a = 1), names.fitted = c("a","b"), summary.hyperpar = hp, "summary.expected.logit.accuracy" = ea,
    misc = list(link = "logit", linkfunc = qlogis, inv.linkfunc = plogis, quantiles = c(.025,.5,.975), modality.name = "a",
                covariates.flag = FALSE, modality.flag = FALSE, sample.flag = FALSE, model.type = mt))
  class(x) <- "meta4diag"; x }
## one underlying truth: logit Se = 1.5, logit Sp = 2, var 0.5/0.4, cor(logit Se, logit Sp) = -0.4
tr <- c(mu = 1.5, nu = 2, v1 = .5, v2 = .4, rho = -.4)
for (st in 1:5) {
  a <- sapply(1:4, function(mt) { s1 <- if (mt %in% 3:4) -1 else 1; s2 <- if (mt %in% c(2,4)) -1 else 1
    r <- tryCatch(AUC.meta4diag(mk(mt, s1*tr["mu"], s2*tr["nu"], tr["v1"], tr["v2"], s1*s2*tr["rho"]), sroc.type = st), error = function(e) NA); as.numeric(r[1]) })
  cat(sprintf("sroc.type %d: AUC model.type 1..4 = %s\n", st, paste(sprintf("%.4f", a), collapse = "  ")))
}

cat("\n== NEW-E makePriors leaves options(warn) changed\n")
options(warn = 1); tryc(invisible(makePriors(var.prior = "foo"))); cat("after a failed call  options(warn) =", getOption("warn"), "\n")
options(warn = 1); tryc(invisible(makePriors(var.prior = "invwishart", wishart.par = c(4,1,1,0)))); cat("after a successful call (user had warn = 1)  options(warn) =", getOption("warn"), "\n")
options(warn = 0)
cat("\n== NEW-F meta4diag() does not pass wishart.par on\n")
b <- body(meta4diag); cl <- grep("makePriors", deparse(b), value = TRUE); print(cl); cat("formals has wishart.par:", "wishart.par" %in% names(formals(meta4diag)), "\n")
makeData <- function(...) stop("stop after priors")
mp0 <- makePriors; seen <- NULL; makePriors <- function(...) { p <- mp0(...); seen <<- p$prec1$param; p }
tryc(meta4diag(base, var.prior = "invwishart", wishart.par = c(10, 5, 5, 0.5))); cat("wishart parameters that reached the prior:", seen, " (requested 10 5 5 0.5)\n")
