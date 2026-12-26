crit <- data.frame(id=c("eff","bleed","qol"), type=c("benefit","harm","benefit"), w=c(5,3,2), worst=c(0,10,0), best=c(10,0,100))
perf <- list(A=c(7,6,60), B=c(9,9,50), C=c(5,2,80), D=c(8,5,70))
W <- crit$w/sum(crit$w)
val <- function(x, j) { (x - crit$worst[j])/(crit$best[j]-crit$worst[j]) }
V <- t(sapply(perf, function(p) sapply(1:3, function(j) val(p[j], j))))
res <- list()
for (j in 1:3) { ws <- seq(0,1,by=1e-5)
  lead <- sapply(ws, function(w) { wv <- (1-w)*W/(1-W[j]); wv[j] <- w; names(which.max(drop(V %*% wv))) })
  ch <- which(lead[-1] != lead[-length(lead)])
  cat("SWEEP", crit$id[j], "first:", lead[1], "cuts:", paste(round(ws[ch]+5e-6, 5), lead[ch+1], collapse=";"), "\n") }
# two-criterion no-SE case: random weights = uniform w on [0,1]; P(best) = interval length
W2 <- c(0.6,0.4); V2 <- V[,1:2]
ws <- seq(0,1,by=1e-6); lead <- sapply(ws, function(w) names(which.max(drop(V2 %*% c(w,1-w)))))
print(round(table(lead)/length(ws), 4))
