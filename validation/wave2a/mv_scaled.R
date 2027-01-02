# Scale-equivariant re-fit for multivariate-outcomes (tiny-variance case): REML is equivariant under y -> y/s, v -> v/s^2,
# so fitting at scale 1 and rescaling is the well-conditioned R answer. Args: infile (page json) case scale outfile.
suppressPackageStartupMessages({library(jsonlite); library(metafor)})
a <- commandArgs(TRUE)
recs <- fromJSON(a[1], simplifyVector = FALSE)$results
r <- Filter(function(r) r$case == a[2], recs)[[1]]
s <- as.numeric(a[3])
y <- as.numeric(unlist(lapply(r$input$y, function(v) if (is.null(v)) NA else v))) / s
v <- as.numeric(unlist(lapply(r$input$v, function(v) if (is.null(v)) NA else v))) / s^2
k <- length(y)
d <- data.frame(y = c(rbind(y, -y)), v = rep(v, each = 2), outcome = factor(rep(c("a", "b"), k)), study = rep(seq_len(k), each = 2))
f <- rma.mv(y, V = v, mods = ~0 + outcome, random = ~outcome | study, struct = "UN", data = d, method = "REML")
write_json(list(mu = as.numeric(f$b)[1] * s, se = f$se[1] * s, scale = s, metafor = as.character(packageVersion("metafor"))), a[4], auto_unbox = TRUE, digits = 17)
