pk <- c("rpact","gsDesign","gsDesign2","ldbounds","RTSA","TrialSize","pwr","powerSurvEpi","simtrial","mvtnorm","jsonlite","Rcpp")
ip <- installed.packages()
for (p in pk) cat(sprintf("%-14s %s\n", p, if (p %in% rownames(ip)) paste(ip[p,"Version"], "built", ip[p,"Built"]) else "NOT INSTALLED"))
cat(R.version.string, "\n"); cat("cores:", parallel::detectCores(), "\n"); print(.libPaths())
