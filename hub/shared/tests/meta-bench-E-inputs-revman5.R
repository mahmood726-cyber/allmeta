# Reference for meta-bench-E-inputs-revman5.spec.mjs: what meta::read.rm5 (meta 8.3-0) reads from the fixture.
# Run in webR (meta 8.3-0, R 4.5.1); the line starting JSON is the fixture meta-bench-E-inputs-revman5.json.
library(meta)
x <- as.data.frame(read.rm5(file.path(Sys.getenv("ALM_FIXTURES", "hub/shared/tests/fixtures"), "meta-bench-E-inputs-revman5.rm5")))
q <- function(v) ifelse(is.na(v), "null", ifelse(suppressWarnings(!is.na(as.numeric(v))), v, paste0('"', v, '"')))
cols <- c("comp.no","outcome.no","type","studlab","year","event.e","n.e","event.c","n.c","mean.e","sd.e","mean.c","sd.c","complab","outclab","label.e","label.c","sm")
rows <- apply(x[, cols], 1, function(r) paste0("{", paste0('"', cols, '":', q(trimws(as.character(r))), collapse = ","), "}"))
cat("JSON", paste0('{"meta":"', packageVersion("meta"), '","rows":[', paste(rows, collapse = ","), "]}"), "\n")
