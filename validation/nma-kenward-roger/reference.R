# Rscript --vanilla reference.R   (in this folder; needs the CRAN package NMA and jsonlite)
# The page's Kenward-Roger intervals against NMA::nma(method = "NH"), which shares no code with the page. NMA takes comparisons
# with one reference; a trial without it gets the reference arm with a very large variance M, the package's own device.
suppressMessages({ library(jsonlite); library(NMA) }); D <- fromJSON("networks.json", simplifyVector = FALSE); out <- list(); set.seed(1)
for (d in D) { r <- do.call(rbind, lapply(d$rows, as.data.frame)); tr <- unlist(d$treatments); p <- length(tr) - 1; st <- unique(r$study); k <- length(st)
  Y <- matrix(NA, k, p); S <- matrix(NA, k, p * (p + 1) / 2); pos <- matrix(NA, p, p); pos[lower.tri(pos, TRUE)] <- seq_len(p * (p + 1) / 2); M <- 1e4
  for (s in seq_len(k)) { x <- r[r$study == st[s], ]; a <- tr[tr %in% c(x$t1, x$t2)]; b <- a[1]; v <- e <- matrix(0, length(a), length(a), dimnames = list(a, a))
    for (i in seq_len(nrow(x))) { e[x$t1[i], x$t2[i]] <- x$est[i]; e[x$t2[i], x$t1[i]] <- -x$est[i]; v[x$t1[i], x$t2[i]] <- v[x$t2[i], x$t1[i]] <- x$se[i]^2 }
    o <- if (b == tr[1]) a[-1] else a; m <- if (b == tr[1]) 0 else M; j <- match(o, tr) - 1; Y[s, j] <- e[b, o]
    for (g in seq_along(o)) for (h in seq_len(g)) S[s, pos[j[g], j[h]]] <- m + (v[b, o[g]] + v[b, o[h]] - v[o[g], o[h]]) / 2 }
  z <- list(y = Y, S = S, df = sum(!is.na(Y)) - p, measure = "MD", coding = data.frame(id = seq_along(tr), treat = tr), reference = tr[1], N = k, p = p)
  q <- tryCatch(NMA::nma(z, method = "NH", digits = 12), error = function(e) conditionMessage(e))
  if (is.character(q)) { cat(d$name, "NMA package error:", q, "\n"); out[[d$name]] <- list(error = q); next }
  c0 <- as.matrix(q[[grep("oef|stimates|elative", names(q))[1]]]); pg <- do.call(rbind, lapply(d$page[seq_len(p)], unlist))
  df <- cbind(as.numeric(c0[, 1]) - pg[, 1], as.numeric(c0[, 3]) - pg[, 4], as.numeric(c0[, 4]) - pg[, 5])
  out[[d$name]] <- list(tau2 = d$tau2, maxDifference = max(abs(df)), narrowest = min(pg[, 5] - pg[, 4]), NMA = unname(apply(c0[, c(1, 3, 4)], 2, as.numeric)))
  cat(sprintf("%-22s tau2 %.4f  largest difference %.1e (narrowest interval %.3f)\n", d$name, d$tau2, max(abs(df)), min(pg[, 5] - pg[, 4]))) }
writeLines(toJSON(list(R = R.version.string, NMA = as.character(packageVersion("NMA")), networks = out), digits = NA, auto_unbox = TRUE, pretty = TRUE), "reference.json")
