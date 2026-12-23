# B4 transported-nma page vs PACKAGES: ebal::ebalance (weights, ESS) + netmeta::netmeta/netrank (league, P-scores),
# tau2 = Paule-Mandel root of Q(tau2)=df (the repo's reference construction, hub/shared/tests/unit/transported-nma-r-validation.R,
# whose helper functions are reproduced below unchanged for the single "page example" case).
suppressPackageStartupMessages({library(netmeta); library(ebal); library(jsonlite)})
cat(R.version.string, "| netmeta", as.character(packageVersion("netmeta")), "| ebal", as.character(packageVersion("ebal")), "\n")
eb_w <- function(X, target) {
  X <- as.matrix(X); Z <- sweep(X, 2, target); Z <- sweep(Z, 2, apply(X, 2, sd), "/")
  e <- ebalance(Treatment = c(1, rep(0, nrow(Z))), X = rbind(0 * target, Z), constraint.tolerance = 1e-10, max.iterations = 2000, print.level = -1)
  stopifnot(e$converged); e$w / sum(e$w)
}
pm_tau2 <- function(TE, se, t1, t2, lab) {
  qf <- function(t2v) { m <- suppressWarnings(netmeta(TE, sqrt(se^2 + t2v), t1, t2, lab, common = TRUE, random = FALSE)); c(m$Q, m$df.Q) }
  q0 <- qf(0); df <- q0[2]; if (q0[1] <= df) return(0)
  hi <- 1; while (qf(hi)[1] > df) hi <- hi * 2
  uniroot(function(t) qf(t)[1] - df, c(0, hi), tol = 1e-15, maxiter = 1000)$root
}
nma <- function(TE, se, t1, t2, lab, trts, higher) {
  t2v <- pm_tau2(TE, se, t1, t2, lab)
  m <- suppressWarnings(netmeta(TE, se, t1, t2, lab, tau.preset = sqrt(t2v), common = FALSE, random = TRUE))
  list(tau2 = t2v, te = m$TE.random[trts, trts], se = m$seTE.random[trts, trts], pscore = netrank(m, small.values = if (higher) "undesirable" else "desirable")$ranking.random[trts])
}
# page example: row "A,B,y" means y = B - A, so netmeta treat1 = B-side, treat2 = A-side
t1 <- c("B","C","C","C","C","B"); t2 <- c("A","A","B","A","B","A")
TE <- c(0.20,0.55,0.30,0.62,0.18,0.34); se <- c(0.10,0.12,0.11,0.13,0.12,0.10)
age <- cbind(age = c(52,55,58,71,74,76)); n <- 6; lab <- 1:n; trts <- c("A","B","C")
w <- eb_w(age, c(age = 72))
src <- nma(TE, se, t1, t2, lab, trts, TRUE); tr <- nma(TE, se/sqrt(n*w), t1, t2, lab, trts, TRUE)
pg <- fromJSON("transported_nma_page.json")
res <- NULL; add <- function(q, p, r, tol) res <<- rbind(res, data.frame(quantity=q, page=p, R=r, absdiff=abs(p-r), tol=tol, ok=abs(p-r)<=tol))
for (i in 1:6) add(paste0("weight study ",i), pg$w[i], w[i], 1e-9)
add("ESS (Kish)", pg$ess, 1/sum(w^2), 1e-9)
for (nm in c("source","transported")) { R <- if (nm=="source") src else tr; P <- pg[[nm]]
  add(paste(nm,"tau2"), P$tau2, R$tau2, 1e-9)
  for (i in 1:3) for (j in 1:3) if (i != j) { add(sprintf("%s est %s,%s", nm, trts[i], trts[j]), P$te[i,j], R$te[i,j], 1e-8); add(sprintf("%s se %s,%s", nm, trts[i], trts[j]), P$se[i,j], R$se[i,j], 1e-9) }
  for (t in trts) add(paste(nm,"P-score",t), P$pscore[[t]], R$pscore[[t]], 1e-9) }
print(res, digits=10, row.names=FALSE); cat(sprintf("AGREE %d/%d\n", sum(res$ok), nrow(res)))
