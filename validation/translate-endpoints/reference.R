# Independent check of multivariate-ma/translate.js. Fits by metafor::rma.mv and mixmeta; the information of G, the delta-method SE and the
# profile interval are computed here from explicit 2k x 2k matrices and from an optim() likelihood that shares no code or parametrisation
# with the page. Run in R or webR; set DIR to this folder.
suppressMessages({library(metafor); library(mixmeta); library(yaml)})
DIR <- if (dir.exists("/host/wt/translate-endpoints")) "/host/wt/translate-endpoints/validation/translate-endpoints" else "."
D <- yaml.load(paste(readLines(file.path(DIR, "datasets.json")), collapse = "\n"))   # JSON is YAML
num <- function(z) as.numeric(unlist(z))   # "Inf" and "-Inf" are strings in the JSON
# published data come from the packages, not from the JSON
b <- metadat::dat.berkey1998; pd <- b[b$outcome == "PD", ]; al <- b[b$outcome == "AL", ]
pub <- list(berkey1998 = cbind(pd$yi, pd$vi, al$yi, al$vi, pd$v2i), hyp = with(mixmeta::hyp, cbind(sbp, sbp_se^2, dbp, dbp_se^2, rho * sbp_se * dbp_se)))
out <- list()
for (nm in names(D)) {
  q <- D[[nm]]; M <- do.call(rbind, lapply(q$rows, num)); if (nm %in% names(pub)) M <- unname(pub[[nm]])
  k <- nrow(M); x <- num(q$x); y <- as.vector(t(M[, c(1, 3)])); S <- lapply(1:k, function(i) matrix(M[i, c(2, 5, 5, 4)], 2)); V <- as.matrix(bldiag(S))
  long <- data.frame(y = y, o = factor(rep(1:2, k)), s = rep(1:k, each = 2))
  ctl <- list(optimizer = "optim", optmethod = "Nelder-Mead", reltol = 1e-14, maxit = 20000)
  m <- rma.mv(y, V, mods = ~ o - 1, random = ~ o | s, struct = "UN", data = long, control = ctl)
  m2 <- rma.mv(y, V, mods = ~ o - 1, random = ~ o | s, struct = "UN", data = long)
  if (logLik(m2) > logLik(m) + 1e-9) m <- m2
  mm <- mixmeta(M[, c(1, 3)], M[, c(2, 5, 4)], method = "reml", control = list(reltol = 1e-14, maxiter = 1000))
  G <- diag(m$tau2); G[1, 2] <- G[2, 1] <- m$rho * sqrt(prod(m$tau2))
  eta <- G[1, 2] / G[1, 1]; est <- m$b[2] + eta * (x - m$b[1]); s2 <- G[2, 2] - G[1, 2]^2 / G[1, 1]
  # expected REML information with explicit matrices
  X <- kronecker(rep(1, k), diag(2)); Om <- V + kronecker(diag(k), G); W <- solve(Om); P <- W - W %*% X %*% solve(t(X) %*% W %*% X, t(X) %*% W)
  E <- lapply(list(c(1, 0, 0, 0), c(0, 1, 1, 0), c(0, 0, 0, 1)), function(e) kronecker(diag(k), matrix(e, 2)))
  I <- outer(1:3, 1:3, Vectorize(function(a, b) sum(diag(P %*% E[[a]] %*% P %*% E[[b]])) / 2)); VG <- solve(I)
  gr <- c(-G[1, 2] / G[1, 1]^2, 1 / G[1, 1], 0); ve <- drop(gr %*% VG %*% gr); cc <- c(-eta, 1)
  v <- drop(cc %*% vcov(m) %*% cc) + (x - m$b[1])^2 * ve; t <- qt(.975, k - 2); f <- (k - 1) / (k - 2)
  # ML likelihood by dmvnorm-type formula in (mu1, m, log sd1, eta, log sd2), optim with several starts
  nll <- function(p, m0 = NULL) { mu1 <- p[1]; if (is.null(m0)) { mx <- p[5] } else mx <- m0
    t1 <- exp(2 * p[2]); e <- p[3]; g <- matrix(c(t1, e * t1, e * t1, e^2 * t1 + exp(2 * p[4])), 2); mu <- c(mu1, mx - e * (x - mu1)); s <- 0
    for (i in 1:k) { L <- S[[i]] + g; d <- L[1] * L[4] - L[2]^2; if (!is.finite(d) || d <= 0) return(1e10); r <- M[i, c(1, 3)] - mu; s <- s + log(d) + (L[4] * r[1]^2 - 2 * L[2] * r[1] * r[2] + L[1] * r[2]^2) / d }
    s }
  best <- function(st, ...) { o <- NULL; for (s0 in st) for (h in c(0, -2)) { s1 <- s0; s1[4] <- s1[4] + h; for (r in 1:3) { a <- optim(s1, nll, ..., control = list(maxit = 4000, reltol = 1e-13)); s1 <- a$par }; if (is.null(o) || a$value < o$value) o <- a }; o }
  s0 <- c(m$b[1], log(G[1, 1]) / 2, eta, log(max(s2, 1e-3 * G[2, 2])) / 2, est)
  full <- best(list(s0)); cut <- k * log(1 + t^2 / (k - 2)); warm <- full$par[1:4]
  lr <- function(z) { a <- best(list(warm, full$par[1:4], c(m$b[1], s0[2], 0, log(G[2, 2]) / 2)), m0 = z); warm <<- a$par; a$value - full$value - cut }
  # the interval is the whole line when the likelihood at tau11 = tau12 = 0 is already inside the cut-off
  z1 <- sum(M[, 1] / M[, 2]) / sum(1 / M[, 2])
  zero <- optimize(function(ls) optim(c(z1, mean(M[, 3])), function(mu) { s <- 0; for (i in 1:k) { L <- S[[i]]; L[4] <- L[4] + exp(ls); r <- M[i, c(1, 3)] - mu; s <- s + log(det(L)) + sum(r * solve(L, r)) }; s }, method = "BFGS", control = list(reltol = 1e-13))$value, c(-25, log(20 * var(M[, 3]) + 1)), tol = 1e-8)$objective
  end <- function(sg) { if (zero - full$value < cut) return(sg * Inf)
    a <- sqrt(v); warm <<- full$par[1:4]; while (lr(est + sg * a) < 0) a <- a * 1.5; warm <<- full$par[1:4]; est + sg * uniroot(function(h) lr(est + sg * h), c(a / 1.5 * .5, a), tol = 1e-7 * a)$root }
  pg <- num(q$page$profile$ci); pr <- c(end(-1), end(1))
  out[[nm]] <- list(eta = eta, mixmeta_eta = mm$Psi[1, 2] / mm$Psi[1, 1], mean = est, meanSE = sqrt(v), etaSE = sqrt(f * ve), s2 = s2, rho = m$rho,
    deltaCI = est + c(-1, 1) * t * sqrt(f * v), deltaPI = est + c(-1, 1) * t * sqrt(f * (v + s2)), profileCI = pr, lrTau11Zero = zero - full$value, cut = cut, paper = est + c(-1, 1) * qnorm(.975) * sqrt(s2))
  p <- q$page; cat(sprintf("%-11s eta %.6f (page %.6f, mixmeta %.6f)  m %.6f (%.6f)  se %.6f (%.6f)  profile %.4f,%.4f (page %.4f,%.4f)\n", nm, eta, num(p$eta), out[[nm]]$mixmeta_eta, est, num(p$mean), sqrt(v), num(p$meanSE), pr[1], pr[2], pg[1], pg[2]))
}
js <- function(z) if (is.list(z)) paste0("{", paste0('"', names(z), '": ', vapply(z, js, ""), collapse = ",\n "), "}") else {
  w <- if (is.character(z)) paste0('"', z, '"') else ifelse(is.infinite(z), ifelse(z > 0, '"Inf"', '"-Inf"'), ifelse(is.na(z), "null", sprintf("%.12g", z)))
  if (length(z) > 1) paste0("[", paste(w, collapse = ", "), "]") else w }
ver <- lapply(c(metafor = "metafor", mixmeta = "mixmeta", metadat = "metadat"), function(z) as.character(packageVersion(z)))
writeLines(js(list(versions = ver, R = R.version.string, sets = out)), file.path(DIR, "reference.json"))
