# B10 second paper: Senn2013 network (28 contrast rows, each its own two-arm study), R 4.6.0 + netmeta/metafor.
# Compared (a) with the values the pages displayed (from the B10 draft, to displayed digits) and (b) with the stored
# reference (hub/shared/tests/unit/real-networks-r-validation.json, R 4.5.1 / netmeta 3.4-0) to 1e-9.
suppressMessages({library(netmeta); library(metafor); library(jsonlite)})
cat(R.version.string, "| netmeta", as.character(packageVersion("netmeta")), "| metafor", as.character(packageVersion("metafor")), "\n")
d <- read.csv("senn28.csv", header=FALSE, strip.white=TRUE, col.names=c("t1","t2","TE","se"))
lab <- paste0("s", seq_len(nrow(d)))
nm <- netmeta(TE=d$TE, seTE=d$se, treat1=d$t1, treat2=d$t2, studlab=lab, common=TRUE, random=TRUE,
              method.tau="DL", reference.group="plac", small.values="desirable", sm="MD")
st <- fromJSON("../../hub/shared/tests/unit/real-networks-r-validation.json", simplifyVector=FALSE)$sections
S <- Filter(function(x) x$id=="Senn2013", st$nma)[[1]]
res <- NULL
add <- function(q, page, r, dig, stored=NA) res <<- rbind(res, data.frame(quantity=q, page=page, R=r, ok_page=isTRUE(abs(page-round(r,dig))<1e-12), stored=stored, diff_stored=abs(r-stored)))
# --- global inconsistency page
dd <- decomp.design(nm)$Q.decomp
add("Q total", 97.09, nm$Q, 2, S$decomp$Q_total); add("df total", 19, nm$df.Q, 0, S$decomp$df_total)
add("tau2", 0.1063, nm$tau2, 4, S$tau2); add("I2 %", 80.4, 100*nm$I2, 1, 100*S$I2)
print(dd)
Qw <- dd["Within designs","Q"]; Qb <- dd["Between designs","Q"]; pb <- dd["Between designs","pval"]
add("Q within designs", 74.64, Qw, 2, S$decomp$Q_within); add("Q between (dQ)", 22.45, Qb, 2, S$decomp$Q_between)
add("p between", 0.001, pb, 3, S$decomp$p_between)
# --- ranking page (reference plac; P-scores, lower better => small.values="desirable")
ps <- netrank(nm, small.values="desirable", random=TRUE)$ranking.random
sidx <- match(names(ps), unlist(S$trts))
pgp <- c(rosi=89.5, metf=78.5, piog=77.5, migl=61.1, acar=52.9, benf=43.3, vild=42.0, sita=32.9, sulf=21.1, plac=1.3)
for (t in names(pgp)) add(paste("P-score/SUCRA", t, "%"), pgp[[t]], 100*ps[[t]], 1, 100*unlist(S$pscore_small)[match(t, unlist(S$trts))])
pe <- list(acar=c(-0.859,0.229,-1.307,-0.411), metf=c(-1.130,0.150,-1.424,-0.836), piog=c(-1.130,0.217,-1.556,-0.705),
           rosi=c(-1.235,0.126,-1.482,-0.987), sulf=c(-0.424,0.237,-0.887,0.040), sita=c(-0.570,0.351,-1.257,0.117))
for (t in names(pe)) { v <- pe[[t]]
  add(paste("effect",t,"vs plac"), v[1], nm$TE.random[t,"plac"], 3); add(paste("SE",t), v[2], nm$seTE.random[t,"plac"], 3)
  add(paste("CI lo",t), v[3], nm$lower.random[t,"plac"], 3); add(paste("CI hi",t), v[4], nm$upper.random[t,"plac"], 3) }
# --- Bucher page: metf vs rosi through plac, 12 three-treatment rows, FE per link
dd3 <- d[d$t1 %in% c("metf","rosi","plac") & d$t2 %in% c("metf","rosi","plac"), ]
link <- function(T) { s <- (dd3$t1==T & dd3$t2=="plac") | (dd3$t1=="plac" & dd3$t2==T)
  y <- ifelse(dd3$t1[s]==T, dd3$TE[s], -dd3$TE[s]); f <- rma(y, sei=dd3$se[s], method="FE"); c(mu=c(f$beta), se=f$se, n=sum(s)) }
ac <- link("metf"); bc <- link("rosi")
ind <- ac[["mu"]]-bc[["mu"]]; se <- sqrt(ac[["se"]]^2+bc[["se"]]^2); p <- 2*pnorm(-abs(ind/se))
B <- Filter(function(x) x$id=="Senn2013_metf_rosi_plac", st$bucher)[[1]]
cat("bucher stored keys:", paste(names(B), collapse=","), "\n")
add("Bucher metf vs rosi indirect", -0.004, ind, 3, B$mu)
add("Bucher SE", 0.094, se, 3, B$se_ind); add("Bucher CI lo", -0.188, ind-qnorm(.975)*se, 3); add("Bucher CI hi", 0.180, ind+qnorm(.975)*se, 3)
add("Bucher p", 0.966, p, 3, B$p)
add("metf-plac link n", 4, ac[["n"]], 0); add("rosi-plac link n", 6, bc[["n"]], 0)
res$stored <- as.numeric(res$stored)
print(res, digits=10, row.names=FALSE)
cat(sprintf("page values agree at displayed digits: %d/%d ; max |R - stored| (where stored exists): %.3g\n", sum(res$ok_page), nrow(res), max(res$diff_stored, na.rm=TRUE)))
