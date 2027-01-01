suppressPackageStartupMessages({library(RoBMA)})
cat("RoBMA", as.character(packageVersion("RoBMA")), "BayesTools", as.character(packageVersion("BayesTools")),
    "bridgesampling", as.character(packageVersion("bridgesampling")), "\n")
print(args(RoBMA::RoBMA))
ex <- getNamespaceExports("RoBMA"); print(sort(ex))
print(grep("marg|bridge|logml|ml", c(ls(asNamespace("RoBMA")), getNamespaceExports("BayesTools")), value = TRUE, ignore.case = TRUE))
