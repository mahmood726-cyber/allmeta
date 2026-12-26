# Amendment A3: crr's own estimating equation evaluated at the app's log sHR (crr(..., init = b_app, maxiter = 0)),
# and metafor pooling of (b_app, crr SE at b_app) per oracle set. Reads fixtures/oracle.json and fixtures/app-shr.json.
suppressMessages({ library(cmprsk); library(metafor); library(jsonlite) })
o <- fromJSON(file.path("fixtures", "oracle.json"), simplifyVector = FALSE)
a <- fromJSON(file.path("fixtures", "app-shr.json"), simplifyVector = FALSE)
num <- function(x) if (is.null(x) || length(x) == 0 || !is.finite(x)) NULL else unname(x)
rows <- list(); pooled <- list()
for (s in o$sets) {
  yi <- c(); vi <- c(); lab <- c()
  for (st in s$studies) {
    hit <- Filter(function(r) r$set == s$id && r$label == st$label, a)
    if (!length(hit) || is.null(hit[[1]]$b)) next
    b <- hit[[1]]$b
    f <- crr(unlist(st$time), unlist(st$status), cov1 = cbind(arm = unlist(st$arm)), init = b, maxiter = 0)
    se <- sqrt(f$var[1, 1])
    rows[[length(rows) + 1]] <- list(set = s$id, label = st$label, b_app = b, score_at_app = num(f$score[1]), se_crr_at_app = num(se))
    yi <- c(yi, b); vi <- c(vi, se^2); lab <- c(lab, st$label)
  }
  if (length(yi)) {
    ctl <- list(threshold = 1e-12, maxiter = 1000)
    re <- rma(yi, vi, method = "REML", control = ctl); fe <- rma(yi, vi, method = "FE")
    p <- list(k = length(yi), labels = lab, fe = list(mu = num(fe$b[1]), se = num(fe$se)),
              reml = list(mu = num(re$b[1]), se = num(re$se), tau2 = num(re$tau2)))
    if (length(yi) >= 2) {
      kn <- rma(yi, vi, method = "REML", test = "knha", control = ctl); q <- qt(0.975, length(yi) - 1); sp <- sqrt(re$tau2 + re$se^2)
      p$knha <- list(ci_lb = num(kn$ci.lb), ci_ub = num(kn$ci.ub)); p$pi_t <- list(lb = num(re$b[1] - q * sp), ub = num(re$b[1] + q * sp))
    }
    pooled[[s$id]] <- p
  }
}
res <- list(meta = list(R = R.version.string, cmprsk = as.character(packageVersion("cmprsk")), metafor = as.character(packageVersion("metafor"))),
            rows = rows, pooled = pooled)
writeLines(toJSON(res, auto_unbox = TRUE, digits = NA, null = "null"), file.path("fixtures", "oracle-root.json"))
cat("rows", length(rows), "sets", length(pooled), "\n")
