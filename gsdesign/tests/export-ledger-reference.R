# Offline comparison of default result metadata, not numerical parity.
for (pkg in c('gsDesign', 'rpact')) {
  if (!requireNamespace(pkg, quietly = TRUE)) stop(paste('NOT CHECKED:', pkg, 'unavailable'))
  cat(pkg, as.character(packageVersion(pkg)), '\n')
  result <- if (pkg == 'gsDesign') gsDesign::gsDesign() else rpact::getDesignGroupSequential()
  fields <- names(result)
  cat('Default result fields:', paste(fields, collapse = ', '), '\n')
  ledger <- any(grepl('nonFiniteResults|checksum', fields, ignore.case = TRUE))
  cat('Default top-level nonFiniteResults/checksum field:', ledger, '\n')
  stopifnot(!ledger)
}
cat('Scope: default returned objects only; custom R diagnostics are possible. No numerical agreement tested.\n')
