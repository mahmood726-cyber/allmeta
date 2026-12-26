# Compares RTSA 0.2.2 with the TSA page when the page is FED RTSA's definitions (see tsa_rtsa_page_run.py).
suppressPackageStartupMessages({library(gsDesign);library(jsonlite)})
cat(R.version.string,"| gsDesign",as.character(packageVersion("gsDesign")),"\n")
args <- commandArgs(FALSE); f <- sub("--file=","",args[grep("--file=",args)]); dir <- if(length(f)) dirname(f) else "."
R <- fromJSON(file.path(dir,"rtsa_reference.json"),simplifyVector=TRUE); P <- fromJSON(file.path(dir,"tsa_rtsa_page_output.json"),simplifyVector=FALSE)
ub <- R$upper; idx <- which(!is.na(ub))
cat("\n== RTSA's own bounds (looks where RTSA places a boundary; 20 = no effective boundary) vs the page under each definition ==\n")
tab <- data.frame(look=idx, t_RTSA=round(R$timing[idx],6), RTSA=ub[idx])
sc <- P$scenarios
for (k in c("3_rtsa_fractions_bounded_looks__total_spending","4_rtsa_fractions_bounded_looks__per_side_spending")) tab[[substr(k,1,1)]] <- unlist(sc[[k]]$ob)
k5 <- unlist(sc[["5_rtsa_fractions_all15_looks__per_side_spending"]]$ob); tab[["5"]] <- k5[idx]
print(format(tab,digits=7),row.names=FALSE)
cat("columns: 3 = RTSA fractions + total-two-sided spending (page default convention); 4 = RTSA fractions + per-side spending at RTSA's bounded looks only; 5 = same with all 15 RTSA timings as looks\n")
w <- idx[ub[idx]<19]
for (k in c("3","4","5")) { v <- tab[[k]][match(w,idx)]; cat(sprintf("scenario %s: max |page - RTSA| over the %d looks with a real boundary = %.2e (last interim look %.6f vs %.6f, final look %.6f vs %.6f)\n",k,length(w),max(abs(v-ub[w])),v[length(v)-1],ub[w][length(w)-1],v[length(v)],ub[w][length(w)])) }
cat("\n== The two definitional switches, 2 x 2 at the last interim look (14 trials) ==\n")
l14 <- function(k) { o <- unlist(sc[[k]]$ob); o[length(o)] }
cat(sprintf("information fraction (page: sum of inverse variances / RIS = %.4f ; RTSA: patients / adjusted RIS = %.4f)\n",tail(unlist(P$page_fractions),1),R$timing[14]))
cat(sprintf("  page fractions, total-two-sided spending   : %.6f   <- the page as shipped\n",l14("1_page_default__page_fractions__total_spending")))
cat(sprintf("  page fractions, per-side spending          : %.6f\n",l14("2_page_fractions__per_side_spending")))
cat(sprintf("  RTSA fractions, total-two-sided spending   : %.6f\n",tail(unlist(sc[["3_rtsa_fractions_bounded_looks__total_spending"]]$ob),2)[1]))
cat(sprintf("  RTSA fractions, per-side spending          : %.6f   <- RTSA reports %.6f\n",tail(unlist(sc[["4_rtsa_fractions_bounded_looks__per_side_spending"]]$ob),2)[1],ub[14]))
cat("\n== Information fraction rebuilt from the data (cumulative patients / RTSA's adjusted required patients) ==\n")
pf <- unlist(P$fractions_from_patients); cat("max |cumN/HARIS - RTSA timing| over the 14 looks:",sprintf("%.2e",max(abs(pf-R$timing[1:14]))),"\n")
cat("cumN/HARIS(look 14) =",sprintf("%.6f",pf[14]),"RTSA",sprintf("%.6f",R$timing[14]),"\n")
cat("\n== Which boundary satisfies the spending function? exact crossing probabilities (gsProbability, theta = 0) of the bounds actually used ==\n")
chk <- function(label, t, b) { # symmetric two-sided bounds b; per-side spending target = sfLDOF(alpha/2) (RTSA) ; total target = sfLDOF(alpha)/2 (page default)
  g <- gsProbability(k=length(t), theta=0, n.I=t, a=-b, b=b); cum <- cumsum(g$upper$prob[,1])
  per <- sfLDOF(0.025,t,1)$spend; tot <- sfLDOF(0.05,t,1)$spend/2
  cat(sprintf("  %-46s final cum one-side crossing %.9f | per-side target %.9f (diff %.1e) | total-two-sided target %.9f\n",label,cum[length(cum)],per[length(per)],cum[length(cum)]-per[length(per)],tot[length(tot)])) }
chk2 <- function(label, t, b) { g <- gsProbability(k=length(t), theta=0, n.I=t, a=-b, b=b); cum <- cumsum(g$upper$prob[,1]); tg <- sfLDOF(0.025,t,1)$spend
  cat(sprintf("  per-look check %-40s max |cum crossing - per-side spend| = %.2e (abs probability); at the looks with a real boundary: %s\n",label,max(abs(cum-tg)),paste(sprintf("%.2e",(cum-tg)[b<19]),collapse=" "))) }
t4 <- unlist(sc[["4_rtsa_fractions_bounded_looks__per_side_spending"]]$t); chk("page, per-side, RTSA looks",t4,unlist(sc[["4_rtsa_fractions_bounded_looks__per_side_spending"]]$ob))
bb <- ub[idx]; chk("RTSA's reported bounds, same looks",R$timing[idx],bb)
chk2("page, per-side, RTSA looks",t4,unlist(sc[["4_rtsa_fractions_bounded_looks__per_side_spending"]]$ob)); chk2("RTSA reported bounds",R$timing[idx],bb)
t3 <- unlist(sc[["3_rtsa_fractions_bounded_looks__total_spending"]]$t); chk("page, total-two-sided, RTSA looks",t3,unlist(sc[["3_rtsa_fractions_bounded_looks__total_spending"]]$ob))
cat("\n== Inference at the last look: z, pooled effect and TSA-adjusted CI ==\n")
fin <- P$final_cum; se <- abs(fin$cumMu/fin$z)
bnd <- c(page_total_fractions_own=P$scenarios[["1_page_default__page_fractions__total_spending"]]$ob[[14]], RTSA_bound=ub[14])
cat(sprintf("page cumulative z %.6f (RTSA z_random %.6f) ; pooled OR %.6f (RTSA %.6f) ; se(log OR) %.6f\n",fin$z,R$z_random[14],exp(fin$cumMu),R$or_random_final,se))
for (n in names(bnd)) cat(sprintf("  CI = exp(mu +/- boundary*se) with %-26s boundary %.6f -> OR %.6f to %.6f\n",n,bnd[n],exp(fin$cumMu-bnd[n]*se),exp(fin$cumMu+bnd[n]*se)))
cat(sprintf("RTSA TSA-adjusted CI %.6f to %.6f\n",R$adj_ci_random[1],R$adj_ci_random[2]))
cat(sprintf("max |page formula with RTSA bound - RTSA CI| = %.2e\n",max(abs(c(exp(fin$cumMu-ub[14]*se),exp(fin$cumMu+ub[14]*se))-R$adj_ci_random))))
