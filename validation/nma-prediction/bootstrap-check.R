# Rscript --vanilla bootstrap-check.R [library]   PINMA::PBS on the two-arm network, against: node bootstrap.cjs 0 20000 1 6 check
lib <- commandArgs(TRUE); if (length(lib)) .libPaths(c(lib, .libPaths())); suppressMessages({ library(jsonlite); library(PINMA) })
d <- fromJSON("networks.json", simplifyVector = FALSE)[[2]]; r <- do.call(rbind, lapply(d$rows, as.data.frame)); tr <- unlist(d$treatments); set.seed(1)
Y <- matrix(NA, nrow(r), 3); S <- matrix(NA, nrow(r), 6); dg <- c(1, 4, 6); M <- 1e4; od <- matrix(c(1, 2, 3, 2, 4, 5, 3, 5, 6), 3)
for (i in seq_len(nrow(r))) { a <- match(r$t1[i], tr) - 1; b <- match(r$t2[i], tr) - 1
  if (a == 0) { Y[i, b] <- r$est[i]; S[i, dg[b]] <- r$se[i]^2 } else { Y[i, a] <- 0; Y[i, b] <- r$est[i]; S[i, dg[a]] <- M; S[i, dg[b]] <- M + r$se[i]^2; S[i, od[a, b]] <- M } }
invisible(capture.output(z <- PINMA::PBS(Y, S, B = 1500))); print(z[["Between-studies_SD"]]^2); print(round(z[["95%PI"]], 3))
