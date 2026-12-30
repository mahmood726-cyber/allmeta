# Runs PRISMA2020 1.1.5 PRISMA_data() + PRISMA_flowdiagram() with DiagrammeR::grViz replaced by a stub that
# returns the Graphviz source, so the box texts can be compared with the Ahmadmeta prisma-flow page.
.libPaths(c("/host/rlib", .libPaths()))
suppressMessages({library(dplyr); library(stringr); library(scales)})
DiagrammeR <- list(grViz=function(x, ...) x); grViz_stub <- DiagrammeR$grViz
src <- "/host/cran/prisma2020/R"
for (f in c("PRISMA_default_or_csv.R","PRISMA_get.R","PRISMA_add_hyperlink.R","PRISMA_calc_filetype.R","PRISMA_format.R","PRISMA_data.R","PRISMA_flowdiagram.R")) eval(parse(text=gsub("DiagrammeR::grViz","grViz_stub",readLines(file.path(src,f)))), envir=globalenv())
PRISMA_insert_js_ <- function(plot, ...) plot  # side-box JS only moves labels in the browser
d <- read.csv("/host/cran/prisma2020/inst/extdata/PRISMA.csv", stringsAsFactors=FALSE)
set <- function(k, v) d$n[d$data %in% k] <<- v
set("database_results","2019"); set("duplicates","17"); set("records_screened","2002"); set("records_excluded","1619")
set("dbr_sought_reports","383"); set("dbr_notretrieved_reports","0"); set("dbr_assessed","383")
set("dbr_excluded","Not eligible, 283"); set("new_studies","100"); set("new_reports","100")
set("total_studies","100"); set("total_reports","100")
set("database_specific_results","Included records, 2019")
dat <- PRISMA_data(d)
g <- tryCatch(PRISMA_flowdiagram(dat, interactive=FALSE, previous=FALSE, other=FALSE, detail_databases=FALSE, detail_registers=FALSE, side_boxes=TRUE), error=function(e) paste("ERROR", conditionMessage(e)))
cat(as.character(g), sep="\n")
