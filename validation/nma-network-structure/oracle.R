# Independent igraph oracle: fixtures only, no JS or expected results read.
# Rscript validation/nma-network-structure/oracle.R [reference.json]
suppressPackageStartupMessages(library(igraph))
suppressPackageStartupMessages(library(jsonlite))
args <- commandArgs(trailingOnly = TRUE)
script <- sub('^--file=', '', grep('^--file=', commandArgs(), value = TRUE)[1])
input <- if (length(args)) args[1] else file.path(dirname(script), 'reference.json')
fixtures <- fromJSON(input, simplifyVector = FALSE)$fixtures
arr <- function(x) unname(as.list(x))
nullable <- function(x) if (length(x) == 0 || !is.finite(x)) NULL else unname(x)

profile <- function(trials) {
  trials <- trials[order(vapply(trials, function(t) t$study, character(1)), method = 'radix')]
  labels <- sort(unique(unlist(lapply(trials, function(t) t$treatments))), method = 'radix')
  n <- length(labels); m <- length(trials)
  incidence <- matrix(0, nrow = m, ncol = n)
  for (i in seq_len(m)) incidence[i, match(unlist(trials[[i]]$treatments), labels)] <- 1
  bip <- graph_from_biadjacency_matrix(incidence, directed = FALSE)
  g <- bipartite_projection(bip, multiplicity = TRUE, which = 'true')
  stopifnot(vcount(g) == n)
  deg <- as.numeric(degree(g))
  td <- rowSums(incidence); treatment_deg <- colSums(incidence)
  # Each distinct incidence row is a design; singleton rows contribute zero.
  design_incidence <- unique(incidence, MARGIN = 1)
  design_contrasts <- sum(rowSums(design_incidence) - 1)
  # Hand-computed weighted degrees, independently checked against projection weights.
  weighted <- colSums(incidence * (td - 1))
  stopifnot(all(weighted == strength(g)))
  weights <- as.matrix(as_adjacency_matrix(g, attr = 'weight', sparse = FALSE))
  edge_list <- list()
  for (a in seq_len(n)) for (b in seq_len(n)) if (a < b && weights[a, b] > 0) {
    edge_list[[length(edge_list) + 1]] <- list(t1 = labels[a], t2 = labels[b], multiplicity = weights[a, b])
  }
  e <- ecount(g); s <- ecount(bip)
  mult <- vapply(edge_list, function(x) x$multiplicity, numeric(1))
  distribution <- lapply(sort(unique(mult)), function(v) {
    list(multiplicity = v, count = sum(mult == v), proportion = sum(mult == v) / e)
  })
  comp <- components(g)$no; connected <- is_connected(g)
  cycle <- is.finite(girth(g, circle = FALSE)$girth)
  shape <- if (cycle) 'looped' else if (connected) {
    if (n >= 2 && max(deg) == n - 1) 'star' else 'tree'
  } else NULL
  triples <- sum(choose(deg, 2)); triangles <- sum(count_triangles(g)) / 3
  d <- distances(g, weights = NA)
  d[!is.finite(d)] <- NA_real_
  kbar <- mean(weighted); h2 <- mean((weighted - kbar)^2)
  # Explicit orientation: trial endpoint first, treatment endpoint second, once per arm.
  arm <- which(incidence == 1, arr.ind = TRUE)
  x <- td[arm[, 1]]; y <- treatment_deg[arm[, 2]]
  bassort <- if (length(unique(x)) < 2 || length(unique(y)) < 2) NULL else cor(x, y)
  uassort <- nullable(assortativity_degree(g, directed = FALSE))
  list(
    unipartite = list(
      treatments = arr(labels), degrees = arr(deg), weightedDegrees = arr(weighted),
      edges = edge_list, multiplicityDistribution = distribution,
      meanWeightedDegree = kbar, degreeIrregularity = h2,
      normalisedDegreeIrregularity = if (kbar == 0) NULL else h2 / kbar^2,
      density = if (n > 1) edge_density(g, loops = FALSE) else NULL,
      assortativity = uassort, triangles = triangles, connectedTriples = triples,
      clustering = if (triples > 0) transitivity(g, type = 'global') else NULL,
      averagePathLength = if (connected && n > 1) mean_distance(g, directed = FALSE, weights = NA, unconnected = FALSE) else NULL,
      distances = lapply(seq_len(n), function(i) arr(d[i, ]))
    ),
    bipartite = list(
      studies = lapply(trials, function(t) t$study), treatments = arr(labels),
      trialDegrees = arr(td), treatmentDegrees = arr(treatment_deg),
      density = s / (m * n), assortativity = bassort
    ),
    summary = list(
      trials = m, treatments = n, arms = s, distinctComparisons = e,
      components = comp, connected = connected, hasCycle = cycle, shape = shape,
      independentContrasts = s - m,
      inconsistencyDf = if (connected) design_contrasts - (n - 1) else NULL,
      trialContrastDf = if (connected) s - m - n + 1 else NULL,
      singleArmTrials = sum(td == 1)
    )
  )
}
result <- list(engine = 'igraph', version = as.character(packageVersion('igraph')),
               runtime = as.character(getRversion()),
               cases = lapply(fixtures, function(f) list(id = f$id, profile = profile(f$trials))))
cat(toJSON(result, auto_unbox = TRUE, digits = NA, null = 'null', na = 'null', pretty = TRUE))
cat('\n')
