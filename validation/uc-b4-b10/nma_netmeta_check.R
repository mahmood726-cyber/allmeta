# B4 text claims on the smoking-cessation network, re-run in R (netmeta) and compared with the values the page
# displayed (taken from the B4 draft, to the digits shown there).
suppressMessages(library(netmeta))
cat(R.version.string, "| netmeta", as.character(packageVersion("netmeta")), "| meta", as.character(packageVersion("meta")), "\n")
d <- read.table("smoking_cnma.txt", sep="|", header=TRUE, strip.white=TRUE, stringsAsFactors=FALSE)
nm <- netmeta(d$TE, d$seTE, d$treat1, d$treat2, d$study, common=FALSE, random=TRUE, method.tau="DL",
              reference.group="A", small.values="undesirable", sm="OR")
chk <- NULL
add <- function(q, page, r, dig) chk <<- rbind(chk, data.frame(quantity=q, page=page, R=round(r,dig), R_full=r, ok=isTRUE(all.equal(page, round(r,dig), tolerance=0))))
add("tau2", 0.5989, nm$tau2, 4); add("I2 %", 88.6, 100*nm$I2, 1)
add("Q total", 202.62, nm$Q, 2); add("df", 23, nm$df.Q, 0)
dq <- decomp.design(nm)$Q.decomp
print(dq)
# effects vs A, exponentiated
ci <- function(t) exp(c(nm$TE.random[t,"A"], nm$lower.random[t,"A"], nm$upper.random[t,"A"]))
pi_ <- function(t) exp(c(nm$lower.predict[t,"A"], nm$upper.predict[t,"A"]))
for (t in c("B","C","D")) {
  e <- ci(t); pp <- pi_(t)
  pg <- list(B=c(1.52,0.74,3.12,0.26,8.93,0.2582), C=c(2.08,1.36,3.20,0.39,10.99,0.0008), D=c(2.47,1.10,5.52,0.40,15.11,0.0284))[[t]]
  add(paste("OR",t,"vs A"), pg[1], e[1], 2); add(paste("OR",t,"lower"), pg[2], e[2], 2); add(paste("OR",t,"upper"), pg[3], e[3], 2)
  add(paste("PI",t,"lower"), pg[4], pp[1], 2); add(paste("PI",t,"upper"), pg[5], pp[2], 2)
  add(paste("p",t), pg[6], nm$pval.random[t,"A"], 4)
}
ps <- netrank(nm, small.values="undesirable")$ranking.random
for (t in c("D","C","B","A")) add(paste("P-score",t,"%"), c(D=83.8,C=71.0,B=40.4,A=4.8)[[t]], 100*ps[[t]], 1)
print(chk[,c("quantity","page","R","R_full","ok")], digits=10, row.names=FALSE)
cat(sprintf("AGREE at displayed digits %d/%d\n", sum(chk$ok), nrow(chk)))
# design-by-treatment test and node-splitting (B4 node-splitting paragraph)
nmFE <- netmeta(d$TE, d$seTE, d$treat1, d$treat2, d$study, common=TRUE, random=FALSE, sm="OR", reference.group="A")
dFE <- decomp.design(nmFE)
cat("\nFE design-by-treatment (Q.decomp):\n"); print(dFE$Q.decomp)
dRE <- decomp.design(nm, tau.preset = nm$tau, warn = FALSE)
cat("RE (DL), tau preset to the DL tau (what the page's global test uses): Q.inc.random.preset\n"); print(dRE$Q.inc.random.preset)
cat("RE (DL), netmeta default decomp.design (tau re-estimated within the full model, NOT what the page shows): ")
print(decomp.design(nm, warn=FALSE)$Q.inc.random)
cat("page claims: FE Q 15.22 df 7 p 0.033 ; RE-DL Q 4.91 df 7 p 0.671\n")
sFE <- netsplit(nmFE); sRE <- netsplit(nm)
print(data.frame(comparison=sFE$comparison, p_FE=round(sFE$compare.common$p,3), p_RE_DL=round(sRE$compare.random$p,3)))
cat("page order (A vs C, A vs D, C vs D, B vs C, B vs D, A vs B): FE 0.242 0.503 0.344 0.058 0.800 0.332 ; RE-DL 0.891 0.989 0.276 0.434 0.754 0.772\n")
