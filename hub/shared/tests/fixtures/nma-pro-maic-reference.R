# Reference values for hub/shared/tests/unit/nma-pro-v2-maic.test.mjs (base R only; run in webR R 4.5.1).
# Usage: Rscript nma-pro-maic-reference.R nma-pro-maic-reference.json
# 60 patients. Weights: Signorovitch 2010 method of moments (minimise sum(exp(X a)), X centred at the target means).
# Outcome models: weighted glm of outcome on arm, HC0 (sandwich) variance.
out <- commandArgs(TRUE)[1]
n <- 60
d <- data.frame(arm = rep(c("A", "P"), n / 2),
                age = 40 + (seq_len(n) * 37) %% 31,
                male = as.numeric((seq_len(n) * 7) %% 5 < 2),
                y = as.numeric((seq_len(n) * 11) %% 7 < 3))
target <- c(age = 58, male = 0.55)
X <- cbind(d$age - target[1], d$male - target[2])
Q <- function(a) sum(exp(X %*% a)); G <- function(a) colSums(X * c(exp(X %*% a)))
a <- optim(c(0, 0), Q, G, method = "BFGS", control = list(reltol = 1e-15, maxit = 1000))$par
for (i in 1:20) { w <- c(exp(X %*% a)); a <- a - solve(crossprod(X * w, X), colSums(X * w)) }
w <- c(exp(X %*% a)); w <- w / sum(w) * n
D <- cbind(1, d$arm == "A")
hc0 <- function(link) {
  f <- suppressWarnings(glm(y ~ I(arm == "A"), quasibinomial(link), d, weights = w, start = if (link == "log") c(-1, 0) else NULL,
                            control = glm.control(epsilon = 1e-14, maxit = 200)))
  mu <- fitted(f); me <- f$family$mu.eta(f$linear.predictors); v <- mu * (1 - mu)
  B <- solve(crossprod(D * (w * me^2 / v), D)); M <- crossprod(D * (w * (d$y - mu) * me / v))
  c(unname(coef(f)[2]), sqrt((B %*% M %*% B)[2, 2]))
}
num <- function(v) paste0("[", paste(sprintf("%.15g", v), collapse = ","), "]")
writeLines(paste0('{"R":"', getRversion(), '","arm":["', paste(d$arm, collapse = '","'), '"],"age":', num(d$age), ',"male":', num(d$male),
  ',"y":', num(d$y), ',"target":', num(target), ',"alpha":', num(a), ',"ess":', num(sum(w)^2 / sum(w^2)), ',"wmin":', num(min(w)), ',"wmax":', num(max(w)),
  ',"OR":', num(hc0("logit")), ',"RR":', num(hc0("log")), ',"RD":', num(hc0("identity")), "}"), out)
