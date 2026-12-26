# heemod 1.1.1 vignette models (i_reproduction: DMHEE/Briggs HIV model and total hip replacement) vs the HTA page's MarkovEngine,
# under every within-cycle method. heemod's three built-in methods ("beginning","end","life-table") are run with both discount() conventions;
# heemod also accepts a user function as `method`, used here to implement the page's trapezoid-of-discounted-time-points convention.
suppressPackageStartupMessages({library(heemod);library(jsonlite)})
cat(R.version.string,"| heemod",as.character(packageVersion("heemod")),"\n")
args <- commandArgs(FALSE); f <- sub("--file=","",args[grep("--file=",args)]); dir <- if(length(f)) dirname(f) else "."
P <- fromJSON(file.path(dir,"hta_vignette_page_output.json"),simplifyVector=FALSE)$models
TOL <- 1e-9   # relative
rows <- list()
rec <- function(model,pagem,hm,quantity,pg,hv){ d <- pg-hv; rel <- abs(d)/max(1,abs(hv)); ok <- rel<=TOL
  rows[[length(rows)+1]] <<- data.frame(model=model,page=pagem,heemod=hm,quantity=quantity,page_value=pg,heemod_value=hv,diff=d,rel=rel,agree=ok,stringsAsFactors=FALSE)
  invisible(ok) }

# ---- page convention as a heemod `method` function: counts_i = (a_{i-1} + d * a_i)/2, d = one-cycle discount factor of the outcome
page_trap <- function(d) function(counts) { n0 <- counts[-nrow(counts),]; n1 <- counts[-1,]; list(counts = (n0 + d*n1)/2) }

# =============== DMHEE (vignette code; discount only costs, 6%) ===============
dm_strats <- function(first) {
  par_mod <- define_parameters(rr = ifelse(model_time <= 2, .509, 1), cost_lami = ifelse(model_time <= 2, 2086.5, 0), cost_zido = 2278)
  mat_mono <- define_transition(1251/1734, 350/1734, 116/1734, 17/1734, 0, 731/1258, 512/1258, 15/1258, 0, 0, 1312/1749, 437/1749, 0, 0, 0, 1.00)
  mat_comb <- define_transition(C, 350/1734*rr, 116/1734*rr, 17/1734*rr, 0, C, 512/1258*rr, 15/1258*rr, 0, 0, C, 437/1749*rr, 0, 0, 0, 1.00)
  st <- function(h, drug, alive=TRUE) eval(bquote(define_state(cost_health=.(h), cost_drugs=.(drug), cost_total=discount(cost_health+cost_drugs,.06,first=.(first)), life_year=.(if(alive) 1 else 0))))
  zido <- quote(cost_zido); zl <- quote(cost_zido+cost_lami)
  list(par=par_mod,
    mono=define_strategy(transition=mat_mono,st(2756,zido),st(3052,zido),st(9007,zido),st(0,0,FALSE)),
    comb=define_strategy(transition=mat_comb,st(2756,zl),st(3052,zl),st(9007,zl),st(0,0,FALSE)))
}
dm_run <- function(method, first) { s <- dm_strats(first)
  r <- run_model(mono=s$mono, comb=s$comb, parameters=s$par, cycles=20, cost=cost_total, effect=life_year, method=method, init=c(1,0,0,0))
  v <- r$run_model; list(mono=c(cost=v$.cost[v$.strategy_names=="mono"],eff=v$.effect[v$.strategy_names=="mono"]), comb=c(cost=v$.cost[v$.strategy_names=="comb"],eff=v$.effect[v$.strategy_names=="comb"])) }
pagemap <- c("end"="end","beginning"="start","life-table"="trapezoidal")
cat("\n=== DMHEE vignette model (20 cycles, costs 6%, life-years undiscounted), page vs heemod ===\n")
for (hm in c("end","beginning","life-table")) for (first in c(TRUE,FALSE)) {
  h <- dm_run(hm, first)
  for (pm in c("end","start","trapezoidal")) { pg <- P$dmhee[[pm]]$strategies
    for (s in c("mono","comb")) { rec("DMHEE",pm,sprintf("%s, discount(first=%s)",hm,first),paste(s,"costs"),pg[[s]]$total_costs,h[[s]]["cost"]); rec("DMHEE",pm,sprintf("%s, discount(first=%s)",hm,first),paste(s,"life-years"),pg[[s]]$total_qalys,h[[s]]["eff"]) } } }
# page trapezoid reproduced by a user-supplied method (costs: d=1/1.06; life-years undiscounted: d=1), discount(first=FALSE)
hc <- dm_run(page_trap(1/1.06), FALSE); he <- dm_run(page_trap(1), FALSE)
for (s in c("mono","comb")) { pg <- P$dmhee$trapezoidal$strategies[[s]]
  rec("DMHEE","trapezoidal","user function (page convention), first=FALSE",paste(s,"costs"),pg$total_costs,hc[[s]]["cost"]); rec("DMHEE","trapezoidal","user function (page convention), first=FALSE",paste(s,"life-years"),pg$total_qalys,he[[s]]["eff"]) }
pgI <- P$dmhee$end$incremental; hh <- dm_run("end",TRUE)
rec("DMHEE","end","end, discount(first=TRUE)","ICER comb vs mono (cost per life-year)",pgI$icer,(hh$comb["cost"]-hh$mono["cost"])/(hh$comb["eff"]-hh$mono["eff"]))
pgT <- P$dmhee$trapezoidal$incremental
rec("DMHEE","trapezoidal","user function (page convention)","ICER comb vs mono",pgT$icer,(hc$comb["cost"]-hc$mono["cost"])/(he$comb["eff"]-he$mono["eff"]))
rec("DMHEE","trapezoidal","life-table, discount(first=FALSE)","ICER comb vs mono",pgT$icer,{h<-dm_run("life-table",FALSE);(h$comb["cost"]-h$mono["cost"])/(h$comb["eff"]-h$mono["eff"])})

# the same model with the UNMAPPED page expression (cost_lami = L for cycle<=2 at every setting): documents the definition difference for a time-varying state value
hb <- dm_run("beginning",FALSE); hl <- dm_run("life-table",FALSE)
rec("DMHEE unmapped lamivudine timing","start","beginning, discount(first=FALSE)","comb costs",P$dmhee_unmapped$start$strategies$comb$total_costs,hb$comb["cost"])
rec("DMHEE unmapped lamivudine timing","trapezoidal","user function (page convention), first=FALSE","comb costs",P$dmhee_unmapped$trapezoidal$strategies$comb$total_costs,hc$comb["cost"])

# =============== Hip replacement (vignette code; 60 cycles, costs 6%, utilities 1.5%) ===============
death_prob <- data.frame(age = rep(seq(35, 85, 10), each = 2), sex = rep(1:0, 6),
  value = c(1.51e-3, .99e-3, 3.93e-3, 2.6e-3, 10.9e-3, 6.7e-3, 31.6e-3, 19.3e-3, 80.1e-3, 53.5e-3, 187.9e-3, 154.8e-3))
param <- define_parameters(age_init = 60, sex = 0, age = age_init + model_time, omrPTHR = .02, omrRTHR = .02, rrr = .04,
  cons = -5.490935, ageC = -.0367022, maleC = .768536, lambda = exp(cons + ageC * age_init + maleC * sex), lngamma = 0.3740968, gamma = exp(lngamma),
  lnrrNP1 = -1.344474, rrNP1 = exp(lnrrNP1),
  standardRR = 1 - exp(lambda * ((model_time - 1) ^ gamma - model_time ^ gamma)), np1RR = 1 - exp(lambda * rrNP1 * ((model_time - 1) ^ gamma - model_time ^ gamma)),
  sex_cat = ifelse(sex == 0, "FMLE", "MLE"), mr = look_up(death_prob, age = age, sex = sex, bin = "age"),
  u_successP = .85, u_revisionTHR = .30, u_successR = .75, c_revisionTHR = 5294)
hip_strats <- function(first) {
  nm <- c("PrimaryTHR","SuccessP","RevisionTHR","SuccessR","Death")
  mk <- function(rev) eval(bquote(define_transition(state_names=.(nm), 0, C, 0, 0, omrPTHR, 0, C, .(rev), 0, mr, 0, 0, 0, C, omrRTHR+mr, 0, 0, rrr, C, mr, 0, 0, 0, 0, 1)))
  st <- function(c0) eval(bquote(list(PrimaryTHR=define_state(utility=0,cost=.(c0)), SuccessP=define_state(utility=discount(u_successP,.015,first=.(first)),cost=0),
    RevisionTHR=define_state(utility=discount(u_revisionTHR,.015,first=.(first)),cost=discount(c_revisionTHR,.06,first=.(first))),
    SuccessR=define_state(utility=discount(u_successR,.015,first=.(first)),cost=0), Death=define_state(utility=0,cost=0))))
  list(standard=do.call(define_strategy,c(list(transition=mk(quote(standardRR))),st(394))), np1=do.call(define_strategy,c(list(transition=mk(quote(np1RR))),st(579))))
}
hip_run <- function(method, first) { s <- hip_strats(first)
  r <- run_model(standard=s$standard, np1=s$np1, parameters=param, cycles=60, cost=cost, effect=utility, method=method, init=c(1,0,0,0,0))
  v <- r$run_model; g <- function(n) c(cost=v$.cost[v$.strategy_names==n], eff=v$.effect[v$.strategy_names==n]); list(standard=g("standard"), np1=g("np1")) }
cat("\n=== Hip-replacement vignette model, page vs heemod ===\n")
for (hm in c("beginning","end","life-table")) for (first in c(FALSE,TRUE)) {
  h <- hip_run(hm, first)
  for (pm in c("start","end","trapezoidal")) { pg <- P$hip[[pm]]$strategies
    for (s in c("standard","np1")) { lab <- sprintf("%s, discount(first=%s)",hm,first); rec("Hip",pm,lab,paste(s,"costs"),pg[[s]]$total_costs,h[[s]]["cost"]); rec("Hip",pm,lab,paste(s,"QALYs"),pg[[s]]$total_qalys,h[[s]]["eff"]) } } }
# page trapezoid by user function: costs use d=1/1.06, QALYs d=1/1.015 (separate runs, each outcome read from its own run)
hc <- hip_run(page_trap(1/1.06), FALSE); hq <- hip_run(page_trap(1/1.015), FALSE)
for (s in c("standard","np1")) { pg <- P$hip$trapezoidal$strategies[[s]]
  rec("Hip","trapezoidal","user function (page convention), first=FALSE",paste(s,"costs"),pg$total_costs,hc[[s]]["cost"]); rec("Hip","trapezoidal","user function (page convention), first=FALSE",paste(s,"QALYs"),pg$total_qalys,hq[[s]]["eff"]) }
hb <- hip_run("beginning",FALSE); pgI <- P$hip$start$incremental
rec("Hip","start","beginning, discount(first=FALSE)","ICER np1 vs standard",pgI$icer,(hb$np1["cost"]-hb$standard["cost"])/(hb$np1["eff"]-hb$standard["eff"]))
pgT <- P$hip$trapezoidal$incremental
rec("Hip","trapezoidal","user function (page convention)","ICER np1 vs standard",pgT$icer,(hc$np1["cost"]-hc$standard["cost"])/(hq$np1["eff"]-hq$standard["eff"]))

# =============== No-discount sanity: all three methods, page vs heemod identical definitions ===============
cat("\n=== Within-cycle method with NO discounting (isolates the cycle correction from the discounting convention) ===\n")
dm0 <- function(method) { s <- dm_strats(TRUE); s0 <- function(first) NULL
  par_mod <- s$par
  st <- function(h, drug, alive=TRUE) define_state(cost=h+drug, life_year=if(alive) 1 else 0)
  stl <- function(h) define_state(cost=h+2278+cost_lami, life_year=1)
  mono <- define_strategy(transition=define_transition(1251/1734, 350/1734, 116/1734, 17/1734, 0, 731/1258, 512/1258, 15/1258, 0, 0, 1312/1749, 437/1749, 0, 0, 0, 1.00),st(2756,2278),st(3052,2278),st(9007,2278),st(0,0,FALSE))
  comb <- define_strategy(transition=define_transition(C, 350/1734*rr, 116/1734*rr, 17/1734*rr, 0, C, 512/1258*rr, 15/1258*rr, 0, 0, C, 437/1749*rr, 0, 0, 0, 1.00),stl(2756),stl(3052),stl(9007),st(0,0,FALSE))
  r <- run_model(mono=mono,comb=comb,parameters=par_mod,cycles=20,cost=cost,effect=life_year,method=method,init=c(1,0,0,0)); v <- r$run_model
  list(mono=c(cost=v$.cost[1],eff=v$.effect[1]),comb=c(cost=v$.cost[2],eff=v$.effect[2])) }
for (pair in list(c("end","end"),c("beginning","start"),c("life-table","trapezoidal"))) { h <- dm0(pair[1]); pg <- P$dmhee_nodisc[[pair[2]]]$strategies
  for (s in c("mono","comb")) { rec("DMHEE no discount",pair[2],pair[1],paste(s,"costs"),pg[[s]]$total_costs,h[[s]]["cost"]); rec("DMHEE no discount",pair[2],pair[1],paste(s,"life-years"),pg[[s]]$total_qalys,h[[s]]["eff"]) } }


# =============== markov_simple and Well-Sick-Dead (validation/b7 models) under the user-function convention (equal 3.5% rates) ===============
cat("\n=== markov_simple and Well-Sick-Dead, trapezoid via user function (d = 1/1.035) vs page ===\n")
mat <- define_transition(.9, .1, 0, 1, state_names=c("alive","dead"))
ms <- define_strategy(transition=mat, alive=define_state(cost=discount(1000,.035), utility=discount(0.8,.035), life=1), dead=define_state(cost=0,utility=0,life=0))
v <- run_model(ms,parameters=define_parameters(),cycles=10,cost=cost,effect=utility,method=page_trap(1/1.035),init=c(1,0))$run_model
rec("markov_simple","trapezoidal","user function (page convention), first=FALSE","costs",P$markov_simple$trapezoidal$strategies$only$total_costs,v$.cost)
rec("markov_simple","trapezoidal","user function (page convention), first=FALSE","QALYs",P$markov_simple$trapezoidal$strategies$only$total_qalys,v$.effect)
wsd_pars <- function(pws,ctrt) eval(bquote(define_parameters(p_ws=.(pws),p_wd=0.02,p_sd=0.12,c_well=500,c_sick=3000,c_trt=.(ctrt),u_well=0.9,u_sick=0.55)))
wsd <- define_strategy(transition=define_transition(1-p_ws-p_wd,p_ws,p_wd, 0,1-p_sd,p_sd, 0,0,1, state_names=c("well","sick","dead")),
  well=define_state(cost=discount(c_well+c_trt,.035),utility=discount(u_well,.035)), sick=define_state(cost=discount(c_sick,.035),utility=discount(u_sick,.035)), dead=define_state(cost=0,utility=0))
g <- function(pp) run_model(wsd,parameters=pp,cycles=20,cost=cost,effect=utility,method=page_trap(1/1.035),init=c(1,0,0))$run_model
vs <- g(wsd_pars(.15,0)); vn <- g(wsd_pars(.09,1200)); W <- P$wsd$trapezoidal
rec("Well-Sick-Dead","trapezoidal","user function (page convention), first=FALSE","standard costs",W$strategies$standard$total_costs,vs$.cost)
rec("Well-Sick-Dead","trapezoidal","user function (page convention), first=FALSE","new QALYs",W$strategies$new$total_qalys,vn$.effect)
rec("Well-Sick-Dead","trapezoidal","user function (page convention), first=FALSE","ICER",W$incremental$icer,(vn$.cost-vs$.cost)/(vn$.effect-vs$.effect))

R <- do.call(rbind,rows)
write.csv(R,file.path(dir,"hta_vignette_comparison.csv"),row.names=FALSE)
options(width=250)
cat("\n--- all comparisons where the page setting is paired with the heemod setting that the page documents as equivalent, or the user-function ---\n")
pair_ok <- (R$page=="end" & grepl("^end, discount\\(first=TRUE",R$heemod)) | (R$page=="start" & grepl("^beginning, discount\\(first=FALSE",R$heemod)) | (R$page=="trapezoidal" & grepl("^user function",R$heemod)) | R$model %in% c("DMHEE no discount","markov_simple","Well-Sick-Dead")
S <- R[pair_ok & !grepl("unmapped",R$model),]
print(format(S[,c("model","page","heemod","quantity","page_value","heemod_value","diff")],digits=12),row.names=FALSE)
cat(sprintf("\nEquivalent-convention pairs: %d comparisons, %d agree within relative %.0e, max |diff| %.3e, max relative %.3e\n",nrow(S),sum(S$agree),TOL,max(abs(S$diff)),max(S$rel)))
U <- R[grepl("unmapped",R$model),]; cat("\n--- same DMHEE model with the lamivudine timing NOT translated (page cost_lami = L for cycle<=2 at every setting): a definition difference for time-varying state values ---\n"); print(format(U[,c("model","page","quantity","page_value","heemod_value","diff")],digits=12),row.names=FALSE)
cat("\n--- page 'trapezoidal' against heemod's built-in life-table method (different discounting convention): disagreement, by design ---\n")
L <- R[R$page=="trapezoidal" & grepl("^life-table, discount\\(first=FALSE",R$heemod) & R$model!="DMHEE no discount",]
print(format(L[,c("model","quantity","page_value","heemod_value","diff")],digits=10),row.names=FALSE)
cat("\n--- full matrix: number of agreeing quantities per (page setting x heemod setting) ---\n")
R$combo <- paste(R$model,"| page",R$page,"| heemod",R$heemod)
A <- aggregate(agree~combo,R,function(x) sprintf("%d/%d",sum(x),length(x))); print(A,row.names=FALSE)
