# Optional comparator, requires an existing smaa installation. No installation or network.
if (!requireNamespace("smaa", quietly=TRUE)) stop("BLOCKED: smaa is not installed; no comparative advantage verdict")
cat("smaa version:", as.character(packageVersion("smaa")), "\n")
values <- matrix(c(0, 1, NA, 1), nrow=2, byrow=TRUE,
                 dimnames=list(c("source row 3: Lost", "source row 4: Other"), c("A","B")))
print(tryCatch(smaa::smaa.ra(smaa::smaa.ranks(values)), error=function(e) conditionMessage(e)))
