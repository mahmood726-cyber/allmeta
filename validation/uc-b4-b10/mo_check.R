# B10 multi-outcome page vs R: independent R implementation (NOT a package) of the page's stated model, following the repo's
# multi-outcome-nma-r-validation.R reference(): generalised DL tau2 per outcome, residual correlation, GLS on observed rows;
# the GLS is also fitted with metafor::rma.mv and the two are required to agree.
suppressMessages({ library(metafor); library(Matrix); library(jsonlite) })
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")
pg <- fromJSON("mo_page.json")
d <- read.csv("linde2015_resp_remi.csv", header=FALSE, strip.white=TRUE, na.strings="NA", col.names=c("study","tA","tB","y1","se1","y2","se2"))
trts <- pg$treatments; K <- 2; nb <- length(trts)-1; n <- nrow(d); rows <- d
Xr <- matrix(0, n, nb)
for (i in 1:n) { a <- match(rows$tA[i], trts); b <- match(rows$tB[i], trts); if (a > 1) Xr[i, a-1] <- -1; if (b > 1) Xr[i, b-1] <- 1 }
Y <- as.matrix(rows[, c("y1","y2")]); S <- as.matrix(rows[, c("se1","se2")])
tau2 <- numeric(K); res <- matrix(NA, n, K)
for (k in 1:K) { ok <- !is.na(Y[,k]); df <- sum(ok)-nb
  Xk <- Xr[ok,,drop=FALSE]; W <- diag(1/S[ok,k]^2, sum(ok)); XtWXi <- solve(t(Xk)%*%W%*%Xk)
  P <- W - W%*%Xk%*%XtWXi%*%t(Xk)%*%W; Q <- c(t(Y[ok,k])%*%P%*%Y[ok,k]); tau2[k] <- max(0,(Q-df)/sum(diag(P)))
  res[ok,k] <- Y[ok,k] - c(Xk%*%XtWXi%*%t(Xk)%*%W%*%Y[ok,k]) }
both <- !is.na(Y[,1]) & !is.na(Y[,2]); ea <- res[both,1]; eb <- res[both,2]
r <- max(-0.99, min(0.99, sum(ea*eb)/sqrt(sum(ea^2)*sum(eb^2)))); R <- matrix(c(1,r,r,1),2)
Sig <- diag(sqrt(tau2),K) %*% R %*% diag(sqrt(tau2),K)
idx <- which(!is.na(t(Y))); ri <- (idx-1)%/%K+1; ko <- (idx-1)%%K+1
y <- t(Y)[idx]; v <- (t(S)[idx])^2; N <- length(y)
X <- matrix(0, N, nb*K); for (j in 1:N) X[j, (ko[j]-1)*nb + 1:nb] <- Xr[ri[j],]
V <- diag(v, N)
for (i in 1:N) for (j in 1:N) if (rows$study[ri[i]] == rows$study[ri[j]]) V[i,j] <- V[i,j] + Sig[ko[i],ko[j]]*(if (ri[i]==ri[j]) 1 else 0.5)
Vi <- solve(V); cv <- solve(t(X)%*%Vi%*%X); beta <- c(cv%*%t(X)%*%Vi%*%y); se <- sqrt(diag(cv))
f <- rma.mv(y, V, mods=X, intercept=FALSE, method="FE")
cat("base-R GLS vs metafor::rma.mv: max |beta diff| =", format(max(abs(c(f$beta)-beta)),digits=3), " max |se diff| =", format(max(abs(f$se-se)),digits=3), "\n")
cmp <- rbind(data.frame(q=c("tau2 outcome1","tau2 outcome2","Sigma12"), page=c(pg$taus[1]^2, pg$taus[2]^2, pg$Sigma[1,2]), R=c(tau2[1], tau2[2], Sig[1,2])),
  data.frame(q=c(paste("beta", rep(trts[-1],K), rep(c("resp","remi"),each=nb)), paste("se", rep(trts[-1],K), rep(c("resp","remi"),each=nb))), page=c(pg$beta, pg$se), R=c(beta, se)))
cmp$absdiff <- abs(cmp$page-cmp$R); cmp$ok <- cmp$absdiff <= 1e-9
options(width=200); print(cmp, digits=10, row.names=FALSE)
pl <- which(trts[-1]=="Placebo"); cat(sprintf("Placebo vs Hypericum: response %.4f remission %.4f (paper: -0.7279, -0.7001)\n", beta[pl], beta[nb+pl]))
cat(sprintf("AGREE %d/%d (tolerance 1e-9 absolute)\n", sum(cmp$ok), nrow(cmp)))
