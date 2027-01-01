# Native R (no webR): draws the B12 figures with robvis and PRISMA2020 and writes what was drawn as JSON and PNG.
# usage: Rscript figures.R <output folder>
out <- commandArgs(TRUE)[1]; dir.create(out, showWarnings = FALSE, recursive = TRUE)
library(robvis); library(PRISMA2020); library(jsonlite); library(ggplot2)
write <- function(x, f) writeLines(toJSON(x, auto_unbox = TRUE, digits = 12, pretty = TRUE, na = "null"), file.path(out, f))

# ---- robvis: what is actually drawn in each panel (fill colour, symbol) and in the summary bar
rob2 <- data.frame(Study = c("A", "B", "C", "D"),
  D1 = c("Low", "Low", "High", "Low"), D2 = c("Low", "Some concerns", "Some concerns", "Low"),
  D3 = c("Low", "Low", "Low", "Some concerns"), D4 = c("Low", "Low", "Low", "Low"),
  D5 = c("Low", "Low", "Some concerns", "Low"), Overall = c("Some concerns", "Some concerns", "High", "Some concerns"),
  Weight = 1, stringsAsFactors = FALSE)
robins <- data.frame(Study = c("A", "B", "C", "D"),
  D1 = c("Low", "Moderate", "Serious", "Critical"), D2 = c("Low", "Low", "Moderate", "Serious"),
  D3 = c("Moderate", "Low", "Low", "Low"), D4 = c("Low", "Low", "Critical", "Low"), D5 = c("Low", "Serious", "Low", "Low"),
  D6 = c("Low", "Low", "Low", "Moderate"), D7 = c("Low", "Low", "Low", "Low"),
  Overall = c("Moderate", "Serious", "Critical", "Critical"), Weight = 1, stringsAsFactors = FALSE)
cells <- function(d, tool, colour) {
  p <- rob_traffic_light(d[, setdiff(names(d), "Weight")], tool = tool, colour = colour)
  b <- ggplot_build(p); lay <- b$layout$layout
  k <- which(vapply(b$data, function(x) !is.null(x$shape) && any(x$shape %in% c(43, 45, 120, 33)), TRUE))
  symb <- b$data[[max(k)]]                      # the symbols on the large circles are the last such layer
  size <- vapply(b$data, function(x) if (is.null(x$size)) 0 else max(as.numeric(x$size)), 0)
  circ <- b$data[[which(size == max(size[-k]) & vapply(b$data, function(x) length(unique(x$colour)) > 1, TRUE))[1]]]
  dom <- setdiff(names(lay), c("PANEL", "ROW", "COL", "SCALE_X", "SCALE_Y", "COORD", "Study"))[1]
  m <- merge(circ[, c("PANEL", "colour")], symb[, c("PANEL", "shape")], by = "PANEL")
  m <- merge(m, lay[, c("PANEL", "Study", dom, "ROW", "COL")], by = "PANEL"); m <- m[order(m$ROW, m$COL), ]
  ggsave(file.path(out, sprintf("robvis_%s_%s.png", tool, colour)), p, width = 9, height = 8, dpi = 110)
  data.frame(study = as.character(m$Study), domain = as.character(m[[dom]]), fill = tolower(m$colour), symbol = vapply(as.integer(m$shape), intToUtf8, ""))
}
bars <- function(d, tool, weighted) {
  s <- rob_summary(d, tool = tool, overall = TRUE, weighted = weighted)
  b <- ggplot_build(s); x <- b$data[[1]]
  labs <- levels(droplevels(as.factor(s$data$domain)))
  if (!weighted) ggsave(file.path(out, sprintf("robvis_%s_summary.png", tool)), s, width = 9, height = 4, dpi = 110)
  data.frame(domain = labs[as.integer(round(as.numeric(x$x)))], fill = tolower(x$fill), share = x$ymax - x$ymin)
}
write(list(versions = list(R = R.version.string, robvis = as.character(packageVersion("robvis")), PRISMA2020 = as.character(packageVersion("PRISMA2020")),
                           ggplot2 = as.character(packageVersion("ggplot2")), DiagrammeR = as.character(packageVersion("DiagrammeR")), platform = R.version$platform),
  inputs = list(ROB2 = rob2, `ROBINS-I` = robins),
  cells = list(ROB2_cochrane = cells(rob2, "ROB2", "cochrane"), ROB2_colourblind = cells(rob2, "ROB2", "colourblind"),
    `ROBINS-I_cochrane` = cells(robins, "ROBINS-I", "cochrane"), `ROBINS-I_colourblind` = cells(robins, "ROBINS-I", "colourblind")),
  bars = list(ROB2 = bars(rob2, "ROB2", FALSE), ROB2_weighted = bars(rob2, "ROB2", TRUE), `ROBINS-I` = bars(robins, "ROBINS-I", FALSE))), "robvis.json")

# ---- PRISMA2020: the package's own drawing, exported as SVG (Graphviz lays it out) and PNG
base <- read.csv(system.file("extdata", "PRISMA.csv", package = "PRISMA2020"), stringsAsFactors = FALSE)
draw <- function(name, v, other) {
  d <- base; d$n[d$data %in% names(v)] <- unlist(v)[match(d$data[d$data %in% names(v)], names(v))]
  g <- PRISMA_flowdiagram(PRISMA_data(d), interactive = FALSE, previous = FALSE, other = other, detail_databases = FALSE, detail_registers = FALSE, side_boxes = TRUE)
  svg <- DiagrammeRsvg::export_svg(g); writeLines(svg, file.path(out, paste0("prisma2020_", name, ".svg")))
  rsvg::rsvg_png(charToRaw(enc2utf8(svg)), file.path(out, paste0("prisma2020_", name, ".png")), width = 1400)
}
main <- list(database_results = "2019", register_results = "0", duplicates = "14", excluded_automatic = "0", excluded_other = "0", records_screened = "2005",
  records_excluded = "1622", dbr_sought_reports = "383", dbr_notretrieved_reports = "0", dbr_assessed = "383", dbr_excluded = "Not eligible, 283",
  new_studies = "100", new_reports = "100", total_studies = "100", total_reports = "100")
draw("one_column", main, FALSE)
draw("two_columns", modifyList(main, list(register_results = "40", duplicates = "44", excluded_automatic = "6", excluded_other = "4", website_results = "10",
  organisation_results = "5", citations_results = "20", other_sought_reports = "35", other_notretrieved_reports = "3", other_assessed = "32",
  other_excluded = "Not eligible, 20", new_studies = "112", new_reports = "115", total_studies = "112", total_reports = "115")), TRUE)
