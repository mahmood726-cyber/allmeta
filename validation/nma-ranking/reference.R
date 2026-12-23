# Rscript --vanilla reference.R   (in this folder, after make-reference-input.cjs; needs netmeta, NMA, jsonlite)
# P(best) of the simulation's two competitors against the packages themselves, and the page's own R code. All by random draws: differences of about 0.01 are noise.
suppressWarnings(suppressMessages({ library(jsonlite); library(netmeta); library(NMA) })); D <- fromJSON("page.json", simplifyVector = FALSE); out <- list(); set.seed(1)
for (d in D) { r <- do.call(rbind, lapply(d$rows, as.data.frame)); tr <- unlist(d$treatments); dir <- if (d$smaller) "desirable" else "undesirable"
  nm <- netmeta(est, se, t2, t1, study, data = r, common = FALSE, small.values = dir, tol.multiarm = 0.01, tol.multiarm.se = 0.1)
  rg <- rankogram(nm, nsim = 1e5, common = FALSE, random = TRUE, small.values = dir)
  a <- rg$ranking.matrix.random[tr, 1]; s <- rg$ranking.random[tr]
  # NMA takes comparisons with one reference; a trial without it gets the reference arm with a very large variance M, the package's own device
  p <- length(tr) - 1; st <- unique(r$study); k <- length(st); Y <- matrix(NA, k, p); S <- matrix(NA, k, p * (p + 1) / 2); pos <- matrix(NA, p, p); pos[lower.tri(pos, TRUE)] <- seq_len(p * (p + 1) / 2)
  for (q in seq_len(k)) { x <- r[r$study == st[q], ]; ar <- tr[tr %in% c(x$t1, x$t2)]; b <- ar[1]; v <- e <- matrix(0, length(ar), length(ar), dimnames = list(ar, ar))
    for (i in seq_len(nrow(x))) { e[x$t1[i], x$t2[i]] <- x$est[i]; e[x$t2[i], x$t1[i]] <- -x$est[i]; v[x$t1[i], x$t2[i]] <- v[x$t2[i], x$t1[i]] <- x$se[i]^2 }
    o <- if (b == tr[1]) ar[-1] else ar; m <- if (b == tr[1]) 0 else 1e4; j <- match(o, tr) - 1; Y[q, j] <- e[b, o]
    for (g in seq_along(o)) for (h in seq_len(g)) S[q, pos[j[g], j[h]]] <- m + (v[b, o[g]] + v[b, o[h]] - v[o[g], o[h]]) / 2 }
  z <- list(y = Y, S = S, df = sum(!is.na(Y)) - p, measure = "MD", coding = data.frame(id = seq_along(tr), treat = tr), reference = tr[1], N = k, p = p)
  n <- tryCatch({ grDevices::pdf(NULL); w <- nmarank(z, B = 1e5, method = "NH", ascending = d$smaller, digits = 10); grDevices::dev.off(); w }, error = function(e) conditionMessage(e))
  nb <- if (is.character(n)) NULL else as.numeric(n$RANKPROB[tr, 1])
  sc <- capture.output(eval(parse(text = d$script), new.env())); mt <- grep("MATCH", sc, value = TRUE)
  out[[length(out) + 1]] <- list(network = d$name, smaller = d$smaller, netmeta = max(abs(a - unlist(d$netmeta))), netmetaSucra = max(abs(s - unlist(d$netmetaSucra))), NMA = if (is.null(nb)) n else max(abs(nb - unlist(d$NMA))), script = mt)
  cat(sprintf("%-22s %-11s netmeta %.4f (SUCRA %.4f)  NMA %s  script: %s\n", d$name, dir, out[[length(out)]]$netmeta, out[[length(out)]]$netmetaSucra, format(out[[length(out)]]$NMA, digits = 2), mt)) }
writeLines(toJSON(list(R = R.version.string, netmeta = as.character(packageVersion("netmeta")), NMA = as.character(packageVersion("NMA")), largestDifference = out), digits = 6, auto_unbox = TRUE, pretty = TRUE), "reference.json")
