# Run from the repository root with Rscript --vanilla hub/shared/tests/r/cluster-loo.R
# Offline oracle: no installs, downloads, or review scripts. Fixture is teaching data.
stopifnot(getRversion() >= "4.6.0")
for (p in c("metafor", "robumeta", "jsonlite"))
  if (!requireNamespace(p, quietly=TRUE)) stop(p, " must already be installed")
Sys.setlocale("LC_COLLATE", "C")
input <- "hub/shared/tests/fixtures/cluster-loo-input.json"
rows <- jsonlite::fromJSON(input)$rows
rows$x <- vapply(rows$X, function(x) x[2], numeric(1))
rows$esid <- seq_len(nrow(rows))
summarise <- function(d, model, mods=FALSE, rho=0.8) {
  if (model == "REML") {
    f <- metafor::rma.mv(yi, vi, random=~1|cluster/esid, data=d,
                        method="REML", control=list(optimizer="optim", optmethod="BFGS", reltol=1e-12))
    return(list(estimate=unname(as.vector(f$b)), se=unname(f$se),
      lower=unname(f$ci.lb), upper=unname(f$ci.ub),
      between=f$sigma2[1], within=f$sigma2[2]))
  }
  f <- robumeta::robu(if(mods) yi~x else yi~1, data=d, studynum=cluster,
    var.eff.size=vi, modelweights=model, rho=rho, small=TRUE)
  t <- f$reg_table
  list(estimate=t$b.r, se=t$SE, df=t$dfs, lower=t$CI.L, upper=t$CI.U,
       tau2=as.numeric(f$mod_info$tau.sq),
       omega2=if(model=="HIER") as.numeric(f$mod_info$omega.sq) else NULL)
}
cases <- list()
for (model in c("REML", "CORR", "HIER")) for (mods in if(model=="REML") FALSE else c(FALSE,TRUE)) {
  # Keep full-data centring fixed across omissions: each intercept has the same meaning.
  for (centred in if(mods) c(FALSE,TRUE) else FALSE) {
    d <- rows
    if(centred) d$x <- d$x-mean(d$x)
    for(rho in if(model=="CORR") c(0.2,0.8) else 0.8) {
      name <- paste(model,mods,centred,rho,sep="-")
      cases[[length(cases)+1]] <- list(name=name,model=model,moderator=mods,centred=centred,rho=rho,
        full=summarise(d,model,mods,rho),
        omissions=lapply(unique(d$cluster), function(left) list(left=left,
          removed=sum(d$cluster==left), fit=summarise(d[d$cluster!=left,],model,mods,rho))))
    }
  }
}
out <- list(description="Every cluster removed and the same model refitted. REML Wald z intervals; robumeta small=TRUE CR2 SE, Satterthwaite t intervals. Fixed full-data predictor centring.",
  R=R.version.string, metafor=as.character(packageVersion("metafor")),
  robumeta=as.character(packageVersion("robumeta")), input=input, cases=cases)
jsonlite::write_json(out,"hub/shared/tests/fixtures/cluster-loo-reference.json",auto_unbox=TRUE,pretty=TRUE,digits=16,null="null")
