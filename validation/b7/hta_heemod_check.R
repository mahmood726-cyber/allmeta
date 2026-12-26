# heemod (CRAN) vs the HTA page's MarkovEngine on (A) the shipped markov_simple model and (B) a Well-Sick-Dead model with two strategies.
suppressPackageStartupMessages({library(heemod);library(jsonlite)})
cat(R.version.string,"| heemod",as.character(packageVersion("heemod")),"\n")
args <- commandArgs(FALSE); f <- sub("--file=","",args[grep("--file=",args)]); dir <- if(length(f)) dirname(f) else "."
P <- fromJSON(file.path(dir,"hta_page_output.json"),simplifyVector=FALSE)
ev <- function(m) { s <- get_total_state_values(m); s }
tot <- function(m, nm) { v <- get_total_state_values(m); colSums(v)[nm] }
# ---------- A: markov_simple ----------
pd <- 0.1
mat <- define_transition(1-pd, pd, 0, 1, state_names=c("alive","dead"))
alive <- define_state(cost=discount(1000,.035), utility=discount(0.8,.035), life=discount(1,.035))
dead  <- define_state(cost=0, utility=0, life=0)
strat <- define_strategy(transition=mat, alive=alive, dead=dead)
page <- P$markov_simple
cat("\n== A: markov_simple (10 annual cycles, 3.5% on costs and QALYs; page uses trapezoidal half-cycle correction) ==\n")
cat(sprintf("page: costs %.6f QALYs %.8f life_years(page, discounted) %.6f\n",page$total_costs,page$total_qalys,page$life_years))
for (me in c("life-table","beginning","end")) {
  m <- run_model(strat,parameters=define_parameters(),cycles=10,cost=cost,effect=utility,method=me,init=c(1,0))
  v <- unlist(m$run_model[1,c("cost","utility","life")[c("cost","utility","life") %in% names(m$run_model)]])
  # life years undiscounted for comparison with the page figure
  mu <- run_model(define_strategy(transition=mat,alive=define_state(cost=0,utility=0,life=1),dead=define_state(cost=0,utility=0,life=0)),parameters=define_parameters(),cycles=10,cost=cost,effect=utility,method=me,init=c(1,0))
  ly <- unlist(mu$run_model[1,c("cost","utility","life")[c("cost","utility","life") %in% names(mu$run_model)]])["life"]
  cat(sprintf("heemod method=%-10s costs %.6f (diff %.2e)  QALYs %.8f (diff %.2e)  life-years undiscounted %.6f (page %.6f)\n",me,v["cost"],v["cost"]-page$total_costs,v["utility"],v["utility"]-page$total_qalys,ly,page$life_years))
}
# ---- A0: same model with NO discounting (isolates the within-cycle method from the discounting convention) ----
alive0 <- define_state(cost=1000, utility=0.8, life=1); dead0 <- define_state(cost=0,utility=0,life=0)
m0 <- run_model(define_strategy(transition=mat,alive=alive0,dead=dead0),parameters=define_parameters(),cycles=10,cost=cost,effect=utility,method="life-table",init=c(1,0))
v0 <- unlist(m0$run_model[1,c("cost","utility","life")]); p0 <- P$markov_simple_nodisc
cat(sprintf("\nA0 no discount: page costs %.8f QALYs %.10f LY %.10f | heemod life-table costs %.8f QALYs %.10f LY %.10f | diffs %.2e %.2e %.2e\n",p0$total_costs,p0$total_qalys,p0$life_years,v0["cost"],v0["utility"],v0["life"],p0$total_costs-v0["cost"],p0$total_qalys-v0["utility"],p0$life_years-v0["life"]))
# ---- the discounting conventions, spelled out (independent hand R, trapezoid of per-time-point-discounted values = page; heemod discount(x,r) = cycle-average discounted at (model_time-1)) ----
a <- 0.9^(0:10); r <- .035
cat(sprintf("hand R, trapezoid weights x df(t), t=0..10 (the page convention): costs %.6f | heemod life-table: %.6f | heemod discount(first=TRUE)-like (df at cycle end): %.6f\n",1000*sum(c(.5,rep(1,9),.5)*a/(1+r)^(0:10)),1000*sum((a[1:10]+a[2:11])/2/(1+r)^(0:9)),1000*sum((a[1:10]+a[2:11])/2/(1+r)^(1:10))))
# ---------- B: Well-Sick-Dead, two strategies ----------
cat("\n== B: Well-Sick-Dead, 20 annual cycles, 3.5% both, half-cycle ==\n")
pars <- define_parameters(p_ws=0.15,p_wd=0.02,p_sd=0.12,c_well=500,c_sick=3000,c_trt=0,u_well=0.9,u_sick=0.55)
mk <- function(p_ws,c_trt){
  mat <- define_transition(1-p_ws-p_wd,p_ws,p_wd, 0,1-p_sd,p_sd, 0,0,1, state_names=c("well","sick","dead"))
  well <- define_state(cost=discount(c_well+c_trt,.035),utility=discount(u_well,.035),life=1)
  sick <- define_state(cost=discount(c_sick,.035),utility=discount(u_sick,.035),life=1)
  dead <- define_state(cost=0,utility=0,life=0)
  list(mat=mat,well=well,sick=sick,dead=dead)
}
std <- define_strategy(transition=define_transition(1-p_ws-p_wd,p_ws,p_wd, 0,1-p_sd,p_sd, 0,0,1, state_names=c("well","sick","dead")),
   well=define_state(cost=discount(c_well+c_trt,.035),utility=discount(u_well,.035),life=1),
   sick=define_state(cost=discount(c_sick,.035),utility=discount(u_sick,.035),life=1),
   dead=define_state(cost=0,utility=0,life=0))
pars_new <- define_parameters(p_ws=0.09,p_wd=0.02,p_sd=0.12,c_well=500,c_sick=3000,c_trt=1200,u_well=0.9,u_sick=0.55)
std2 <- define_strategy(transition=define_transition(1-p_ws-p_wd,p_ws,p_wd, 0,1-p_sd,p_sd, 0,0,1, state_names=c("well","sick","dead")),
   well=define_state(cost=discount(c_well+c_trt,.035),utility=discount(u_well,.035),life=1),
   sick=define_state(cost=discount(c_sick,.035),utility=discount(u_sick,.035),life=1),
   dead=define_state(cost=0,utility=0,life=0))
# heemod handles per-strategy parameters through strategy-specific parameters via two separate runs
r_std <- run_model(std,parameters=pars,cycles=20,cost=cost,effect=utility,method="life-table",init=c(1,0,0))
r_new <- run_model(std2,parameters=pars_new,cycles=20,cost=cost,effect=utility,method="life-table",init=c(1,0,0))
vs <- unlist(r_std$run_model[1,c("cost","utility","life")[c("cost","utility","life") %in% names(r_std$run_model)]]); vn <- unlist(r_new$run_model[1,c("cost","utility","life")[c("cost","utility","life") %in% names(r_new$run_model)]])
S <- P$wsd$strategies; I <- P$wsd$incremental$comparisons[[1]]
chk <- function(nm,a,b,tol) cat(sprintf("%-28s page=%-18.10g heemod=%-18.10g diff=%.2e %s\n",nm,a,b,a-b,if(abs(a-b)<=tol)"ok" else "DIFFERS"))
chk("standard costs",S$standard$total_costs,vs["cost"],1e-6); chk("standard QALYs",S$standard$total_qalys,vs["utility"],1e-9)
chk("new costs",S$new$total_costs,vn["cost"],1e-6); chk("new QALYs",S$new$total_qalys,vn["utility"],1e-9)
chk("incremental costs",I$incremental_costs,vn["cost"]-vs["cost"],1e-6); chk("incremental QALYs",I$incremental_qalys,vn["utility"]-vs["utility"],1e-9)
chk("ICER",I$icer,(vn["cost"]-vs["cost"])/(vn["utility"]-vs["utility"]),1e-6)
# B0: no discounting
std0 <- define_strategy(transition=define_transition(1-p_ws-p_wd,p_ws,p_wd, 0,1-p_sd,p_sd, 0,0,1, state_names=c("well","sick","dead")),
   well=define_state(cost=c_well+c_trt,utility=u_well,life=1),sick=define_state(cost=c_sick,utility=u_sick,life=1),dead=define_state(cost=0,utility=0,life=0))
g <- function(pp) unlist(run_model(std0,parameters=pp,cycles=20,cost=cost,effect=utility,method="life-table",init=c(1,0,0))$run_model[1,c("cost","utility","life")])
h0s <- g(pars); h0n <- g(pars_new); W <- P$wsd_nodisc$strategies; I0 <- P$wsd_nodisc$incremental$comparisons[[1]]
cat("\n== B0: no discounting, life-table vs page ==\n")
chk("standard costs",W$standard$total_costs,h0s["cost"],1e-6); chk("standard QALYs",W$standard$total_qalys,h0s["utility"],1e-9); chk("standard life-years",W$standard$life_years,h0s["life"],1e-9)
chk("new costs",W$new$total_costs,h0n["cost"],1e-6); chk("new QALYs",W$new$total_qalys,h0n["utility"],1e-9); chk("new life-years",W$new$life_years,h0n["life"],1e-9)
chk("ICER",I0$icer,(h0n["cost"]-h0s["cost"])/(h0n["utility"]-h0s["utility"]),1e-6)
# note: the page's life_years is DISCOUNTED at the cost rate (5.3952 = costs/1000 for markov_simple); heemod life-years above are undiscounted, so no discounted LY comparison is made.
