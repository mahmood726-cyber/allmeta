# Live R reference for bucher: netmeta (common effect) indirect A vs B through C, plus metafor FE pools of each link.
suppressPackageStartupMessages({library(netmeta); library(metafor); library(jsonlite)})
cases <- fromJSON("validation/r-hub-live/bucher/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s netmeta %s metafor %s\n", getRversion(), packageVersion("netmeta"), packageVersion("metafor")), file = stderr())
out <- list()
for (cs in cases) {
  n <- length(cs$rows)
  d <- data.frame(study = paste0("s", seq_len(n)),
                  TE = sapply(cs$rows, `[[`, 1), seTE = sapply(cs$rows, `[[`, 2),
                  treat1 = sapply(cs$rows, `[[`, 3), treat2 = sapply(cs$rows, `[[`, 4), stringsAsFactors = FALSE)
  A <- cs$A; B <- cs$B; C <- cs$C
  link <- function(T) {
    sel <- (d$treat1 == T & d$treat2 == C) | (d$treat1 == C & d$treat2 == T)
    g <- d[sel, ]; y <- ifelse(g$treat1 == T, g$TE, -g$TE)
    f <- rma.uni(yi = y, sei = g$seTE, method = "FE", test = "z")
    list(mu = unname(coef(f)[1]), se = unname(f$se))
  }
  ac <- link(A); bc <- link(B)
  nm <- suppressWarnings(netmeta(TE, seTE, treat1, treat2, studlab = study, data = d, sm = "MD",
                                 reference.group = C, common = TRUE, random = FALSE))
  mu <- nm$TE.common[A, B]; se <- nm$seTE.common[A, B]
  out[[cs$name]] <- list(dAC = ac$mu, seAC = ac$se, dBC = bc$mu, seBC = bc$se, mu = mu, se = se,
                         lo = nm$lower.common[A, B], hi = nm$upper.common[A, B], p = 2 * pnorm(-abs(mu / se)))
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE))
