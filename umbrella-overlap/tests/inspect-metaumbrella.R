cat("metaumbrella available:", requireNamespace("metaumbrella",quietly=TRUE), "\n")
if (requireNamespace("metaumbrella",quietly=TRUE)) {
 cat("Version:",as.character(packageVersion("metaumbrella")),"\n")
 print(getNamespaceExports("metaumbrella"))
 for (n in getNamespaceExports("metaumbrella")) if(grepl("overlap|cca",n,ignore.case=TRUE)) {cat(n,"\n"); print(get(n,asNamespace("metaumbrella")))}
}
