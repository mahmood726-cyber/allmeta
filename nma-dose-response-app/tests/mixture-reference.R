# Independent base-R checks on synthetic effects only. Run from the checkout root.
# The two separated clusters have effectively zero cross-cluster density.
y <- c(.10, .12, .08, .11, .09, .90, .92, .88, .91, .89)
v <- rep(.0004, length(y))
ll <- sum(log(.5 * dnorm(y, .1, sqrt(v)) + .5 * dnorm(y, .9, sqrt(v))))
two <- data.frame(case = "two", mean1 = .1, mean2 = .9, weight1 = .5,
                  tau = 0, logLik = ll, bic = -2 * ll + 4 * log(length(y)))

# Heteroscedastic one-component ML, profiling the precision-weighted mean.
y <- c(-.8, -.3, .1, .5, 1.2, 1.8)
v <- c(.02, .08, .03, .2, .04, .12)
mu <- function(t) weighted.mean(y, 1 / (v + t))
nll <- function(t) -sum(dnorm(y, mu(t), sqrt(v + t), log = TRUE))
t <- optimize(nll, c(0, diff(range(y))^2), tol = 1e-12)$minimum
if (nll(0) <= nll(t)) t <- 0
one <- data.frame(case = "heterogeneous", mean1 = mu(t), mean2 = NA, weight1 = 1,
                  tau = sqrt(t), logLik = -nll(t), bic = 2 * nll(t) + 2 * log(length(y)))
options(digits = 17)
write.csv(rbind(two, one), "nma-dose-response-app/tests/mixture-reference.csv", row.names = FALSE)
print(rbind(two, one))
