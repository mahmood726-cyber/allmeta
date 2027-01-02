# meta-bench-A-binary.R: R references for the "allmeta pages against the faults registered for R package meta" bench,
# lane A (binary data, zero cells, leave-one-out, cumulative, exclusion). Register: r-package-bug-registers/meta_register.csv
# (131 rows, written for meta 9.0-0), rows 1-5, 9-13, 36, 59, 60, 83, 87, 88, 91, 99, 100, 104, 107.
#
# Every reference here is a FRESH fit of the studies that are analysed (a new metabin / metainc / rma call on the
# subset), never update(), metainf(), metacum() or exclude=, which are the routes the register reports as faulty.
# Made with R 4.5.1, meta 8.3-0, metafor 4.8-0 (the repo's bundled webR). Run:
#   MB_PART=zero       MB_OUT=<dir> Rscript meta-bench-A-binary.R   -> meta-bench-A-binary-zero-cells.json   (slow: MB_SPLIT=1..4 writes
#                                                                      ...-zero-cells.part<i>.json, the fixture is their sets in id order)
#   MB_PART=persontime MB_OUT=<dir> Rscript meta-bench-A-binary.R   -> meta-bench-A-binary-person-time.json
#   MB_PART=effects    MB_OUT=<dir> Rscript meta-bench-A-binary.R   -> meta-bench-A-binary-effects.json
#   MB_PART=misc       MB_OUT=<dir> Rscript meta-bench-A-binary.R   -> meta-bench-A-binary-misc.json
# Iterative tau^2 estimators run with control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000), the control the
# pages' own R scripts print: metafor's default stopping rule (1e-5) leaves tau^2 off in the third digit.
suppressMessages({library(meta); library(metafor)})
part <- Sys.getenv("MB_PART", "zero"); outdir <- Sys.getenv("MB_OUT", "."); split <- Sys.getenv("MB_SPLIT", "")
# minimal JSON writer (jsonlite is not in the webR bundle)
jn <- function(x) { if (is.null(x)) return("null"); if (is.list(x)) { if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', vapply(x, jn, ""), collapse=","), "}")) else return(paste0("[", paste(vapply(x, jn, ""), collapse=","), "]")) }
  if (is.character(x)) { v <- paste0('"', gsub('"','\\\\"', x), '"') } else if (is.logical(x)) { v <- ifelse(is.na(x), "null", ifelse(x, "true", "false")) } else { v <- ifelse(is.finite(x), sprintf("%.17g", x), "null") }
  if (length(x) == 1 && is.null(attr(x, "arr"))) v else paste0("[", paste(v, collapse=","), "]") }
arr <- function(x) { attr(x, "arr") <- TRUE; x }
prov <- list(R=paste(R.version$major, R.version$minor, sep="."), meta=as.character(packageVersion("meta")), metafor=as.character(packageVersion("metafor")),
  control="threshold=1e-12 tol=1e-12 maxiter=10000", register="meta_register.csv (meta 9.0-0), lane A rows")
tight <- list(threshold=1e-12, tol=1e-12, maxiter=10000)

# ---- the zero-cell 2x2 sets (shared by parts zero and misc) ----
set.seed(20261224)
mk <- function(k) { n1 <- sample(8:60, k, TRUE); n2 <- sample(8:60, k, TRUE); p <- runif(1, .01, .15)
  e1 <- rbinom(k, n1, p); e2 <- rbinom(k, n2, p * runif(1, .5, 2.5)); e2 <- pmin(e2, n2)
  z <- sample(k, sample(1:2,1)); e1[z[1]] <- 0; if (length(z) > 1) { if (runif(1) < .5) { e1[z[2]] <- 0; e2[z[2]] <- 0 } else e2[z[2]] <- 0 }
  if (runif(1) < .15) { j <- sample(k,1); e1[j] <- n1[j] }   # an arm where everyone has the event
  if (runif(1) < .07) { j <- sample(k,1); e1[j] <- n1[j]; e2[j] <- n2[j] }
  data.frame(e1=e1,n1=n1,e2=e2,n2=n2) }
fixed <- list(data.frame(e1=c(0,2,0,4,1,6), n1=c(20,30,25,40,50,60), e2=c(3,5,0,9,0,12), n2=c(20,30,25,40,50,60)),
              data.frame(e1=c(0,0,3,5), n1=c(15,22,30,41), e2=c(0,4,0,8), n2=c(15,20,33,39)),
              data.frame(e1=c(10,0,7), n1=c(10,12,30), e2=c(9,2,3), n2=c(10,14,30)))
bsets <- c(fixed, lapply(1:37, function(i) mk(sample(3:7,1))))

if (part == "zero") {
  one <- function(d, sm, mt) {
    m <- tryCatch(suppressWarnings(metabin(e1,n1,e2,n2,data=d,sm=sm,method="MH",method.tau=mt,control=tight)), error=function(e) NULL)
    if (is.null(m)) return(list(err=TRUE))
    list(k=m$k, tec=m$TE.common, sec=m$seTE.common, ter=m$TE.random, ser=m$seTE.random, tau2=m$tau2, Q=m$Q, I2=m$I2) }
  # metafor 5.x defaults written out: no continuity correction in the CMH test, double-zero tables kept for Q
  mhf <- function(d, measure) { r <- tryCatch(suppressWarnings(rma.mh(ai=e1,n1i=n1,ci=e2,n2i=n2,data=d,measure=measure,drop00=FALSE,correct=FALSE)), error=function(e) NULL)
    if (is.null(r)) return(list(err=TRUE)); list(b=as.numeric(r$beta), se=r$se, QE=r$QE, QEp=r$QEp, MH=if (is.null(r$MH)) NA else r$MH, TA=if (is.null(r$TA)) NA else r$TA, k=r$k) }
  pef <- function(d) { r <- tryCatch(suppressWarnings(rma.peto(ai=e1,n1i=n1,ci=e2,n2i=n2,data=d)), error=function(e) NULL)
    if (is.null(r)) return(list(err=TRUE)); list(b=as.numeric(r$beta), se=r$se, QE=r$QE, k=r$k) }
  cmh <- function(d) { a <- array(0, c(2,2,nrow(d))); for (i in 1:nrow(d)) a[,,i] <- matrix(c(d$e1[i], d$n1[i]-d$e1[i], d$e2[i], d$n2[i]-d$e2[i]),2,byrow=TRUE)
    as.numeric(tryCatch(suppressWarnings(mantelhaen.test(a, correct=FALSE)$statistic), error=function(e) NA)) }   # base R; needs 2 or more strata
  named <- function(v, f) setNames(lapply(v, f), v)
  sub <- function(d) { k <- nrow(d); subs <- c(list(full=1:k), setNames(lapply(1:k, function(i) setdiff(1:k,i)), paste0("loo",1:k)), setNames(lapply(1:k, function(i) 1:i), paste0("cum",1:k)))
    lapply(subs, function(ix) { dd <- d[ix,,drop=FALSE]
      list(meta=named(c("OR","RR","RD"), function(sm) named(c("REML","DL","PM"), function(mt) one(dd,sm,mt))),
           rmamh=named(c("OR","RR","RD"), function(ms) mhf(dd,ms)), peto=pef(dd), cmh=cmh(dd)) }) }
  idx <- seq_along(bsets); if (nzchar(split)) idx <- idx[((idx-1) %% 4)+1 == as.integer(split)]
  sets <- lapply(idx, function(i) list(id=i, e1=arr(bsets[[i]]$e1), n1=arr(bsets[[i]]$n1), e2=arr(bsets[[i]]$e2), n2=arr(bsets[[i]]$n2), ref=sub(bsets[[i]])))
  writeLines(jn(list(provenance=prov, sets=sets)), file.path(outdir, paste0("meta-bench-A-binary-zero-cells", if (nzchar(split)) paste0(".part", split) else "", ".json")))
}

if (part == "persontime") {
  set.seed(4242)
  mkp <- function(k) { t1 <- round(runif(k, 50, 3000)); t2 <- round(runif(k, 50, 3000)); r <- runif(1, .002, .02)
    e1 <- rpois(k, t1*r); e2 <- rpois(k, t2*r*runif(1,.5,2)); z <- sample(k, 2); e1[z[1]] <- 0; e1[z[2]] <- 0; e2[z[2]] <- 0
    if (runif(1) < .4) { j <- sample(k,1); e2[j] <- 0 }
    data.frame(e1=e1,t1=t1,e2=e2,t2=t2) }
  psets <- c(list(data.frame(e1=c(5,0,12,0,7,3), t1=c(400,300,900,250,800,150), e2=c(9,4,20,0,6,0), t2=c(420,310,880,260,790,160))), lapply(1:23, function(i) mkp(sample(3:7,1))))
  cfg <- list(c("IRR","MH"), c("IRR","Cochran"), c("IRR","Inverse"), c("IRD","MH"), c("IRD","Inverse"), c("IRSD","Inverse")); cn <- sapply(cfg, paste, collapse="_")
  fit <- function(d, sm, method, excl=NULL) { m <- tryCatch(suppressWarnings(if (is.null(excl)) metainc(e1,t1,e2,t2,data=d,sm=sm,method=method,method.tau="DL") else metainc(e1,t1,e2,t2,data=d,sm=sm,method=method,method.tau="DL",exclude=excl)), error=function(e) NULL)
    if (is.null(m)) return(list(err=TRUE)); list(k=m$k, tec=m$TE.common, sec=m$seTE.common, ter=m$TE.random, ser=m$seTE.random, tau2=m$tau2, Q=m$Q) }
  sets <- lapply(seq_along(psets), function(i) { d <- psets[[i]]; k <- nrow(d); dz <- d$e1==0 & d$e2==0
    subs <- c(list(full=1:k, nodz=which(!dz)), setNames(lapply(1:k, function(j) setdiff(1:k,j)), paste0("loo",1:k)))
    big <- which.max(d$e1 + d$e2)   # the register route for row 2: exclude = (not subsetting) the study with most events
    list(id=i, e1=arr(d$e1), t1=arr(d$t1), e2=arr(d$e2), t2=arr(d$t2), big=big,
      ref=lapply(subs, function(ix) setNames(lapply(cfg, function(cf) fit(d[ix,,drop=FALSE], cf[1], cf[2])), cn)),
      meta_exclude_big=setNames(lapply(cfg, function(cf) fit(d, cf[1], cf[2], excl=seq_len(k)==big)), cn)) })
  # register row 3: one missing count
  d <- psets[[1]]; d$e1[3] <- NA
  na3 <- setNames(lapply(c("MH","Cochran","Inverse"), function(mth) { m <- suppressWarnings(metainc(e1,t1,e2,t2,data=d,sm="IRR",method=mth)); list(tec=m$TE.common, sec=m$seTE.common, k=m$k) }), c("MH","Cochran","Inverse"))
  writeLines(jn(list(provenance=prov, sets=sets, row3_missing_count_set1_study3=na3)), file.path(outdir, "meta-bench-A-binary-person-time.json"))
}

if (part == "effects") {
  # effect + SE sets: meta's study estimates of zero-cell binary sets (what a user would paste into an effect + SE page)
  set.seed(99)
  mke <- function(k) { n1 <- sample(10:80, k, TRUE); n2 <- sample(10:80, k, TRUE); e1 <- rbinom(k, n1, .08); e2 <- rbinom(k, n2, .16); z <- sample(k,2); e1[z[1]] <- 0; e2[z[2]] <- 0
    m <- suppressWarnings(metabin(e1,n1,e2,n2,sm="OR")); ok <- !is.na(m$TE); list(yi=m$TE[ok], sei=m$seTE[ok]) }
  esets <- c(list(list(yi=c(-2.1041341542702074,-1.0296194171811581,-0.9694005571881036,1.1090598299001324,-0.8109302162163288), sei=c(1.5464920402840812,0.8793189213125796,0.6513389472789296,1.6397831834998473,0.5477225575051661))),
    lapply(1:15, function(i) mke(sample(4:9,1))), list(list(yi=c(0.1,0.1,0.1,0.1), sei=c(.2,.2,.2,.2)), list(yi=c(-0.5,0.9,0.2), sei=c(.1,.1,.1))))
  ctl <- c(tight, list(stepadj=0.5))
  f1 <- function(y, s, method, test="z") { if (length(y) == 1) return(list(b=y, se=s, tau2=0, QE=0, I2=0, k=1)); r <- tryCatch(suppressWarnings(rma(y, sei=s, method=method, test=test, control=ctl)), error=function(e) NULL)
    if (is.null(r)) return(list(err=TRUE)); list(b=as.numeric(r$beta), se=r$se, lb=r$ci.lb, ub=r$ci.ub, tau2=r$tau2, QE=r$QE, QEp=r$QEp, I2=r$I2, H2=r$H2, k=r$k) }
  sets <- lapply(seq_along(esets), function(i) { y <- esets[[i]]$yi; s <- esets[[i]]$sei; k <- length(y)
    subs <- c(list(full=1:k), setNames(lapply(1:k, function(j) setdiff(1:k,j)), paste0("loo",1:k)), setNames(lapply(1:k, function(j) 1:j), paste0("cum",1:k)))
    bj <- tryCatch({ r <- rma(y, sei=s, method="REML", control=ctl); b <- suppressWarnings(baujat(r, plot=FALSE)); list(x=arr(b$x), y=arr(b$y)) }, error=function(e) list(err=TRUE))
    list(id=i, yi=arr(y), sei=arr(s), baujatREML=bj,
         ref=lapply(subs, function(ix) list(REML=f1(y[ix], s[ix], "REML"), PM=f1(y[ix], s[ix], "PM"), PMadhoc=f1(y[ix], s[ix], "PM", "adhoc"), DL=f1(y[ix], s[ix], "DL"), EE=f1(y[ix], s[ix], "EE")))) })
  writeLines(jn(list(provenance=prov, sets=sets)), file.path(outdir, "meta-bench-A-binary-effects.json"))
}

if (part == "misc") {
  out <- list(provenance=prov)
  d <- bsets[[1]]
  # row 12: update(Peto, method = "Inverse") against a fresh inverse-variance fit
  mp <- metabin(e1,n1,e2,n2,data=d,sm="OR",method="Peto"); u <- suppressWarnings(update(mp, method="Inverse")); mi <- metabin(e1,n1,e2,n2,data=d,sm="OR",method="Inverse")
  out$row12 <- list(update_te=u$TE.common, update_k=u$k, fresh_te=mi$TE.common, fresh_se=mi$seTE.common, fresh_k=mi$k)
  # row 36: meta's "Q.CMH" against the Cochran-Mantel-Haenszel statistic of base R (tables with events only: meta drops the double-zero study)
  m <- metabin(e1,n1,e2,n2,data=d,sm="OR"); a <- array(0, c(2,2,6)); for (i in 1:6) a[,,i] <- matrix(c(d$e1[i], d$n1[i]-d$e1[i], d$e2[i], d$n2[i]-d$e2[i]),2,byrow=TRUE)
  out$row36 <- list(meta_Q_CMH=m$Q.CMH, mantelhaen=as.numeric(mantelhaen.test(a, correct=FALSE)$statistic))
  # row 104: one study with a zero cell, risk ratio: study row against "pooled" row
  m1 <- metabin(0,20,3,20,sm="RR"); out$row104 <- list(te=m1$TE, se_study=m1$seTE, se_common=m1$seTE.common)
  # row 107: update(x, method.tau = "DL") against a fresh DL fit (heterogeneous tables)
  db2 <- data.frame(e1=c(1,12,3,14,2,16), n1=c(20,30,25,40,50,60), e2=c(8,5,9,9,12,12), n2=c(20,30,25,40,50,60))
  m0 <- metabin(e1,n1,e2,n2,data=db2,sm="OR"); u <- update(m0, method.tau="DL"); f <- metabin(e1,n1,e2,n2,data=db2,sm="OR",method.tau="DL")
  out$row107 <- list(e1=arr(db2$e1), n1=arr(db2$n1), e2=arr(db2$e2), n2=arr(db2$n2), fresh=list(tau2=f$tau2, Q=f$Q, te=f$TE.random, se=f$seTE.random), update=list(tau2=u$tau2, Q=u$Q, te=u$TE.random, se=u$seTE.random))
  # row 1: common tau^2 across subgroups with one study excluded: exclude = against a fresh fit of the retained studies
  set.seed(1); k <- 10; n <- sample(30:90,k,TRUE); e1 <- rbinom(k,n,.2); e2 <- rbinom(k,n,.3); g <- rep(c("a","b"),5); ex <- rep(FALSE,k); ex[4] <- TRUE; e1[4] <- 25
  a <- suppressWarnings(metabin(e1,n,e2,n,sm="OR",subgroup=g,tau.common=TRUE,exclude=ex,method="Inverse",control=tight)); b <- metabin(e1[!ex],n[!ex],e2[!ex],n[!ex],sm="OR",subgroup=g[!ex],tau.common=TRUE,method="Inverse",control=tight)
  mm <- metabin(e1,n,e2,n,sm="OR",method="Inverse")
  out$row1 <- list(yi=arr(mm$TE), sei=arr(mm$seTE), group=arr(g), excluded_index=4,
    exclude_route=list(tau2=a$tau2.resid, te=arr(a$TE.random.w), se=arr(a$seTE.random.w)), fresh=list(tau2=b$tau2.resid, te=arr(b$TE.random.w), se=arr(b$seTE.random.w), Qb=b$Q.b.random))
  # row 5: sample size weighting with a double-zero study (not offered by any allmeta binary page; recorded for the table)
  s1 <- suppressWarnings(metabin(e1,n1,e2,n2,data=d,sm="OR",method="SSW")); s2 <- suppressWarnings(metabin(e1,n1,e2,n2,data=d[-3,],sm="OR",method="SSW"))
  out$row5 <- list(with_double_zero_se=s1$seTE.common, without_se=s2$seTE.common)
  # analyse-my-data convention: rma(measure, counts, REML, Knapp-Hartung); double-zero tables kept with the 0.5 correction
  ctl <- list(threshold=1e-12, maxiter=10000, stepadj=0.5)
  fa <- function(d, m) { r <- tryCatch(suppressWarnings(rma(measure=m, ai=e1, n1i=n1, ci=e2, n2i=n2, data=d, method="REML", test="knha", control=ctl)), error=function(e) NULL)
    if (is.null(r)) return(list(err=TRUE)); list(b=as.numeric(r$beta), se=r$se, lb=r$ci.lb, ub=r$ci.ub, tau2=r$tau2, I2=r$I2, QE=r$QE, k=r$k) }
  out$rma_counts <- lapply(seq_along(bsets), function(i) c(list(id=i), setNames(lapply(c("OR","RR","RD"), function(m) fa(bsets[[i]], m)), c("OR","RR","RD"))))
  # rare-events GLMM (UM.FS) on subsets of the first set, each a fresh fit of the chosen rows
  out$glmm_umfs <- lapply(list(1:6, c(1,2,4,5,6), c(2,4,6), c(1,3,5,6)), function(ix) { r <- suppressWarnings(rma.glmm(measure="OR", ai=e1, n1i=n1, ci=e2, n2i=n2, data=d[ix,], model="UM.FS", control=list(optCtrl=list(reltol=1e-12)))); list(rows=arr(ix), b=as.numeric(r$beta), se=r$se, tau2=r$tau2, k=r$k) })
  # fragility: the tables the page reaches (last) and the step before (prev), each refitted as frag.ma does
  # (rma.uni, DL, z, drop00 = FALSE). The tables below were written out from shared/fragility.js on the sets above.
  ff <- function(a, n1, c, n2, m) { r <- tryCatch(suppressWarnings(rma(measure=m, ai=a, n1i=n1, ci=c, n2i=n2, method="DL", test="z", drop00=FALSE)), error=function(e) NULL); if (is.null(r)) list(err=TRUE) else list(b=as.numeric(r$beta), lb=r$ci.lb, ub=r$ci.ub, tau2=r$tau2) }
  fr <- list(
    list(id="b1", m="OR", n1=c(20,30,25,40,50,60), n2=c(20,30,25,40,50,60), e1=c(0,2,0,4,1,6), e2=c(3,5,0,9,0,12), l1=c(0,2,0,4,1,8), l2=c(3,4,0,9,0,12), p1=c(0,2,0,4,1,8), p2=c(3,5,0,9,0,12)),
    list(id="b1", m="RR", n1=c(20,30,25,40,50,60), n2=c(20,30,25,40,50,60), e1=c(0,2,0,4,1,6), e2=c(3,5,0,9,0,12), l1=c(0,2,0,4,1,8), l2=c(2,5,0,9,0,12), p1=c(0,2,0,4,1,8), p2=c(3,5,0,9,0,12)),
    list(id="b1", m="RD", n1=c(20,30,25,40,50,60), n2=c(20,30,25,40,50,60), e1=c(0,2,0,4,1,6), e2=c(3,5,0,9,0,12), l1=c(0,2,0,4,1,6), l2=c(3,5,1,9,1,12), p1=c(0,2,0,4,1,6), p2=c(3,5,1,9,0,12)),
    list(id="b2", m="OR", n1=c(15,22,30,41), n2=c(15,20,33,39), e1=c(0,0,3,5), e2=c(0,4,0,8), l1=c(0,0,0,4), l2=c(1,4,1,8), p1=c(0,0,0,4), p2=c(0,4,1,8)),
    list(id="b2", m="RR", n1=c(15,22,30,41), n2=c(15,20,33,39), e1=c(0,0,3,5), e2=c(0,4,0,8), l1=c(0,0,0,4), l2=c(1,4,0,9), p1=c(0,0,0,4), p2=c(0,4,0,9)),
    list(id="b2", m="RD", n1=c(15,22,30,41), n2=c(15,20,33,39), e1=c(0,0,3,5), e2=c(0,4,0,8), l1=c(0,0,3,5), l2=c(2,4,4,8), p1=c(0,0,3,5), p2=c(1,4,4,8)),
    list(id="b3", m="OR", n1=c(10,12,30), n2=c(10,14,30), e1=c(10,0,7), e2=c(9,2,3), l1=c(10,1,7), l2=c(9,0,2), p1=c(10,0,7), p2=c(9,0,2)),
    list(id="b3", m="RR", n1=c(10,12,30), n2=c(10,14,30), e1=c(10,0,7), e2=c(9,2,3), l1=c(10,0,7), l2=c(6,1,3), p1=c(10,0,7), p2=c(7,1,3)),
    list(id="b3", m="RD", n1=c(10,12,30), n2=c(10,14,30), e1=c(10,0,7), e2=c(9,2,3), l1=c(10,2,7), l2=c(8,2,2), p1=c(10,2,7), p2=c(9,2,2)),
    list(id="b4", m="OR", n1=c(26,28,35), n2=c(57,40,54), e1=c(1,3,0), e2=c(11,0,9), l1=c(1,1,0), l2=c(11,2,9), p1=c(1,1,0), p2=c(11,1,9)),
    list(id="b4", m="RR", n1=c(26,28,35), n2=c(57,40,54), e1=c(1,3,0), e2=c(11,0,9), l1=c(1,1,0), l2=c(11,2,9), p1=c(1,2,0), p2=c(11,2,9)),
    list(id="b4", m="RD", n1=c(26,28,35), n2=c(57,40,54), e1=c(1,3,0), e2=c(11,0,9), l1=c(1,3,0), l2=c(11,4,9), p1=c(1,3,0), p2=c(11,3,9)),
    list(id="b5", m="OR", n1=c(46,13,34,33,10), n2=c(50,33,52,44,43), e1=c(0,0,1,3,0), e2=c(4,1,3,5,6), l1=c(0,0,1,1,0), l2=c(5,1,3,5,6), p1=c(0,0,1,1,0), p2=c(4,1,3,5,6)),
    list(id="b5", m="RR", n1=c(46,13,34,33,10), n2=c(50,33,52,44,43), e1=c(0,0,1,3,0), e2=c(4,1,3,5,6), l1=c(0,0,1,1,0), l2=c(5,1,3,5,6), p1=c(0,0,1,1,0), p2=c(4,1,3,5,6)),
    list(id="b5", m="RD", n1=c(46,13,34,33,10), n2=c(50,33,52,44,43), e1=c(0,0,1,3,0), e2=c(4,1,3,5,6), l1=c(0,0,1,3,0), l2=c(5,1,3,5,6), p1=c(0,0,1,3,0), p2=c(4,1,3,5,6)),
    list(id="b6", m="OR", n1=c(8,37,48,18,20,42), n2=c(11,53,36,15,48,48), e1=c(0,1,0,0,0,1), e2=c(0,0,1,0,0,0), l1=c(2,1,0,1,1,1), l2=c(0,0,0,0,0,0), p1=c(1,1,0,1,1,1), p2=c(0,0,0,0,0,0)),
    list(id="b6", m="RR", n1=c(8,37,48,18,20,42), n2=c(11,53,36,15,48,48), e1=c(0,1,0,0,0,1), e2=c(0,0,1,0,0,0), l1=c(1,1,1,1,1,1), l2=c(0,0,0,0,0,0), p1=c(1,1,0,1,1,1), p2=c(0,0,0,0,0,0)),
    list(id="b6", m="RD", n1=c(8,37,48,18,20,42), n2=c(11,53,36,15,48,48), e1=c(0,1,0,0,0,1), e2=c(0,0,1,0,0,0), l1=c(1,1,2,0,1,2), l2=c(0,0,0,0,0,0), p1=c(0,1,2,0,1,2), p2=c(0,0,0,0,0,0)),
    list(id="b7", m="OR", n1=c(11,33,48,42,31,52), n2=c(24,31,60,53,52,50), e1=c(0,33,0,0,2,0), e2=c(4,31,2,2,2,5), l1=c(0,33,0,0,1,0), l2=c(5,31,2,2,2,5), p1=c(0,33,0,0,1,0), p2=c(4,31,2,2,2,5)),
    list(id="b7", m="RR", n1=c(11,33,48,42,31,52), n2=c(24,31,60,53,52,50), e1=c(0,33,0,0,2,0), e2=c(4,31,2,2,2,5), l1=c(0,29,0,0,1,0), l2=c(4,31,2,2,2,5), p1=c(0,30,0,0,1,0), p2=c(4,31,2,2,2,5)),
    list(id="b7", m="RD", n1=c(11,33,48,42,31,52), n2=c(24,31,60,53,52,50), e1=c(0,33,0,0,2,0), e2=c(4,31,2,2,2,5), l1=c(0,33,0,0,2,0), l2=c(4,31,2,2,3,5), p1=c(0,33,0,0,2,0), p2=c(4,31,2,2,2,5)),
    list(id="b8", m="OR", n1=c(50,55,21,27), n2=c(8,58,59,41), e1=c(5,9,0,4), e2=c(0,16,11,12), l1=c(5,9,0,4), l2=c(0,15,11,12), p1=c(5,9,0,4), p2=c(0,16,11,12)),
    list(id="b8", m="RR", n1=c(50,55,21,27), n2=c(8,58,59,41), e1=c(5,9,0,4), e2=c(0,16,11,12), l1=c(5,9,0,4), l2=c(0,15,11,12), p1=c(5,9,0,4), p2=c(0,16,11,12)),
    list(id="b8", m="RD", n1=c(50,55,21,27), n2=c(8,58,59,41), e1=c(5,9,0,4), e2=c(0,16,11,12), l1=c(6,9,0,4), l2=c(0,16,11,12), p1=c(5,9,0,4), p2=c(0,16,11,12)),
    list(id="b9", m="OR", n1=c(33,57,11,57,8), n2=c(43,35,36,31,33), e1=c(0,0,0,2,8), e2=c(4,2,1,2,2), l1=c(3,2,1,2,8), l2=c(2,0,1,0,2), p1=c(3,2,1,2,8), p2=c(3,0,1,0,2)),
    list(id="b9", m="RR", n1=c(33,57,11,57,8), n2=c(43,35,36,31,33), e1=c(0,0,0,2,8), e2=c(4,2,1,2,2), l1=c(0,2,2,2,8), l2=c(2,0,1,0,2), p1=c(0,2,2,2,8), p2=c(3,0,1,0,2)),
    list(id="b9", m="RD", n1=c(33,57,11,57,8), n2=c(43,35,36,31,33), e1=c(0,0,0,2,8), e2=c(4,2,1,2,2), l1=c(0,0,0,2,2), l2=c(4,2,1,3,2), p1=c(0,0,0,2,2), p2=c(4,2,1,2,2)),
    list(id="b10", m="OR", n1=c(49,35,36,56), n2=c(32,29,23,49), e1=c(1,0,1,3), e2=c(0,1,0,1), l1=c(2,2,2,4), l2=c(0,0,0,0), p1=c(2,2,2,4), p2=c(0,0,0,1)),
    list(id="b10", m="RR", n1=c(49,35,36,56), n2=c(32,29,23,49), e1=c(1,0,1,3), e2=c(0,1,0,1), l1=c(2,2,2,5), l2=c(0,0,0,1), p1=c(2,2,2,4), p2=c(0,0,0,1)),
    list(id="b10", m="RD", n1=c(49,35,36,56), n2=c(32,29,23,49), e1=c(1,0,1,3), e2=c(0,1,0,1), l1=c(3,1,1,3), l2=c(0,0,0,0), p1=c(2,1,1,3), p2=c(0,0,0,0)),
    list(id="b11", m="OR", n1=c(59,27,21,35,15,41), n2=c(50,32,17,11,58,12), e1=c(10,2,4,4,0,1), e2=c(10,7,4,2,13,3), l1=c(10,2,4,4,0,1), l2=c(9,7,4,2,13,3), p1=c(10,2,4,4,0,1), p2=c(10,7,4,2,13,3)),
    list(id="b11", m="RR", n1=c(59,27,21,35,15,41), n2=c(50,32,17,11,58,12), e1=c(10,2,4,4,0,1), e2=c(10,7,4,2,13,3), l1=c(10,2,4,4,0,1), l2=c(11,7,4,2,13,3), p1=c(10,2,4,4,0,1), p2=c(10,7,4,2,13,3)),
    list(id="b11", m="RD", n1=c(59,27,21,35,15,41), n2=c(50,32,17,11,58,12), e1=c(10,2,4,4,0,1), e2=c(10,7,4,2,13,3), l1=c(10,2,4,4,2,1), l2=c(10,7,4,1,13,3), p1=c(10,2,4,4,2,1), p2=c(10,7,4,2,13,3)),
    list(id="b12", m="OR", n1=c(23,27,45,53), n2=c(29,40,39,23), e1=c(0,1,0,0), e2=c(1,2,1,0), l1=c(0,0,0,0), l2=c(2,2,1,2), p1=c(0,0,0,0), p2=c(1,2,1,2)),
    list(id="b12", m="RR", n1=c(23,27,45,53), n2=c(29,40,39,23), e1=c(0,1,0,0), e2=c(1,2,1,0), l1=c(0,0,0,0), l2=c(2,2,1,2), p1=c(0,0,0,0), p2=c(1,2,1,2)),
    list(id="b12", m="RD", n1=c(23,27,45,53), n2=c(29,40,39,23), e1=c(0,1,0,0), e2=c(1,2,1,0), l1=c(0,0,0,0), l2=c(2,2,2,1), p1=c(0,0,0,0), p2=c(1,2,2,1)),
    list(id="b13", m="OR", n1=c(23,14,13,24), n2=c(16,16,23,58), e1=c(0,0,1,4), e2=c(2,2,1,5), l1=c(0,0,0,0), l2=c(3,2,1,5), p1=c(0,0,0,0), p2=c(2,2,1,5)),
    list(id="b13", m="RR", n1=c(23,14,13,24), n2=c(16,16,23,58), e1=c(0,0,1,4), e2=c(2,2,1,5), l1=c(0,0,0,0), l2=c(3,2,1,5), p1=c(0,0,0,0), p2=c(2,2,1,5)),
    list(id="b13", m="RD", n1=c(23,14,13,24), n2=c(16,16,23,58), e1=c(0,0,1,4), e2=c(2,2,1,5), l1=c(0,0,0,1), l2=c(2,2,2,5), p1=c(0,0,0,1), p2=c(2,2,1,5)),
    list(id="b14", m="OR", n1=c(29,49,26,39), n2=c(39,37,53,29), e1=c(3,5,0,3), e2=c(4,4,3,1), l1=c(8,5,0,3), l2=c(3,1,3,1), p1=c(8,5,0,3), p2=c(4,1,3,1)),
    list(id="b14", m="RR", n1=c(29,49,26,39), n2=c(39,37,53,29), e1=c(3,5,0,3), e2=c(4,4,3,1), l1=c(9,5,0,3), l2=c(3,2,3,1), p1=c(9,5,0,3), p2=c(4,2,3,1)),
    list(id="b14", m="RD", n1=c(29,49,26,39), n2=c(39,37,53,29), e1=c(3,5,0,3), e2=c(4,4,3,1), l1=c(0,5,0,3), l2=c(4,4,4,3), p1=c(0,5,0,3), p2=c(4,4,3,3)),
    list(id="x1", m="OR", n1=c(40,50,45,30), n2=c(40,50,45,30), e1=c(1,2,1,0), e2=c(9,11,8,6), l1=c(1,10,1,0), l2=c(9,10,8,6), p1=c(1,10,1,0), p2=c(9,11,8,6)),
    list(id="x1", m="RR", n1=c(40,50,45,30), n2=c(40,50,45,30), e1=c(1,2,1,0), e2=c(9,11,8,6), l1=c(1,10,1,0), l2=c(9,11,8,6), p1=c(1,9,1,0), p2=c(9,11,8,6)),
    list(id="x1", m="RD", n1=c(40,50,45,30), n2=c(40,50,45,30), e1=c(1,2,1,0), e2=c(9,11,8,6), l1=c(1,2,1,0), l2=c(9,11,0,6), p1=c(1,2,1,0), p2=c(9,11,1,6)),
    list(id="x2", m="OR", n1=c(60,70,80), n2=c(60,70,80), e1=c(0,0,1), e2=c(7,9,10), l1=c(0,0,5), l2=c(7,9,9), p1=c(0,0,5), p2=c(7,9,10)),
    list(id="x2", m="RR", n1=c(60,70,80), n2=c(60,70,80), e1=c(0,0,1), e2=c(7,9,10), l1=c(0,0,5), l2=c(7,9,9), p1=c(0,0,5), p2=c(7,9,10)),
    list(id="x2", m="RD", n1=c(60,70,80), n2=c(60,70,80), e1=c(0,0,1), e2=c(7,9,10), l1=c(4,5,5), l2=c(6,9,10), p1=c(4,5,5), p2=c(7,9,10)),
    list(id="x3", m="OR", n1=c(30,25,40), n2=c(30,25,40), e1=c(12,9,14), e2=c(1,0,2), l1=c(12,9,14), l2=c(1,0,10), p1=c(12,9,14), p2=c(1,0,9)),
    list(id="x3", m="RR", n1=c(30,25,40), n2=c(30,25,40), e1=c(12,9,14), e2=c(1,0,2), l1=c(12,9,14), l2=c(1,0,9), p1=c(12,9,14), p2=c(1,0,8)),
    list(id="x3", m="RD", n1=c(30,25,40), n2=c(30,25,40), e1=c(12,9,14), e2=c(1,0,2), l1=c(12,1,14), l2=c(3,1,3), p1=c(12,1,14), p2=c(3,0,3)))
  out$fragility <- lapply(fr, function(x) list(id=x$id, measure=x$m, n1=arr(x$n1), n2=arr(x$n2), e1=arr(x$e1), e2=arr(x$e2), last=list(e1=arr(x$l1), e2=arr(x$l2)), prev=list(e1=arr(x$p1), e2=arr(x$p2)),
    R=list(orig=ff(x$e1,x$n1,x$e2,x$n2,x$m), last=ff(x$l1,x$n1,x$l2,x$n2,x$m), prev=ff(x$p1,x$n1,x$p2,x$n2,x$m))))
  writeLines(jn(out), file.path(outdir, "meta-bench-A-binary-misc.json"))
}
cat("done", part, split, "\n")
