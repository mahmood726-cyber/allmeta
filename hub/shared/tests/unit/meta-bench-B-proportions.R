# Reference values for meta-bench-B-proportions.test.mjs (register of faults in R package meta, rows 17, 18, 27,
# 31-35, 61, 86, 126 and neighbours). Run in the repo's bundled webR (R 4.5.1, meta 8.3-0, metafor 4.8-0, lme4):
#   NODE_PATH=<stub with ws> node runfile.js meta-bench-B-proportions.R  > the JSON line after "ALMJSON:"
# Every "correct" value comes from a route that does not pass through the meta code under test: stats::prop.test,
# stats::binom.test, hand formulas, metafor directly, or meta on input that does not trigger the fault.
suppressMessages({library(meta); library(metafor)})
num <- function(x) if (length(x) == 1) (if (is.na(x)) "null" else sprintf("%.17g", x)) else paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
obj <- function(...) { a <- list(...); paste0("{", paste(sprintf("\"%s\":%s", names(a), unlist(a)), collapse = ","), "}") }
arr <- function(v) paste0("[", paste(v, collapse = ","), "]")

# ---- register data (meta_audit_reproduce.R) ----
e1 <- c(4,0,12,7,30,5,1,9,14); n1 <- c(50,40,80,60,120,33,45,70,90); t1 <- c(110,95,300,210,500,80,100,190,240)
e2 <- c(9,3,15,15,41,0,4,11,30); t2 <- c(115,97,290,230,480,85,99,200,250)
g <- rep(c("a","b","c"), each = 3); perm <- c(3,1,2,6,4,5,9,7,8)

# ---- A. study intervals at 0 and n events, several confidence levels (rows 34, 35) ----
ws <- getFromNamespace("ciWilsonScore", "meta")
iv <- list()
for (lv in c(.5,.8,.9,.95,.99)) for (n in c(1,2,5,10,20,137,10000)) for (x in unique(c(0,1,n-1,n))) {
  w <- prop.test(x, n, conf.level = lv, correct = FALSE)$conf.int
  wc <- prop.test(x, n, conf.level = lv, correct = TRUE)$conf.int
  cp <- binom.test(x, n, conf.level = lv)$conf.int
  mw <- suppressWarnings(ws(x, n, lv, TRUE))
  iv[[length(iv)+1]] <- obj(level = num(lv), n = num(n), x = num(x), wilson = num(c(w)), wilsonCC = num(c(wc)), cp = num(c(cp)),
                            metaWilsonCC = num(c(mw$lower, mw$upper)))
}

# ---- B. meta's faults on its own back-transformation (rows 31-33), recorded as evidence ----
bt <- getFromNamespace("backtransf", "meta")
evid <- obj(praw_NA_lower = num(bt(c(NA,-.1,.5,.7), "PRAW")), praw_NA_upper = num(bt(c(NA,1.2,.5,.7), "PRAW")), ir_NA = num(bt(c(NA,-.1,.5,.7), "IR")),
            praw_clean = num(bt(c(-.1,.5,.7), "PRAW")), ir_clean = num(bt(c(-.1,.5,.7), "IR")))

# ---- C. single rates with a zero-event study (meta is right when nothing is missing) ----
ev <- c(0,1,12,2,30); tt <- c(110,95,300,210,500); hm <- 1/mean(1/tt)
rates <- list()
for (sm in c("IR","IRLN","IRFT")) {
  m <- metarate(ev, tt, sm = sm, method.tau = "DL", prediction = TRUE)
  b <- function(x, time) bt(x, sm, time = time)
  rates[[length(rates)+1]] <- obj(sm = paste0("\"", sm, "\""), TE = num(m$TE), lower = num(m$lower), upper = num(m$upper),
    est_nat = num(mapply(b, m$TE, tt)), lower_nat = num(mapply(b, m$lower, tt)), upper_nat = num(mapply(b, m$upper, tt)),
    random = num(c(m$TE.random, m$lower.random, m$upper.random)), random_nat = num(c(b(m$TE.random, hm), b(m$lower.random, hm), b(m$upper.random, hm))),
    predict = num(c(m$lower.predict, m$upper.predict)), predict_nat = num(c(b(m$lower.predict, hm), b(m$upper.predict, hm))))
}

# ---- D. raw / logit / Freeman-Tukey proportions near 0 and 1 (metafor; limits cut to [0, 1] by hand) ----
propsets <- list(low = list(x = c(0,1,0,1), n = c(5,300,8,250)), high = list(x = c(5,299,8,249), n = c(5,300,8,250)),
                 mixed = list(x = c(0,20,7,3), n = c(20,20,30,25)), allzero = list(x = c(0,0,0), n = c(20,30,10)))
props <- list()
for (nm in names(propsets)) { d <- propsets[[nm]]
  for (ms in c("PR","PLO","PFT")) {
    es <- if (ms == "PFT") escalc(measure = ms, xi = d$x, ni = d$n) else escalc(measure = ms, xi = d$x, ni = d$n, add = 1/2, to = "only0")
    r <- rma(yi, vi, data = es, method = "DL"); k <- r$k
    ci <- c(r$b - qnorm(.975)*r$se, r$b + qnorm(.975)*r$se); pi <- c(r$b - qt(.975, k-1)*sqrt(r$se^2 + r$tau2), r$b + qt(.975, k-1)*sqrt(r$se^2 + r$tau2))
    v <- c(r$b, ci, pi)
    nat <- if (ms == "PR") pmin(1, pmax(0, v)) else if (ms == "PLO") plogis(v) else sapply(v, function(z) transf.ipft.hm(z, targs = list(ni = d$n)))
    props[[length(props)+1]] <- obj(set = paste0("\"", nm, "\""), measure = paste0("\"", ms, "\""), x = num(d$x), n = num(d$n), mu = num(c(r$b)), se = num(r$se), tau2 = num(r$tau2), nat = num(nat))
  } }

# ---- E. prediction intervals of metagen, incl. adhoc.hakn.pi = "se" (row 27) ----
pisets <- list(register = list(y = c(.1,.12,.11,.13,.1), se = c(.2,.3,.25,.2,.3)), spread = list(y = c(.3,-.2,.5,.1,.45,-.4,.8,.22,.05), se = c(.2,.3,.15,.25,.1,.35,.28,.2,.18)),
               three = list(y = c(.2,.25,.9), se = c(.1,.2,.15)))
pis <- list()
for (nm in names(pisets)) { d <- pisets[[nm]]
  for (mt in c("REML","DL")) {
    f <- function(mp, ad = "") { m <- metagen(d$y, d$se, method.tau = mt, method.random.ci = "HK", prediction = TRUE, method.predict = mp, adhoc.hakn.pi = ad, control = list(threshold = 1e-12, maxiter = 10000)); c(m$lower.predict, m$upper.predict) }
    pis[[length(pis)+1]] <- obj(set = paste0("\"", nm, "\""), method = paste0("\"", mt, "\""), y = num(d$y), se = num(d$se), V = num(f("V")), HTS = num(f("HTS")), HK = num(f("HK")), HKse = num(f("HK", "se")), HKPR = num(f("HK-PR")), HKPRse = num(f("HK-PR", "se")))
  } }

# ---- F. GLMM: order of the studies (row 61), null effect in subgroups (rows 17, 18) ----
gl <- function(x, n) { r <- rma.glmm(measure = "PLO", xi = x, ni = n, method = "ML", nAGQ = 7, control = list(glmerCtrl = list(optimizer = "bobyqa", optCtrl = list(maxfun = 100000L, rhoend = 1e-9))))
  obj(mu = num(c(r$b)), se = num(r$se), tau2 = num(r$tau2), QE_Wld = num(r$QE.Wld), QE_LRT = num(r$QE.LRT)) }
sg <- function(ord, null = NA) metaprop(e1[ord], n1[ord], method = "GLMM", subgroup = g[ord], tau.common = TRUE, null.effect = null)
a <- sg(1:9); b <- sg(perm)
glmm <- obj(orig = gl(e1, n1), perm = gl(e1[perm], n1[perm]), meta_Qresid_orig = num(a$Q.resid), meta_Qresid_perm = num(b$Q.resid),
            meta_p_subgroup_null02 = num(sg(1:9, .2)$pval.random.w), meta_p_subgroup_null08 = num(sg(1:9, .8)$pval.random.w),
            meta_p_overall_nonull = num(a$pval.random), meta_p_subgroup_nonull = num(a$pval.random.w))
rg <- function(ord) { r <- rma.glmm(measure = "IRLN", xi = e1[ord], ti = t1[ord], method = "ML", nAGQ = 7); obj(mu = num(c(r$b)), se = num(r$se), tau2 = num(r$tau2), QE_LRT = num(r$QE.LRT)) }
rr <- function(ord, model) { r <- rma.glmm(measure = "IRR", x1i = e1[ord], t1i = t1[ord], x2i = e2[ord], t2i = t2[ord], model = model, method = "ML", nAGQ = 7); obj(mu = num(c(r$b)), se = num(r$se), tau2 = num(r$tau2), QE_LRT = num(r$QE.LRT)) }
rate <- obj(single_orig = rg(1:9), single_perm = rg(perm), fs_orig = rr(1:9, "UM.FS"), fs_perm = rr(perm, "UM.FS"), cmel_orig = rr(1:9, "CM.EL"), cmel_perm = rr(perm, "CM.EL"))

cat("ALMJSON:", obj(provenance = obj(R = paste0("\"", R.version.string, "\""), meta = paste0("\"", packageVersion("meta"), "\""), metafor = paste0("\"", packageVersion("metafor"), "\""), lme4 = paste0("\"", packageVersion("lme4"), "\"")),
  intervals = arr(unlist(iv)), meta_backtransf = evid, rates = arr(unlist(rates)), proportions = arr(unlist(props)), prediction = arr(unlist(pis)), glmm = glmm, rate_glmm = rate), "\n", sep = "")
