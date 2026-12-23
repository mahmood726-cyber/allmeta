# Data sets for the MBNMAdose / independent-R validation of the dose-response network page.
# Sources: (1) the page's own 13-row example (copied verbatim from app.js SAMPLE_CSV);
#          (2),(3) two simulated networks, seeded here. Simulated inputs are synthetic, not research results.
sample13 <- "study,treatment,dose,effect,se
S1,Placebo,0,0,0.12
S1,DrugA,5,0.28,0.15
S1,DrugB,10,0.42,0.14
S2,Placebo,0,0,0.11
S2,DrugA,10,0.56,0.13
S2,DrugC,15,0.64,0.15
S3,Placebo,0,0,0.1
S3,DrugB,20,0.72,0.13
S3,DrugC,25,0.83,0.14
S4,Placebo,0,0,0.12
S4,DrugA,20,0.82,0.16
S4,DrugB,30,0.92,0.15
S4,DrugC,35,1.02,0.16"
sim_network <- function(seed, nstudy, agents, truth) {
  set.seed(seed)
  rows <- list()
  for (i in seq_len(nstudy)) {
    k <- sample(1:min(3, length(agents)), 1)          # active arms per study
    ag <- sample(names(agents), k)
    mu <- rnorm(1, 0, 0.3)                            # study baseline
    arms <- data.frame(study=paste0("S", i), treatment="Placebo", dose=0, stringsAsFactors=FALSE)
    for (a in ag) arms <- rbind(arms, data.frame(study=paste0("S", i), treatment=a, dose=sample(agents[[a]], 1), stringsAsFactors=FALSE))
    arms$se <- round(runif(nrow(arms), 0.08, 0.16), 3)
    arms$effect <- round(mu + mapply(function(a, d) if (a == "Placebo") 0 else truth[[a]](d), arms$treatment, arms$dose) +
                           rnorm(nrow(arms), 0, arms$se), 4)
    rows[[i]] <- arms
  }
  d <- do.call(rbind, rows)
  d[, c("study", "treatment", "dose", "effect", "se")]
}
to_csv <- function(d) paste(c("study,treatment,dose,effect,se", apply(d, 1, function(r) paste(trimws(r), collapse=","))), collapse="\n")
sim1 <- sim_network(20261223, 14, list(DrugA=c(5,10,20,40), DrugB=c(10,20,30,60), DrugC=c(2.5,5,10,20)),
  list(DrugA=function(d) 1.1*d/(12+d), DrugB=function(d) 0.45*log(d/5+1)*1.0, DrugC=function(d) 0.9*d/(6+d)))
sim2 <- sim_network(20261224, 20, list(DrugA=c(10,25,50,100), DrugB=c(1,2,4,8), DrugC=c(20,40,80), DrugD=c(5,15,30,60)),
  list(DrugA=function(d) 0.3*log(d/5), DrugB=function(d) 0.12*d, DrugC=function(d) 1.0*d/(30+d), DrugD=function(d) 0.5*sqrt(d)/sqrt(60)))
DATASETS <- list(sample13=sample13, sim1=to_csv(sim1), sim2=to_csv(sim2))
