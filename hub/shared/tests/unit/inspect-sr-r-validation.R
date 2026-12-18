# inspect-sr: the robustness re-pool table against metafor (rma, method = "PM") and meta (metagen).
# For each trial set the page shows k, the Paule-Mandel random-effects estimate with its 95% CI (normal),
# I^2 (metafor's tau^2-based I^2) and a 95% prediction interval mu +/- t_{k-1} sqrt(tau^2 + SE^2).
# The three sets follow the page's rule: all trials with a usable effect and SE; trials judged "no" or
# "some" concerns; trials judged "no concerns". Unjudged trials enter the first set only.
# 40 trial lists: k 1 to 25, tau^2 = 0 and > 0, effects on scales 1e-3 to 1e3, sets that are empty or
# hold one trial. Prediction interval: written from the metafor fit as b +/- qt(0.975, k - 1) *
# sqrt(tau2 + se^2), and also taken from meta::metagen(method.tau = "PM", method.predict = "V") (pi_meta).
# Run: Rscript inspect-sr-r-validation.R > inspect-sr-r-validation.json
suppressMessages({library(metafor); library(meta)})
num <- function(x) if (length(x) == 1 && is.finite(x)) sprintf("%.17g", x) else "null"
vec <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
ctl <- list(tol = 1e-14, maxiter = 10000)
fit <- function(y, s) {
  k <- length(y)
  if (k == 0) return('{"k":0}')
  if (k == 1) return(sprintf('{"k":1,"mu":%s,"lo":%s,"hi":%s}', num(y), num(y - qnorm(0.975) * s), num(y + qnorm(0.975) * s)))
  # The Paule-Mandel root is found to an ABSOLUTE tolerance on tau^2 (tol), so effects in small units
  # (tau^2 ~ 1e-8) would be fitted less exactly than the page fits them. The fit is scale-equivariant:
  # fit on y / u, s / u with u = median(s), and scale back.
  u <- median(s); y0 <- y / u; s0 <- s / u
  r <- rma(y0, s0^2, method = "PM", control = ctl)
  pi <- u * (as.numeric(r$b) + c(-1, 1) * qt(0.975, k - 1) * sqrt(r$tau2 + r$se^2))
  pm <- tryCatch({ m <- metagen(y0, s0, method.tau = "PM", prediction = TRUE, method.predict = "V", control = ctl); u * c(m$lower.predict, m$upper.predict) }, error = function(e) c(NA, NA))
  sprintf('{"k":%d,"mu":%s,"lo":%s,"hi":%s,"tau2":%s,"I2":%s,"pi":%s,"pi_meta":%s}', k, num(u * r$b[1]), num(u * r$ci.lb), num(u * r$ci.ub), num(u^2 * r$tau2), num(r$I2), vec(pi), vec(pm))
}
set.seed(50)
cases <- character(0)
for (i in 1:40) {
  k <- if (i <= 3) i else sample(2:25, 1)
  sc <- 10^sample(c(-3, -1, 0, 0, 0, 1, 3), 1)
  se <- signif(sc * runif(k, 0.05, 0.6), 4)
  tau <- if (i %% 3 == 0) 0 else sc * runif(1, 0, 0.5)
  y <- signif(rnorm(k, sc * rnorm(1, -0.2, 0.3), sqrt(tau^2 + se^2)), 5)
  ov <- sample(c("no", "some", "serious", ""), k, TRUE, c(0.4, 0.25, 0.2, 0.15))
  if (i == 7) ov[] <- "serious"; if (i == 8) ov[] <- "no"; if (i == 9) ov <- c("no", rep("serious", k - 1))
  sets <- list(rep(TRUE, k), ov %in% c("no", "some"), ov == "no")
  cases <- c(cases, sprintf('{"name":"c%d","est":%s,"se":%s,"overall":[%s],"sets":[%s]}', i, vec(y), vec(se), paste0('"', ov, '"', collapse = ","),
    paste(vapply(sets, function(s) fit(y[s], se[s]), ""), collapse = ",")))
}
cat(sprintf('{"R":"%s","metafor":"%s","meta":"%s","cases":[\n%s\n]}\n', R.version.string, packageVersion("metafor"), packageVersion("meta"), paste(cases, collapse = ",\n")))
