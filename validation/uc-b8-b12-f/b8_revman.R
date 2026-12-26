# B8 step 5: revman-importer counts vs an independent R parse (xml2) of tests/fixtures/revman/tiny.rm5 (independent R implementation, not a RevMan package).
# Page rows: as recorded in the use case from the page run (preview + push), not re-driven here.
suppressMessages(library(xml2)); cat("R", as.character(getRversion()), "| xml2", as.character(packageVersion("xml2")), "\n")
x <- read_xml("../../tests/fixtures/revman/tiny.rm5")
rows <- list()
for (cmp in xml_find_all(x, "//COMPARISON")) for (o in xml_children(cmp)) {
  nm <- xml_name(o); if (!nm %in% c("DICH_OUTCOME","CONTINUOUS_OUTCOME")) next
  for (d in xml_find_all(o, ".//DICH_DATA|.//CONTINUOUS_DATA")) { a <- as.list(xml_attrs(d)); g <- function(k) if (is.null(a[[k]])) NA_character_ else a[[k]]
    rows[[length(rows)+1]] <- data.frame(comparison=xml_attr(cmp,"NAME"), outcome=xml_attr(o,"NAME"), type=nm, study=a$STUDY_ID,
      e1=g("EVENTS_1"), n1=g("TOTAL_1"), e2=g("EVENTS_2"), n2=g("TOTAL_2"), m1=g("MEAN_1"), sd1=g("SD_1"), cn1=g("N_1"), m2=g("MEAN_2"), sd2=g("SD_2"), cn2=g("N_2"), stringsAsFactors=FALSE) } }
R <- do.call(rbind, rows); print(R[, c("comparison","outcome","study","e1","n1","e2","n2","m1","sd1","cn1","m2","sd2","cn2")], row.names=FALSE)
cat("\nrows in file: comparison 1 =", sum(R$comparison=="SK vs tPA"), "(page preview: 5), comparison 2 =", sum(R$comparison=="TNK vs tPA"), "(page: 1); total 6 (page status: 'Parsed: 2 comparisons, 6 study rows')\n")
bin <- R[R$type=="DICH_OUTCOME" & R$comparison=="SK vs tPA", ]
pg <- data.frame(study=c("GUSTO-1","GISSI-2","ISIS-3"), e1=c(1135,887,1455), n1=c(13780,10372,13773), e2=c(1021,862,1418), n2=c(13746,10396,13746))
ok <- all(as.numeric(bin$e1)==pg$e1) && all(as.numeric(bin$n1)==pg$n1) && all(as.numeric(bin$e2)==pg$e2) && all(as.numeric(bin$n2)==pg$n2)
cat("binary rows of comparison 1 pushed by the page (3 studies, events/totals) equal the file's:", ok, "\n")
cat("rows NOT pushed (first outcome only): ", paste(R$study[R$type=="CONTINUOUS_OUTCOME"], collapse=", "), " = ", sum(R$type=="CONTINUOUS_OUTCOME"), " continuous rows of the same comparison\n", sep="")
