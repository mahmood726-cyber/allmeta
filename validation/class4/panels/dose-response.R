source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])), "../lib.R"))
env <- new.env()
src <- readLines("hub/shared/tests/_dr_parity_gen.R")
eval(parse(text = src[seq_len(grep("^dsj <- character\\(\\)", src)[1] - 1)]), envir = env)   # library(dosresmeta, rms), fitone(), helpers
cat("dosresmeta", as.character(packageVersion("dosresmeta")), "rms", as.character(packageVersion("rms")), "mixmeta", as.character(packageVersion("mixmeta")), "\n")
GRID <- list()
for (m in c("linear", "quadratic", "rcs3", "rcs4")) {
  for (me in c("reml", "ml", "fixed", "mm")) GRID[[length(GRID) + 1]] <- list(m, "gl", "2stage", me)
  for (me in c("reml", "ml", "fixed")) GRID[[length(GRID) + 1]] <- list(m, "gl", "1stage", me)
}
for (m in c("linear", "rcs3")) for (pr in c("2stage", "1stage")) { GRID[[length(GRID) + 1]] <- list(m, "h", pr, "reml"); GRID[[length(GRID) + 1]] <- list(m, "indep", pr, "reml") }
for (ds in inp$datasets) {
  rows <- ds$rows
  d <- data.frame(id = vapply(rows, function(r) r$id, ""), type = vapply(rows, function(r) r$type, ""), dose = num(lapply(rows, function(r) r$dose)),
                  cases = num(lapply(rows, function(r) r$cases)), n = num(lapply(rows, function(r) r$n)), logrr = num(lapply(rows, function(r) r$logrr)),
                  se = num(lapply(rows, function(r) r$se)), stringsAsFactors = FALSE)
  d$id <- factor(d$id, levels = unique(d$id))
  for (gg in GRID) {
    g <- paste(ds$id, gg[[1]], gg[[2]], gg[[3]], gg[[4]], sep = "|")
    js <- try(env$fitone(d, gg[[1]], gg[[2]], gg[[3]], gg[[4]]), silent = TRUE)
    if (inherits(js, "try-error")) { put(paste(g, "ok", sep = "|"), FALSE); next }
    f <- fromJSON(js, simplifyVector = TRUE)
    put(paste(g, "ok", sep = "|"), isTRUE(f$ok)); if (!isTRUE(f$ok)) next
    n <- length(f$coef); V <- matrix(f$vcov, n, n)
    for (i in seq_len(n)) put(paste(g, paste0("coef", i), sep = "|"), f$coef[i])
    for (i in seq_len(n)) for (j in i:n) put(paste(g, paste0("vcov", i, "_", j), sep = "|"), V[i, j])
    if (!is.null(f$Psi)) { P <- matrix(f$Psi, n, n); for (i in seq_len(n)) for (j in i:n) put(paste(g, paste0("Psi", i, "_", j), sep = "|"), P[i, j]) }
    put(paste(g, "logLik", sep = "|"), f$logLik)
    if (!is.null(f$qtest)) { for (i in seq_along(f$qtest$Q)) { put(paste(g, paste0("Q", i), sep = "|"), f$qtest$Q[i]); put(paste(g, paste0("Qp", i), sep = "|"), f$qtest$p[i]) } }
    put(paste(g, "wald", sep = "|"), f$wald[1]); if (!is.null(f$waldNonlin)) put(paste(g, "waldNonlin", sep = "|"), f$waldNonlin[1])
    if (!is.null(f$gof)) { put(paste(g, "gofD", sep = "|"), f$gof$D); put(paste(g, "gofR2", sep = "|"), f$gof$R2); put(paste(g, "gofR2adj", sep = "|"), f$gof$R2adj) }
    if (!is.null(f$pred)) for (i in seq_along(f$pred$pred)) { put(paste(g, paste0("pred", i), sep = "|"), f$pred$pred[i]); put(paste(g, paste0("predse", i), sep = "|"), f$pred$se[i]) }
  }
}
save()
