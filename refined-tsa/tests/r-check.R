# Run from the repository root after: node refined-tsa/tests/r-export.cjs
# Uses only the simulated inputs exported from the page. No network or clinical datasets.
suppressPackageStartupMessages({ library(metafor); library(meta); library(jsonlite) })
source("refined-tsa/tests/exact-reference.R")
cases <- fromJSON("refined-tsa/tests/page-results.json", simplifyVector = FALSE)
checks <- 0L
close <- function(actual, expected, label, tol = 1e-8) {
  if (is.null(actual) || !is.finite(actual) || abs(actual - expected) > tol * max(1, abs(expected)))
    stop(label, ": page ", actual, ", R ", expected)
  checks <<- checks + 1L
}
references <- list()
for (ca in cases) {
  o <- ca$opts; r <- ca$result; d <- do.call(rbind, lapply(ca$rows, as.data.frame))
  outcome <- o$outcome; k <- nrow(d); pc <- if (is.null(o$pC)) sum(d$eC)/sum(d$nC) else o$pC
  pi <- if (outcome == "RD") pc + o$mc else pc * o$mc
  zs <- qnorm(.975) + qnorm(.9)
  vm <- if (outcome == "RD") (pc*(1-pc) + pi*(1-pi))/2 else ((pc+pi)/2)*(1-(pc+pi)/2)
  nf <- ceiling(4 * zs^2 * vm / (pc-pi)^2)
  close(r$ris$NF_full, nf, paste(ca$id, "fixed RIS"), 0)
  close(r$pC, pc, paste(ca$id, "control risk"))
  looks <- list()
  for (j in seq_len(k)) {
    dd <- d[seq_len(j), ]; L <- r$looks[[j]]
    mh <- suppressWarnings(metabin(dd$eI, dd$nI, dd$eC, dd$nC, sm=outcome, method="MH", random=FALSE))
    estf <- as.numeric(mh$TE.common); sef <- as.numeric(mh$seTE.common)
    close(L$estFixed, estf, paste(ca$id,j,"fixed estimate"))
    close(L$seFixed, sef, paste(ca$id,j,"fixed SE"))
    close(L$n, sum(dd$nI + dd$nC), paste(ca$id,j,"participants"), 0)
    close(L$timing, L$n/r$RIS, paste(ca$id,j,"information fraction"))
    naive <- c(estf-qnorm(.975)*sef, estf+qnorm(.975)*sef)
    tau <- 0; est <- estf; se <- sef; pred <- NULL; d2 <- 0; i2 <- 0; vr <- NULL
    if (j > 1) {
      # meta supplies raw RD effects and corrected variances; metafor supplies REML.
      y <- mh$TE; v <- mh$seTE^2
      fit <- suppressWarnings(rma(y, v, method="REML", control=list(threshold=1e-12, maxiter=10000)))
      tau <- fit$tau2; vr <- as.numeric(fit$se)^2
      mur <- as.numeric(fit$b); ser <- as.numeric(fit$se)
      q <- sum((y-weighted.mean(y,1/v))^2/v)
      i2 <- max(0,(q-j+1)/q); if (!is.finite(i2)) i2 <- 0
      d2 <- max(0,1-(1/sum(1/v))/vr)
      half <- qt(.975,j-1)*sqrt(tau+vr); pred <- c(mur-half,mur+half)
      close(L$tau2,tau,paste(ca$id,j,"tau2"))
      close(L$D2,d2,paste(ca$id,j,"D2"))
      close(L$I2,i2,paste(ca$id,j,"I2"))
      close(L$pi$lo,pred[1],paste(ca$id,j,"PI lower"))
      close(L$pi$hi,pred[2],paste(ca$id,j,"PI upper"))
      if (!r$fixed && tau > 1e-10) { est <- mur; se <- ser; naive <- c(est-qnorm(.975)*se,est+qnorm(.975)*se) }
    }
    close(L$est,est,paste(ca$id,j,"displayed effect"))
    close(L$z,est/se,paste(ca$id,j,"displayed z"))
    ni <- if (!r$fixed && tau > 1e-10) L$naiveRandom else L$naiveFixed
    close(ni[[1]],naive[1],paste(ca$id,j,"naive lower"))
    close(ni[[2]],naive[2],paste(ca$id,j,"naive upper"))
    looks[[j]] <- list(est=est,z=est/se,tau2=tau,naive=naive,pi=pred)
  }
  ris <- nf
  if (!r$fixed) {
    close(r$ris$NR_D2_full,ceiling(nf/(1-d2)),paste(ca$id,"D2 RIS"),0)
    close(r$ris$NR_I2_full,ceiling(nf/(1-i2)),paste(ca$id,"I2 RIS"),0)
    if (r$risUsed == "D2") ris <- ceiling(nf/(1-d2))
    if (r$risUsed == "tau2") {
      info <- zs^2/log(o$mc)^2 - 1/vr
      trials <- floor(tau*info)+1
      per <- ceiling(2*(1/pc+1/pi-2)/(trials/info-tau))
      ris <- sum(d$nI+d$nC)+trials*per
      close(r$ris$minTrial$minTrial,trials,paste(ca$id,"further trials"),0)
      close(r$ris$minTrial$perTrial[[1]],per,paste(ca$id,"participants per trial"),0)
    }
  }
  close(r$RIS,ris,paste(ca$id,"used RIS"),0)
  # Independently solve the efficacy boundaries; check the design inflation by its defining power equation.
  timing <- unlist(r$design$timing)
  inc <- diff(c(0,sapply(timing,function(t) side_spend("esOF",.05,t,2,"total"))))
  b <- ref_eff(timing,inc,2)
  I <- timing*r$root; state <- NULL; pw <- 0
  for (j in seq_along(I)) {
    pw <- pw + st_cross(state,I[j],b[j],zs,TRUE)
    if (j < length(I)) state <- st_adv(state,I[j],zs,region(2,b[j],NULL))
  }
  close(pw,.9,paste(ca$id,"design power"))
  u <- vapply(r$bounds,function(b) b$u,0.0); times <- if (max(u)>1) u/max(u) else u
  inc <- diff(c(0,sapply(times,function(t) side_spend("esOF",.05,t,2,"total"))))
  b <- ref_eff(u,inc,2)
  for (j in seq_along(u)) {
    close(r$bounds[[j]]$upper,b[j],paste(ca$id,j,"efficacy boundary"),1e-6)
    ix <- r$bounds[[j]]$index
    if (!is.null(ix)) {
      L <- r$looks[[ix+1]]; useR <- !r$fixed && !is.null(L$seRandom)
      se <- if (useR) L$seRandom else L$seFixed
      tsa <- looks[[ix+1]]$est+c(-1,1)*b[j]*se
      actual <- if (useR) L$tsaRandom else L$tsaFixed
      close(actual[[1]],tsa[1],paste(ca$id,ix+1,"TSA lower"),1e-6)
      close(actual[[2]],tsa[2],paste(ca$id,ix+1,"TSA upper"),1e-6)
      looks[[ix+1]]$upper <- b[j]; looks[[ix+1]]$tsa <- tsa
    }
  }
  references[[ca$id]] <- list(RIS=ris,looks=looks)
  cat(ca$id,": RIS",ris,", tau2",format(tau,digits=13),", last estimate",format(est,digits=13),"; checked\n")
}
large <- metabin(c(1000,1500),c(100000,100000),c(2000,3000),c(100000,100000),sm="RR",method="MH",random=FALSE)
close(0.0005896,large$seTE.common^2,"large synthetic counts variance",1e-14)
write_json(list(versions=list(R=R.version.string,metafor=as.character(packageVersion("metafor")),meta=as.character(packageVersion("meta"))),checks=checks,cases=references),
  "refined-tsa/tests/fixtures/repair-r.json",auto_unbox=TRUE,pretty=TRUE,digits=16,null="null")
cat(checks,"R checks passed\n")
