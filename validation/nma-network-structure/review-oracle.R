# Independent review oracle: incidence-matrix construction, no production code
# or prior reference outputs read. Only cases/trials in the supplied JSON are used.
suppressPackageStartupMessages(library(igraph))
suppressPackageStartupMessages(library(jsonlite))
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) <= 1)
input <- if (length(args)) args[[1]] else paste(readLines(file("stdin"), warn = FALSE), collapse = "\n")
cases <- fromJSON(input, simplifyVector = FALSE)$cases
profile <- function(case) {
  arms <- lapply(case$trials, function(t) unlist(t$treatments))
  labels <- sort(unique(unlist(arms)), method = "radix")
  n <- length(labels)
  inc <- matrix(vapply(arms, function(t) as.numeric(labels %in% t), numeric(n)),
                nrow = n, ncol = length(arms))
  weights <- tcrossprod(inc)
  diag(weights) <- 0
  g <- graph_from_adjacency_matrix(weights, mode = "undirected", weighted = TRUE)
  d <- degree(g)
  k <- strength(g)
  cc <- components(g)$no
  connected <- cc == 1
  cyclic <- ecount(g) > n - cc
  shapes <- if (cyclic) "looped" else if (!connected) NULL else if (n >= 2 && max(d) == n - 1) "star" else "tree"
  triple <- sum(d * (d - 1) / 2)
  ends <- which(inc == 1, arr.ind = TRUE)
  x <- colSums(inc)[ends[, 2]]
  y <- rowSums(inc)[ends[, 1]]
  correlation <- if (length(unique(x)) > 1 && length(unique(y)) > 1) cor(x, y) else NULL
  designs <- unique(t(inc))
  list(id = case$id, expected = list(
    unipartite = list(
      density = if (n > 1) edge_density(g) else NULL,
      degreeIrregularity = mean((k - mean(k))^2),
      normalisedDegreeIrregularity = if (mean(k) > 0) mean((k - mean(k))^2) / mean(k)^2 else NULL,
      assortativity = if (ecount(g) > 0 && length(unique(d[d > 0])) > 1) assortativity_degree(g, directed = FALSE) else NULL,
      clustering = if (triple > 0) transitivity(g, type = "global") else NULL,
      averagePathLength = if (connected && n > 1) mean_distance(g, directed = FALSE, weights = NA) else NULL),
    bipartite = list(density = sum(inc) / length(inc), assortativity = correlation),
    summary = list(components = cc, shape = shapes,
                   inconsistencyDf = if (connected) sum(rowSums(designs) - 1) - (n - 1) else NULL,
                   trialContrastDf = if (connected) sum(colSums(inc) - 1) - (n - 1) else NULL)))
}
cat(toJSON(list(igraph = as.character(packageVersion("igraph")),
                cases = lapply(cases, profile)), auto_unbox = TRUE, null = "null", digits = 17))
