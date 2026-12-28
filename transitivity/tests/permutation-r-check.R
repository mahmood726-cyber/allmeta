# Run from the repository root after permutation-r-dump.mjs. No packages or downloads.
directory <- 'transitivity/tests/.r-check'
read <- function(file) read.csv(file.path(directory, file), na.strings='', stringsAsFactors=FALSE)
data <- read('data.csv'); results <- read('results.csv'); pairs <- read('pairs.csv'); draws <- read('draws.csv')
results$weighted <- as.logical(results$weighted); results$flag <- as.logical(results$flag)
max_error <- 0
near <- function(actual, expected) {
  stopifnot(length(actual) == length(expected), identical(is.na(actual), is.na(expected)))
  keep <- !is.na(actual)
  error <- abs(actual[keep] - expected[keep]) / pmax(1, abs(expected[keep]))
  if (length(error)) max_error <<- max(max_error, error)
  stopifnot(all(error < 1e-10))
}
# Enumerate subsets assigned to each comparison, preserving the study counts.
assignments <- function(counts) {
  walk <- function(left, group, labels) {
    if (group == length(counts)) {
      labels[left] <- group - 1L
      return(list(labels))
    }
    unlist(lapply(combn(left, counts[group], simplify=FALSE), function(chosen) {
      next_labels <- labels; next_labels[chosen] <- group - 1L
      walk(setdiff(left, chosen), group+1L, next_labels)
    }), recursive=FALSE)
  }
  walk(seq_len(sum(counts)), 1L, integer(sum(counts)))
}
for (i in seq_len(nrow(results))) {
  row <- results[i,]
  d <- data[data$case == row$case & data$modifier == row$modifier,]
  d <- d[order(d$study),]
  weighted <- all(!is.na(d$n) & d$n > 0)
  w <- if (weighted) d$n else rep(1,nrow(d))
  stat <- function(labels) {
    means <- tapply(seq_len(nrow(d)), labels, function(ix) weighted.mean(d$value[ix],w[ix]))
    sum(as.numeric(table(labels)) * (means - weighted.mean(d$value,w))^2)
  }
  observed <- stat(d$group)
  near(row$stat, observed)
  stopifnot(row$weighted == (weighted && any(w != 1)))
  if (row$method == 'exact') {
    distribution <- vapply(assignments(as.integer(table(d$group))), stat, numeric(1))
    pv <- mean(distribution >= observed - abs(observed)*1e-9)
    min_p <- mean(distribution >= max(distribution) - abs(max(distribution))*1e-9)
    near(row$nPerm,length(distribution))
  } else {
    sampled <- draws[draws$case == row$case & draws$modifier == row$modifier,]
    distribution <- vapply(strsplit(sampled$labels,';',fixed=TRUE), function(x) stat(as.integer(x)), numeric(1))
    pv <- (1 + sum(distribution >= observed - abs(observed)*1e-9))/(1+length(distribution))
    min_p <- 1/(1+length(distribution))
    near(row$nPerm,length(distribution))
  }
  near(row$p,pv); near(row$minP,min_p)
  means <- tapply(seq_len(nrow(d)),d$group,function(ix) weighted.mean(d$value[ix],w[ix]))
  residuals <- d$value - ave(d$value,d$group,FUN=mean)
  df <- nrow(d) - length(unique(d$group))
  pooled <- if (df > 0) sqrt(sum(residuals^2)/df) else NA_real_
  if (is.na(pooled) || pooled <= 0) pooled <- sd(d$value)
  near(row$sd,pooled)
  ps <- pairs[pairs$case == row$case & pairs$modifier == row$modifier,]
  for (j in seq_len(nrow(ps))) {
    q <- ps[j,]; delta <- means[as.character(q$b)] - means[as.character(q$a)]
    smd <- if (pooled > 0) delta/pooled else NA_real_
    ka <- sum(d$group == q$a); kb <- sum(d$group == q$b)
    se <- sqrt(1/ka+1/kb+smd^2/(2*(ka+kb)))
    near(q$diff,unname(delta)); near(q$smd,unname(smd))
    near(q$lo,unname(smd-1.96*se)); near(q$hi,unname(smd+1.96*se))
  }
  near(row$maxSmd,if (all(is.na(ps$smd))) NA_real_ else max(abs(ps$smd),na.rm=TRUE))
}
for (case in unique(results$case)) {
  rows <- results[results$case == case,]
  near(rows$holm,p.adjust(rows$p,method='holm'))
  stopifnot(all(rows$flag == (rows$holm < .05)))
}
cat(R.version.string, '\n')
cat(nrow(results), 'modifier results and', nrow(pairs), 'pair summaries agree with independent base R.\n')
cat('Maximum relative error:', format(max_error,digits=6), '\n')
print(results[results$case == 'page-example',c('modifier','p','holm','nPerm','minP','maxSmd')],row.names=FALSE)
