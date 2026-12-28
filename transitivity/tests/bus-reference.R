# Simulated shared network: independent checks of import counts and year screening.
arms <- data.frame(study=c('S1','S1','S2','S2'),
                   treatment=c('A','B','B','C'), year=c(2010,2010,2014,2014))
means <- tapply(arms$year, arms$treatment, mean)
stopifnot(nrow(arms) == 4, length(unique(arms$study)) == 2,
          identical(as.numeric(means), c(2010,2012,2014)),
          diff(range(means)) == 4, abs(sd(means)/mean(means) - 0.0009940357852882703) < 1e-15)
cat(sprintf('Year node means: %.2f %.2f %.2f; CV %.3f; range %.2f\n',
            means[1], means[2], means[3], sd(means)/mean(means), diff(range(means))))
counts <- function(dat) {
  names <- sort(unique(dat$treatment))
  direct <- matrix(FALSE, length(names), length(names), dimnames=list(names,names))
  for (group in split(dat$treatment, dat$study)) direct[group,group] <- TRUE
  reach <- direct
  for (k in seq_along(names)) reach <- reach | outer(reach[,k], reach[k,], '&')
  upper <- upper.tri(direct)
  c(pairs=sum(upper), direct=sum(direct & upper), indirect=sum(reach & !direct & upper), disconnected=sum(!reach & upper))
}
stopifnot(identical(unname(counts(arms)), c(3L,2L,1L,0L)))
print(counts(arms))
disconnected <- rbind(arms, data.frame(study=c('S3','S3'), treatment=c('D','E'), year=c(NA,NA)))
stopifnot(identical(unname(counts(disconnected)), c(10L,3L,1L,6L)))
print(counts(disconnected))
cat(R.version.string, '\nAll simulated import checks passed.\n')
