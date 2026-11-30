stopifnot(as.character(packageVersion("EValue")) == "4.1.4")
library(EValue)
cat("EValue", as.character(packageVersion("EValue")), "\n")
for (name in c("evalues.RR", "evalues.OR", "evalues.HR", "twoXtwoRR", "svalues.RR", "svalues.OR", "svalues.HR")) {
  cat(name, "\n"); print(args(get(name)))
}
for (topic in c("selection_evalue", "twoXtwoRR")) {
  cat(tools::Rd2txt(utils:::.getHelpFile(help(topic, package="EValue"))))
}
