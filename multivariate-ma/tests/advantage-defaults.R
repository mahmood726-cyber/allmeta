# Synthetic software fixture: default fit objects versus the page's raw-input audit export.
# No numerical agreement or clinical claim is made.
options(warn=1)
cat(R.version.string, '\n')
for (p in c('mvmeta','mixmeta','metafor')) {
  stopifnot(requireNamespace(p, quietly=TRUE))
  cat(p, as.character(packageVersion(p)), '\n')
}
y <- cbind(c(1,2,NA,1.5,2.3), c(3,4,NA,3.6,4.1))
rownames(y) <- c('A','B','Missing','C','D')
S <- matrix(rep(c(2,0,4),each=5),nrow=5)
mods <- list(
  mvmeta=mvmeta::mvmeta(y ~ 1, S=S),
  mixmeta=mixmeta::mixmeta(y ~ 1, S=S),
  rma.mv=metafor::rma.mv(as.vector(t(y)), V=diag(rep(c(2,4),5)), mods=~factor(rep(1:2,5))-1)
)
for (name in names(mods)) {
  m <- mods[[name]]
  cat('\nDEFAULT OBJECT:',name,'\n')
  cat('fields:', paste(names(m),collapse=', '),'\n')
  cat('na.action:\n'); print(m$na.action)
  stopifnot(!('rawInput' %in% names(m)), !('omissionReasons' %in% names(m)))
  cat('No rawInput or per-CSV-row omissionReasons ledger in this default object.\n')
}
