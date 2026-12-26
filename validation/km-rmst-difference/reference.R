# Rscript reference.R  (run in this folder; needs survRM2 and jsonlite) -> reference.json
library(survRM2)
D <- jsonlite::fromJSON("datasets.json", simplifyVector = TRUE, simplifyDataFrame = TRUE, simplifyMatrix = FALSE)
z <- qnorm(.975); out <- list()
for (i in seq_len(nrow(D))) {
  a <- D$a[[i]]; b <- D$b[[i]]; tau <- D$tau[i]
  f <- rmst2(c(a$time, b$time), c(a$event, b$event), rep(0:1, c(nrow(a), nrow(b))), tau = tau)
  u <- unname(f$unadjusted.result[1, 1:3]); s <- unname(c(f$RMST.arm0$rmst[2], f$RMST.arm1$rmst[2])); m <- unname(c(f$RMST.arm0$rmst[1], f$RMST.arm1$rmst[1]))
  small <- NULL
  if (all(s > 0)) {
    # interval on y = log(-log(q)), q = RMST / tau, written through the generic delta method and back-transformed
    y <- log(-log(m / tau)); g <- 1 / ((m / tau) * log(m / tau)); w <- z * abs(g) * s / tau
    lo <- tau * exp(-exp(y + w)); hi <- tau * exp(-exp(y - w)); d <- m[2] - m[1]
    small <- c(d - sqrt((m[2] - lo[2])^2 + (hi[1] - m[1])^2), d + sqrt((hi[2] - m[2])^2 + (m[1] - lo[1])^2))
  }
  out[[i]] <- list(rmst = m, se = s, diff = u[1], wald = u[2:3], small = small)
}
v <- list(R = R.version.string, survRM2 = as.character(packageVersion("survRM2")), survival = as.character(packageVersion("survival")))
writeLines(jsonlite::toJSON(list(versions = v, results = out), auto_unbox = TRUE, digits = NA, null = "null"), "reference.json")
