source("common.R")
suppressMessages(library(scrutiny))
cat("scrutiny", as.character(packageVersion("scrutiny")), R.version.string, "\n")
row("SC2 old calls", { print(tryCatch(grim("5.19", 28), error = function(e) paste("ERROR:", conditionMessage(e)))); print(tryCatch(grim_map(pigs1), error = function(e) paste("ERROR:", conditionMessage(e)))); print(args(grim)); print(tryCatch(grim("5.19", 28, digits_x = 2, items_averaged = 1, data_type = "integer"), error = function(e) paste("ERROR:", conditionMessage(e)))); print(tryCatch(eval(formals(grim_scalar <- scrutiny:::grim_scalar)), error = function(e) "")) ; print(head(pigs1)) })
g <- NULL
row("find working call form", {
  forms <- list(
    function(x, n) grim(as.numeric(x), n, digits_x = 2, items_averaged = 1, data_type = "integer"),
    function(x, n) grim(as.numeric(x), n, digits_x = 2L, items_averaged = 1L, data_type = "integer"),
    function(x, n) grim(as.numeric(x), n, digits_x = 2, items_averaged = 1, data_type = "discrete"),
    function(x, n) grim(as.numeric(x), n, digits_x = 2, items_averaged = 1, data_type = "count"))
  for (i in seq_along(forms)) { r <- tryCatch(forms[[i]]("5.19", 28), error = function(e) paste("ERROR:", conditionMessage(e))); cat("form", i, "->", format(r), "\n"); if (is.logical(r) && is.null(g)) g <<- forms[[i]] }
  cat("help for data_type:\n"); rd <- tryCatch(utils:::.getHelpFile(help("grim", package = "scrutiny")), error = function(e) NULL); if (!is.null(rd)) { tx <- capture.output(tools::Rd2txt(rd)); print(tx[grep("data_type|items_averaged|digits_x", tx)[1:12]]) } })
row("SC1a GRIM: every real integer data set mean (2 dp), n 1..150, passes", {
  if (is.null(g)) stop("no working grim call form found; adapt script")
  bad <- 0; tot <- 0
  for (n in 1:150) { sums <- 0:(7 * n); m <- sums / n; xs <- unique(c(formatC(round(m + 1e-9, 2), format = "f", digits = 2), formatC(round(m - 1e-9, 2), format = "f", digits = 2), formatC(m, format = "f", digits = 2))); xs <- xs[as.numeric(xs) >= 0]
    r <- g(xs, rep(n, length(xs))); tot <- tot + length(xs); bad <- bad + sum(!r); if (any(!r)) cat("n", n, "rejected real means:", head(xs[!r], 10), "\n") }
  cat("real means tested:", tot, " wrongly rejected:", bad, "\n") })
row("SC1b GRIM: impossible means flagged, n 1..99", {
  bad <- 0; tot <- 0
  for (n in 1:99) { cand <- formatC(seq(0, 7, by = 0.01), format = "f", digits = 2); cn <- as.numeric(cand)
    lo <- floor((cn - 0.005) * n - 1e-9); possible <- sapply(seq_along(cn), function(i) { s <- (lo[i] - 1):(lo[i] + 3); any(abs(s / n - cn[i]) <= 0.005 + 1e-12) })
    imp <- cand[!possible]; if (length(imp)) { r <- g(imp, rep(n, length(imp))); tot <- tot + length(imp); bad <- bad + sum(r); if (any(r)) cat("n", n, "impossible means passed:", head(imp[r], 10), "\n") } }
  cat("impossible means tested:", tot, " wrongly passed:", bad, "\n") })
row("SC1c GRIMMER: enumerated real samples (n 2..9, values 1..5), mean and SD to 2 dp", {
  call_forms <- list(function(x, s, n) grimmer(as.numeric(x), as.numeric(s), n, digits_x = 2, digits_sd = 2, items_averaged = 1, data_type = "integer"), function(x, s, n) grimmer(as.numeric(x), as.numeric(s), n, digits_x = 2, digits_sd = 2, items_averaged = 1, data_type = "discrete"))
  gm <- NULL; for (f in call_forms) { r <- tryCatch(f("3.00", "1.00", 5), error = function(e) paste("ERROR:", conditionMessage(e))); cat("grimmer form ->", format(r), "\n"); if (is.logical(r) && is.null(gm)) gm <- f }
  if (is.null(gm)) stop("no working grimmer form")
  tot <- 0; bad <- 0
  for (n in 2:9) { cmb <- t(combn(n + 4, 4)); cnt <- cbind(cmb[, 1] - 1, cmb[, 2] - cmb[, 1] - 1, cmb[, 3] - cmb[, 2] - 1, cmb[, 4] - cmb[, 3] - 1, n + 4 - cmb[, 4]); s1 <- cnt %*% (1:5); s2 <- cnt %*% (1:5)^2; mn <- s1 / n; sdv <- sqrt(pmax(0, (s2 - s1^2 / n) / (n - 1)))
    for (eps in c(1e-9, -1e-9)) { x <- formatC(round(mn + eps, 2), format = "f", digits = 2); s <- formatC(round(sdv + eps, 2), format = "f", digits = 2); key <- unique(cbind(x, s)); r <- gm(key[, 1], key[, 2], rep(n, nrow(key))); tot <- tot + nrow(key); bad <- bad + sum(!r); if (any(!r)) { cat("n", n, "rejected real (mean, sd):\n"); print(head(key[!r, , drop = FALSE], 8)) } } }
  cat("real (mean, sd) pairs tested:", tot, " wrongly rejected:", bad, "\n")
  cat("known-impossible examples: ", format(gm("3.00", "0.01", 5)), format(gm("2.50", "1.13", 4)), format(gm("3.44", "2.47", 18)), "\n") })
row("SC1d DEBIT: enumerated binary samples", {
  forms <- list(function(x, s, n) debit(as.numeric(x), as.numeric(s), n, digits_x = 2, digits_sd = 2, data_type = "binary"), function(x, s, n) debit(as.numeric(x), as.numeric(s), n, digits_x = 2, digits_sd = 2, data_type = "integer"))
  db <- NULL; for (f in forms) { r <- tryCatch(f("0.50", "0.51", 30), error = function(e) paste("ERROR:", conditionMessage(e))); cat("debit form ->", format(r), "\n"); if (is.logical(r) && is.null(db)) db <- f }
  if (is.null(db)) stop("no working debit form")
  tot <- 0; bad <- 0; for (n in 2:300) { k <- 0:n; m <- k / n; s <- sqrt(n / (n - 1) * m * (1 - m)); x <- formatC(round(m + 1e-9, 2), format = "f", digits = 2); sv <- formatC(round(s + 1e-9, 2), format = "f", digits = 2); r <- db(x, sv, rep(n, length(x))); tot <- tot + length(x); bad <- bad + sum(!r); if (any(!r)) cat("n", n, "rejected real:", head(paste(x[!r], sv[!r]), 6), "\n") }
  cat("real binary (mean, sd) tested:", tot, " wrongly rejected:", bad, "\n"); cat("impossible example 0.50/0.20/30:", format(db("0.50", "0.20", 30)), "\n") })
row("SCX1 edge cases", { for (cs in list(c("0.00", 10), c("5.19", 0), c("5.19", 1), c("-1.25", 4), c("1.5", 2), c("5.190", 28), c("1e1", 4), c("5,19", 28), c("5.19", 28.5), c("5.19", 100), c("5.19", 1000))) cat("grim(", cs[1], ",", cs[2], ") ->", format(tryCatch(g(cs[1], as.numeric(cs[2])), error = function(e) paste("ERROR:", conditionMessage(e)), warning = function(w) paste("WARNING:", conditionMessage(w)))), "\n")
  cat("numeric x (trailing zero lost) 5.10 vs '5.10', n = 25:", format(tryCatch(g(5.10, 25), error = function(e) paste("ERROR:", conditionMessage(e)))), format(g("5.10", 25)), "\n")
  cat("n > 100 with 2 dp (GRIM uninformative):", format(g("5.19", 150)), format(g("5.19", 101)), "\n") })
sessionInfo()
