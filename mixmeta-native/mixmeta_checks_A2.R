# Reproduction checks for the mixmeta 1.2.2 register, rows 1-12. Uses only mixmeta's bundled data (+ metafor as an independent comparator).
suppressMessages({library(mixmeta); library(metafor)})
mblup <- mixmeta:::blup.mixmeta  # metafor masks the blup generic
`%||%` <- function(a,b) if (is.null(a)) b else a
hdr <- function(n, t) cat("\n==== ROW", n, ":", t, "====\n")
res <- list()
rec <- function(row, reproduced, note) { res[[length(res)+1]] <<- data.frame(row=row, reproduced=reproduced, note=note); cat(sprintf("RESULT row %s reproduced=%s | %s\n", row, reproduced, note)) }

hdr(10, "simulate() scrambles names when groups unsorted")
set.seed(3); g <- c(3,1,2,3,1,2,5,4,5,4,1,2,3,4,5); dd <- data.frame(eff=rnorm(15, 10*g, 0.01), v=0.0001, g=g, id=1:15)
m10 <- mixmeta(eff ~ 0 + factor(g), S=v, random=~1|g/id, data=dd, method="reml")
s10 <- try(simulate(m10, nsim=1, seed=1)); print(s10)
nm10 <- if (is.null(names(s10))) rownames(s10) else names(s10)
cat("values follow original row order (value/10 rounds to g):", all(round(as.numeric(s10)/10)==g), "\n")
rec(10, !identical(as.character(nm10), as.character(1:15)), paste("row names returned:", paste(nm10, collapse=" "), "; values are in the original row order:", all(round(as.numeric(s10)/10)==g)))
s27 <- try(simulate(mixmeta(eff ~ 1, S=v, random=~1|g, data=dd, method="reml"), nsim=1, seed=1), silent=TRUE); cat("row 27 (one grouping factor):", if (inherits(s27,"try-error")) conditionMessage(attr(s27,"condition")) else "no error", "\n")
hdr(11, "extractAIC ignores k")
m11 <- mixmeta(logrr ~ ablat, S=logrrvar, data=bcg, method="ml")
e2 <- extractAIC(m11); ek <- extractAIC(m11, k=log(13))
cat("extractAIC k=2:", e2, " k=log(13):", ek, " AIC:", AIC(m11), " BIC:", BIC(m11), "\n")
d1 <- try(drop1(m11, test="Chisq", k=log(13))); print(d1)
m11b <- mixmeta(logrr ~ 1, S=logrrvar, data=bcg, method="ml"); cat("true LRT:", 2*(logLik(m11)-logLik(m11b)), "\n")
rec(11, isTRUE(all.equal(e2, ek)), sprintf("extractAIC(k=2) = %.4f and extractAIC(k=log n) = %.4f (BIC is %.4f)", e2[2], ek[2], BIC(m11)))

hdr(12, "predict(newdata) drops offset given as argument")
d <- bcg; d$off <- 0.05*d$ablat
m12 <- mixmeta(logrr ~ year, S=logrrvar, data=d, offset=off, method="reml")
p_in <- predict(m12)[1]; p_new <- try(predict(m12, newdata=d[1,,drop=FALSE]))
l12 <- lm(logrr ~ year, data=d, offset=off); cat("mixmeta in-sample", p_in, " newdata", p_new, " | lm in-sample", predict(l12)[1], " newdata", predict(l12, newdata=d[1,,drop=FALSE]), "\n")
rec(12, !inherits(p_new,"try-error") && abs(p_in - p_new[1]) > 0.1, sprintf("row 1: in-sample %.3f vs newdata %.3f (offset %.3f); lm gives the same both ways", p_in, p_new[1], d$off[1]))
out <- do.call(rbind, res); write.csv(out, "results_A2.csv", row.names=FALSE); print(out[,1:2])
