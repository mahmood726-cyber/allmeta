# Run from the fixture directory. Optional second argument requires metafor.
args <- commandArgs(trailingOnly = TRUE)
destination <- if (length(args)) args[1] else "r-results.tsv"
has_metafor <- requireNamespace("metafor", quietly = TRUE)
if ("--require-metafor" %in% args && !has_metafor) stop("Install metafor to run the package check.")

studies <- read.delim("studies.tsv")
models <- read.delim("models.tsv")

base_fit <- function(y, v, method, inference) {
  df <- length(y) - 1L
  fixed_w <- 1 / v
  Q <- sum(fixed_w * (y - weighted.mean(y, fixed_w))^2)
  C <- sum(fixed_w) - sum(fixed_w^2) / sum(fixed_w)
  tau2 <- max(0, (Q - df) / C)
  if (method == "REML") {
    score <- function(t2) {
      w <- 1 / (v + t2)
      sum((w * (y - weighted.mean(y, w)))^2) - sum(w) + sum(w^2) / sum(w)
    }
    # This bracket covers the interior root for the fixture's REML case.
    tau2 <- uniroot(score, c(0, max(1, 10 * var(y))), tol = 1e-12)$root
  }
  w <- 1 / (v + tau2)
  mu <- weighted.mean(y, w)
  q <- sum(w * (y - mu)^2) / df
  multiplier <- switch(inference, z = 1, knha = q, adhoc = max(1, q))
  se <- sqrt(multiplier / sum(w))
  crit <- if (inference == "z") qnorm(.975) else qt(.975, df)
  stat <- mu / se
  p <- if (inference == "z") 2 * pnorm(-abs(stat)) else 2 * pt(-abs(stat), df)
  c(tau2 = tau2, mu = mu, se = se, lower = mu - crit * se, upper = mu + crit * se,
    stat = stat, p = p, Q = Q, p_Q = pchisq(Q, df, lower.tail = FALSE),
    I2_Q = max(0, 100 * (Q - df) / Q), I2_model = 100 * tau2 / (tau2 + df / C),
    hk_scale = q)
}

rows <- lapply(seq_len(nrow(models)), function(i) {
  model <- models[i, ]
  d <- studies[studies$case == model$case, ]
  transform <- if (d$scale[1] == "HR") log else identity
  y <- transform(d$effect)
  v <- ((transform(d$upper) - transform(d$lower)) / 3.92)^2
  fit <- base_fit(y, v, model$method, model$inference)
  results <- data.frame(id = model$id, engine = "base_R", as.list(fit))
  if (has_metafor) {
    m <- metafor::rma.uni(yi = y, vi = v, method = model$method, test = model$inference,
                         control = list(threshold = 1e-12))
    mf <- c(tau2 = m$tau2, mu = as.numeric(m$b), se = m$se, lower = m$ci.lb,
            upper = m$ci.ub, stat = m$zval, p = m$pval, Q = m$QE, p_Q = m$QEp,
            I2_Q = max(0, 100 * (m$QE - (m$k - 1)) / m$QE), I2_model = m$I2,
            hk_scale = unname(fit["hk_scale"]))
    stopifnot(all(abs(fit - mf) < 1e-8))
    results <- rbind(results, data.frame(id = model$id, engine = "metafor", as.list(mf)))
  }
  results
})
write.table(do.call(rbind, rows), destination, sep = "\t", row.names = FALSE, quote = FALSE)
cat(R.version.string, "\n")
if (has_metafor) cat("metafor", as.character(packageVersion("metafor")), "\n")
cat(nrow(models), "models executed\n")
