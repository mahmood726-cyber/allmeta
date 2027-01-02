# Independent base-R oracle. Does not source JS, packages, paper data or author code.
# Run from repository root: Rscript validation/nma-hammock/oracle.R
# The default output is confined to validation/nma-hammock/reference.json.
options(digits = 17)
json <- function(x) {
  quote_string <- function(s) {
    s <- gsub('\\', '\\\\', s, fixed = TRUE)
    s <- gsub('"', '\\"', s, fixed = TRUE)
    s <- gsub('\n', '\\n', s, fixed = TRUE)
    paste0('"', s, '"')
  }
  if (is.null(x)) return('null')
  if (is.list(x)) {
    items <- vapply(x, json, character(1))
    if (!is.null(names(x))) return(paste0('{', paste(paste0(vapply(names(x), quote_string, character(1)), ':', items), collapse=','), '}'))
    return(paste0('[', paste(items, collapse=','), ']'))
  }
  if (length(x) != 1L) return(json(as.list(x)))
  if (is.character(x)) return(quote_string(x))
  if (is.logical(x)) return(if (x) 'true' else 'false')
  if (!is.finite(x)) stop('Nonfinite oracle value')
  sprintf('%.17g', x)
}
rows <- function(x) lapply(seq_len(nrow(x)), function(i) as.list(x[i, ]))
freq_table <- function(ids, labels) {
  keys <- apply(ids, 1, paste, collapse='.')
  counts <- table(keys)
  permutations <- do.call(rbind, strsplit(names(counts), '.', fixed=TRUE))
  storage.mode(permutations) <- 'integer'
  ix <- do.call(order, c(list(-as.numeric(counts)), as.data.frame(permutations)))
  lapply(seq_along(ix), function(position) {
    i <- ix[position]
    list(hierarchy=as.list(labels[permutations[i, ] + 1L]), count=unname(as.numeric(counts[i])),
         probability=unname(as.numeric(counts[i]))/nrow(ids), level=if (position <= 5L) position else '>5')
  })
}
metric_names <- c('Median', 'EV', 'SUCRA', 'Mean', 'PBV')
calculate <- function(x, labels, lower=TRUE) {
  n <- nrow(x); t <- ncol(x)
  ranks <- t(apply(if (lower) x else -x, 1, rank, ties.method='first'))
  treatments <- t(apply(ranks, 1, order))
  marginal <- t(vapply(seq_len(t), function(j) tabulate(ranks[, j], nbins=t), integer(t)))
  means <- colMeans(ranks); medians <- apply(ranks, 2, median); effects <- colMeans(x)
  ix <- order(means, seq_len(t)); sorted_names <- labels[ix]
  joint_rank <- lapply(seq_len(t-1L), function(r) rows(outer(ix, ix, Vectorize(function(i, j) mean(treatments[, r] == i & treatments[, r+1L] == j)))))
  joint_treat <- lapply(seq_len(t-1L), function(j) rows(outer(seq_len(t), seq_len(t), Vectorize(function(r, s) mean(ranks[, ix[j]] == r & ranks[, ix[j+1L]] == s)))))
  metric_orders <- list(
    Median=order(medians, means, seq_len(t)),
    EV=order(if (lower) effects else -effects, seq_len(t)),
    SUCRA=order(means, seq_len(t)), Mean=order(means, seq_len(t)),
    PBV=do.call(order, c(as.data.frame(-marginal), list(seq_len(t))))
  )
  groups <- list(); used <- 0
  for (metric in metric_names) {
    perm <- metric_orders[[metric]]
    group_index <- which(vapply(groups, function(g) identical(g$hierarchy, as.list(labels[perm])), logical(1)))
    if (length(group_index)) {
      j <- group_index[1]; groups[[j]]$names <- c(groups[[j]]$names, list(metric))
      groups[[j]]$label <- paste(unlist(groups[[j]]$names), collapse='/')
    } else {
      count <- sum(apply(treatments, 1, function(row) identical(as.integer(row), as.integer(perm))))
      groups[[length(groups)+1L]] <- list(names=list(metric), label=metric, hierarchy=as.list(labels[perm]), count=count, probability=count/n)
      used <- used + count
    }
  }
  groups <- groups[order(-vapply(groups, function(g) g$count, numeric(1)), seq_along(groups))]
  groups[[length(groups)+1L]] <- list(names=list(), label='Others', hierarchy=NULL, count=n-used, probability=(n-used)/n)
  freq <- freq_table(treatments-1L, labels)
  list(treatments=as.list(sorted_names), sampleCount=n, axisCount=t,
       marginalCounts=rows(marginal[ix, , drop=FALSE]), marginals=rows(marginal[ix, , drop=FALSE]/n),
       sucra=as.list((t-means[ix])/(t-1)), pbv=as.list(marginal[ix, 1]/n), ev=as.list(effects[ix]),
       meanRank=as.list(means[ix]), medianRank=as.list(medians[ix]),
       jointRank=joint_rank, jointTreat=joint_treat, hierarchyFreq=freq, distinctHierarchies=length(freq),
       metricHierarchies=groups)
}
top_k <- function(x, labels, lower, k, metric) {
  n <- nrow(x); t <- ncol(x)
  ranks <- t(apply(if (lower) x else -x, 1, rank, ties.method='first'))
  if (metric == 'EV') chosen <- order(if (lower) colMeans(x) else -colMeans(x))[seq_len(k)]
  else chosen <- order(colMeans(ranks))[seq_len(k)]
  # Metric chooses membership; full-model SUCRA chooses display category order.
  chosen <- order(colMeans(ranks))[order(colMeans(ranks)) %in% chosen]
  perms <- t(apply(ranks, 1, order))
  reduced <- matrix(k, n, t)
  for (i in seq_len(k)) reduced[perms == chosen[i]] <- i-1L
  names <- c(labels[chosen], 'Others')
  frequencies <- freq_table(reduced, 0:k)
  for (i in seq_along(frequencies)) {
    ids <- unlist(frequencies[[i]]$hierarchy)
    frequencies[[i]]$categoryIds <- as.list(ids)
    frequencies[[i]]$hierarchy <- as.list(names[ids+1L])
  }
  marginal <- outer(0:k, seq_len(t), Vectorize(function(id, r) mean(reduced[, r] == id)))
  joints <- lapply(seq_len(t-1L), function(r) rows(outer(0:k, 0:k, Vectorize(function(i, j) mean(reduced[, r] == i & reduced[, r+1L] == j)))))
  list(treatments=as.list(names), axisCount=t, sampleCount=n, hierarchyFreq=frequencies,
       distinctHierarchies=length(frequencies), marginals=rows(marginal), jointRank=joints)
}
fixtures <- lapply(seq_len(6L), function(i) {
  seed <- 1500L + i; set.seed(seed)
  t <- c(2L, 3L, 4L, 5L, 6L, 8L)[i]; n <- c(41L, 64L, 91L, 128L, 151L, 257L)[i]
  covariance <- outer(seq_len(t), seq_len(t), function(i,j) 0.4^abs(i-j))
  x <- matrix(rnorm(n*t), n, t) %*% chol(covariance)
  x <- sweep(x, 2, seq(-0.4, 0.7, length.out=t), '+')
  x <- x-x[, 1L] # Reference effect exactly zero in every stored row.
  labels <- paste0('Drug', seq_len(t)); lower <- i %% 2L == 1L
  k <- max(1L, t-2L); metric <- if (lower) 'SUCRA' else 'EV'
  chosen <- if (t == 2L) seq_len(t) else c(1L, 3L:t)
  answer <- calculate(x, labels, lower)
  reduced <- top_k(x, labels, lower, k, metric)
  subset_answer <- calculate(x[, chosen, drop=FALSE], labels[chosen], lower)
  stopifnot(max(abs(rowSums(do.call(rbind, lapply(answer$marginals, unlist)))-1)) < 1e-12)
  list(name=paste0('seed-',seed), seed=seed, treatments=as.list(labels), lowerIsBetter=lower,
       samples=rows(x), expected=answer, topK=list(k=k, metric=metric, expected=reduced),
       subset=list(treatments=as.list(labels[chosen]), expected=subset_answer))
})
out <- list(provenance='Independent base-R generated synthetic validation fixtures; not clinical posterior data.',
            generator='set.seed; correlated Gaussian effects via rnorm and chol; reference subtraction; base rank/order/table/tabulate.',
            rVersion=R.version.string, tolerance=1e-12, fixtures=fixtures)
args <- commandArgs(trailingOnly=TRUE)
target <- if (length(args)) args[1] else 'validation/nma-hammock/reference.json'
con <- file(target, open='wb'); writeBin(charToRaw(paste0(json(out), '\n')), con); close(con)
cat('Wrote', length(fixtures), 'seeded fixtures,', sum(vapply(fixtures, function(f) length(f$samples), integer(1))), 'samples to', target, '\n')
