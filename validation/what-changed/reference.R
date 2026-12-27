# Shapley shares of the move in a random-effects result, by brute force over every order of the changes, with metafor.
# Written from the definition (all n! orders), not from the page's code (which weights the 2^n subsets).
suppressPackageStartupMessages(library(metafor))
fit <- function(d) { r <- rma(yi, vi, data = d, method = "REML", test = "knha", control = list(threshold = 1e-12, maxiter = 10000)); c(mu = as.numeric(r$b), lo = r$ci.lb, hi = r$ci.ub, tau2 = r$tau2) }
perms <- function(v) if (length(v) <= 1) list(v) else do.call(c, lapply(seq_along(v), function(i) lapply(perms(v[-i]), function(p) c(v[i], p))))
for (nm in names(cases)) {
  o <- cases[[nm]]$old[, c("lab", "yi", "vi")]; n <- cases[[nm]]$new[, c("lab", "yi", "vi")]; class(o) <- class(n) <- "data.frame"
  both <- intersect(o$lab, n$lab); moved <- both[abs(o$yi[match(both, o$lab)] - n$yi[match(both, n$lab)]) > 1e-12 | abs(o$vi[match(both, o$lab)] - n$vi[match(both, n$lab)]) > 1e-12]
  ch <- c(moved, setdiff(o$lab, n$lab), setdiff(n$lab, o$lab)); cache <- new.env()
  val <- function(made) { k <- paste(sort(made), collapse = "|"); if (k == "") k <- "none"; if (is.null(cache[[k]])) { d <- rbind(o[!(o$lab %in% made), ], n[n$lab %in% made, ]); cache[[k]] <- fit(d) }; cache[[k]] }
  P <- perms(seq_along(ch)); S <- matrix(0, length(ch), 4)
  for (p in P) { made <- character(0); prev <- val(made); for (j in p) { made <- c(made, ch[j]); v <- val(made); S[j, ] <- S[j, ] + (v - prev) / length(P); prev <- v } }
  for (j in seq_along(ch)) cat(sprintf("%s\t%s\t%s\n", nm, ch[j], paste(formatC(S[j, ], digits = 12, format = "g"), collapse = "\t")))
}
