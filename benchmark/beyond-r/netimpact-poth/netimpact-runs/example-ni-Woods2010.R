suppressMessages(library(netmeta))
p <- data.frame(studlab=c("Boyd 1997","Calverly 2003","Calverly 2003","Calverly 2003","Calverly 2003","Calverly 2003","Calverly 2003","Celli 2003"), treat1=c("Salmeterol","Fluticasone","Fluticasone","Fluticasone","Salmeterol","Salmeterol","SFC","Salmeterol"), treat2=c("Placebo","Placebo","Salmeterol","SFC","Placebo","SFC","Placebo","Placebo"), TE=c(-0.0088106296821549197,-0.60382188043991847,0.28497571085403794,0.65457490577370570,-0.88879759129395630,0.36959919491966770,-1.2583967862136241,-1.4175182015714234), seTE=c(1.4173252074500555,0.63117723684945071,0.76729789725784270,0.86920175532884625,0.69406437889277195,0.91588883015224576,0.80528938300355724,1.2270043445512313), stringsAsFactors=FALSE)
net <- netmeta(p$TE, p$seTE, p$treat1, p$treat2, p$studlab, sm="OR")
cat(sprintf("NET k=%d n=%d seratio=%.4f\n", net$k, net$n, min(p$seTE)/max(p$seTE)))
t0 <- Sys.time(); ni <- suppressWarnings(netimpact(net)); cat(sprintf("NETIMPACT_SECONDS %.1f\n", as.numeric(Sys.time()-t0, units="secs")))
seL <- function(L) { n <- nrow(L); R <- matrix(0, n, n); for (i in 1:n) for (j in 1:n) R[i, j] <- L[i, i] + L[j, j] - 2 * L[i, j]; R[R < 0] <- 0; netmeta:::lowertri(sqrt(R)) }
for (m in c("common","random")) {
  ex <- t(sapply(net$studies, function(s) { x <- 1 - (seL(net[[paste0("Lplus.matrix.", m)]]) / seL(ni$nets[[s]][[paste0("Lplus.matrix.", m)]]))^2; x[abs(x) < .Machine$double.eps^0.5] <- 0; x }))
  got <- ni[[paste0("impact.", m)]]; dif <- abs(got - ex); 
  cat(sprintf("RESULT %s %s values=%d wrong1e-6=%d maxdiff=%.4g\n", "Woods2010", m, length(dif), sum(dif > 1e-6), max(dif)))
}
