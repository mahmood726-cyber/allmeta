// node gen.cjs <dataset> > file.R : netimpact vs Lplus oracle on a corpus network (contrasts as netmeta input)
const c=require('/home/user/wt/poth/nma/validate/corpus/reference.json');const id=process.argv[2];
const d=c.datasets.find(x=>x.dataset===id);const col=(k)=>'c('+d.contrasts.map(x=>typeof x[k]==='number'?x[k].toPrecision(17):JSON.stringify(x[k])).join(',')+')';
console.log(`suppressMessages(library(netmeta))
p <- data.frame(studlab=${col('studlab')}, treat1=${col('treat1')}, treat2=${col('treat2')}, TE=${col('TE')}, seTE=${col('seTE')}, stringsAsFactors=FALSE)
net <- netmeta(p$TE, p$seTE, p$treat1, p$treat2, p$studlab, sm="${d.sm||'MD'}")
cat(sprintf("NET k=%d n=%d seratio=%.4f\\n", net$k, net$n, min(p$seTE)/max(p$seTE)))
t0 <- Sys.time(); ni <- tryCatch(suppressWarnings(netimpact(net)), error=function(e) { cat("NETIMPACT_ERROR", conditionMessage(e), "\\n"); NULL }); if (!is.null(ni)) cat(sprintf("NETIMPACT_SECONDS %.1f\\n", as.numeric(Sys.time()-t0, units="secs")))
if (!is.null(ni)) {
seL <- function(L) { n <- nrow(L); R <- matrix(0, n, n); for (i in 1:n) for (j in 1:n) R[i, j] <- L[i, i] + L[j, j] - 2 * L[i, j]; R[R < 0] <- 0; netmeta:::lowertri(sqrt(R)) }
for (m in c("common","random")) {
  ex <- t(sapply(net$studies, function(s) { x <- 1 - (seL(net[[paste0("Lplus.matrix.", m)]]) / seL(ni$nets[[s]][[paste0("Lplus.matrix.", m)]]))^2; x[abs(x) < .Machine$double.eps^0.5] <- 0; x }))
  got <- ni[[paste0("impact.", m)]]; dif <- abs(got - ex); 
  cat(sprintf("RESULT %s %s values=%d wrong1e-6=%d maxdiff=%.4g\\n", "${id}", m, length(dif), sum(dif > 1e-6), max(dif)))
}
}`);
