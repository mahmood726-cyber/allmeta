# Independent base-R check of the negative-reference fit, using only simulated data.
# Run from the repo root with Rscript HTA/validation/andrews-kasy-negative-reference.R.
# Writes the fixture beside this script; no packages or network are required.
x <- c(.052, -.782, -.333, -.409, -.308, .201, -.635, -.340,
       -.383, -.102, -.951, -.240, -.437, .092, .063, -.038)
s <- c(.067, .445, .340, .158, .061, .345, .121, .476,
       .244, .056, .341, .455, .248, .449, .212, .173)
cuts <- c(-Inf, qnorm(.025), 0, qnorm(.975), Inf)
cell <- findInterval(x / s, cuts)
stopifnot(sum(cell == 1) > 0, sum(cell == 4) == 0)
# Natural parameters: mean, tau, beta2, beta3. Bottom cell fixed at 1,
# empty top cell fixed at 0. Integrate the latent normal over each cell.
log_terms <- function(p) {
  sd <- sqrt(s^2 + p[2]^2)
  beta <- c(1, p[3:4], 0)
  prob <- sapply(seq_len(4), function(j)
    pnorm((cuts[j + 1] * s - p[1]) / sd) -
      pnorm((cuts[j] * s - p[1]) / sd))
  log(beta[cell]) + dnorm(x, p[1], sd, log = TRUE) - log(drop(prob %*% beta))
}
decode <- function(p) c(p[1], exp(p[2:4]))
objective <- function(p) -sum(log_terms(decode(p)))
fits <- lapply(c(-.5, 0, .5), function(mu)
  nlminb(c(mu, log(.3), 0, 0), objective,
         control = list(iter.max = 2000, eval.max = 4000, rel.tol = 1e-10)))
best <- fits[[which.min(vapply(fits, function(f) f$objective, 0.0))]]
stopifnot(best$convergence == 0)
p <- decode(best$par)
# Richardson central differences, independent of the JS analytic derivatives.
jacobian <- function(fn, p) {
  vapply(seq_along(p), function(j) {
    h <- 1e-4 * max(1, abs(p[j]))
    diff <- function(h) {
      hi <- lo <- p; hi[j] <- hi[j] + h; lo[j] <- lo[j] - h
      (fn(hi) - fn(lo)) / (2 * h)
    }
    (4 * diff(h / 2) - diff(h)) / 3
  }, numeric(length(fn(p))))
}
score <- jacobian(log_terms, p)
info <- -jacobian(function(p) colSums(jacobian(log_terms, p)), p)
model <- solve((info + t(info)) / 2)
robust <- model %*% (length(x) * cov(score)) %*% model
se <- sqrt(diag(robust))
un <- nlminb(c(mean(x), log(sd(x))), function(p)
  -sum(dnorm(x, p[1], sqrt(s^2 + exp(2 * p[2])), log = TRUE)),
  control = list(rel.tol = 1e-13))
lrt <- 2 * (un$objective - best$objective)
values <- list(mu = p[1], tau = p[2], beta = c(1, p[3:4], 0),
               se = se, seModel = sqrt(diag(model)),
               ci = p[1] + c(-1, 1) * qnorm(.975) * se[1],
               logLik = -best$objective, lrt = lrt, lrtP = pchisq(lrt, 3, lower.tail = FALSE),
               unadjusted = c(un$par[1], exp(un$par[2])))
array <- function(v) paste0('[', paste(sprintf('%.17g', v), collapse = ','), ']')
json <- paste0('{"R":"', R.version.string, '","x":', array(x), ',"s":', array(s), ',\n',
               paste(vapply(names(values), function(n)
                 paste0('"', n, '":', array(values[[n]])), ''), collapse = ',\n'), '\n}')
writeLines(json, 'HTA/validation/andrews-kasy-negative-reference.json')
print(values, digits = 12)
