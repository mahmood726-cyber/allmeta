const c=require('../../../nma/validate/corpus/reference.json');
const out=[`suppressMessages(library(netmeta))
poth_from_P <- function(P) { m <- length(P); 12*(m-1)/(m+1) * mean((P-0.5)^2) }
Pscores <- function(TE, se, idx, small) { m <- length(idx); z <- TE[idx, idx]/se[idx, idx]; W <- pnorm(if (small) -z else z); diag(W) <- 0; rowSums(W)/(m-1) }   # paper Eq 10, written from the paper (not netmeta code)
report <- function(id, net, model) for (small in c(TRUE, FALSE)) {
  TE <- net[[paste0("TE.", model)]]; se <- net[[paste0("seTE.", model)]]; n <- nrow(TE); all <- 1:n
  rk <- netrank(net, small.values = if (small) "desirable" else "undesirable")[[paste0("ranking.", model)]]
  P <- Pscores(TE, se, all, small)
  cat(sprintf("PSC|%s|%s|%d|%s\\n", id, model, small, paste(sprintf("%.15g", max(abs(P - rk[names(rk)[match(rownames(TE), names(rk))]]))), collapse=",")))
  cat(sprintf("POTH|%s|%s|%d|%.15g\\n", id, model, small, poth_from_P(P)))
  if (n >= 3) { r <- sapply(all, function(j) poth_from_P(P) - poth_from_P(Pscores(TE, se, all[-j], small)))
    cat(sprintf("LOO|%s|%s|%d|%s\\n", id, model, small, paste(sprintf("%.15g", r), collapse=","))) }
  ord <- order(P, decreasing = TRUE); cp <- sapply(2:n, function(k) poth_from_P(Pscores(TE, se, ord[1:k], small)))
  cat(sprintf("CUM|%s|%s|%d|%s\\n", id, model, small, paste(sprintf("%.15g", cp), collapse=",")))
  cat(sprintf("TRT|%s|%s|%d|%s\\n", id, model, small, paste(rownames(TE), collapse=";")))
}`];
for(const d of c.datasets){ if(d.dataset==='Dong2013') continue;
 const col=(k)=>'c('+d.contrasts.map(x=>typeof x[k]==='number'?x[k].toPrecision(17):JSON.stringify(x[k])).join(',')+')';
 out.push(`local({ p <- data.frame(studlab=${col('studlab')}, treat1=${col('treat1')}, treat2=${col('treat2')}, TE=${col('TE')}, seTE=${col('seTE')}, stringsAsFactors=FALSE)
net <- netmeta(p$TE, p$seTE, p$treat1, p$treat2, p$studlab, sm="${d.sm||'MD'}"); for (m in c("common","random")) report("${d.dataset}", net, m) })`)}
console.log(out.join('\n'))
