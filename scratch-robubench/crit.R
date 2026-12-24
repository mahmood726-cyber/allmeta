if (!exists("HERE")) HERE <- Sys.getenv("ROBU_HERE", "/host/work")
source(file.path(HERE, "load_pkgs.R")); source(file.path(HERE, "patch.R"))
hr <- function(s) cat("\n==== ", s, " ====\n")
tb <- function(m) { r <- m$reg_table; r$labels <- as.character(r$labels); print(format(r[,1:8], digits=6)) }

hr("ROW 1  HIER small=TRUE unit dependence")
for (s in c(1, 0.1, 0.01, 0.006, 0.004, 100)) {
  d <- hierdat; d$y <- d$effectsize*s; d$v <- d$var*s^2
  m <- tryCatch(suppressWarnings(robu(y ~ binge + followup + sreport + age, data=d, studynum=studyid, var.eff.size=v, modelweights="HIER", small=TRUE)), error=function(e) NULL)
  if (is.null(m)) { cat("scale", s, "ERROR\n"); next }
  mf <- suppressWarnings(robu_fix(y ~ binge + followup + sreport + age, data=d, studynum=studyid, var.eff.size=v, modelweights="HIER", small=TRUE))
  cat(sprintf("   patched (relative cut-off) SE/s: %s | df: %s\n", paste(signif(mf$reg_table$SE/s,6), collapse=" "), paste(signif(mf$reg_table$dfs,5), collapse=" ")))
  cat(sprintf("scale %-6g  b/s: %s | SE/s: %s | df: %s | p: %s\n", s,
      paste(signif(m$reg_table$b.r/s,6), collapse=" "), paste(signif(m$reg_table$SE/s,6), collapse=" "),
      paste(signif(m$reg_table$dfs,5), collapse=" "), paste(signif(m$reg_table$prob,4), collapse=" ")))
}
cat("Range of sampling SE in hierdat:", signif(range(sqrt(hierdat$var)),4), "\n")

hr("ROW 2  userweights small=TRUE df")
d <- corrdat; d$w <- 1/d$var
m <- robu(effectsize ~ binge + males, data=d, studynum=studyid, var.eff.size=var, userweights=w, small=TRUE)
tb(m)
cat("patched robu (working variances restored) df:", signif(robu_fix(effectsize ~ binge + males, data=d, studynum=studyid, var.eff.size=var, userweights=w, small=TRUE)$dfs, 6), "\n")
# Hand calculation: working model V = diag(avg.var by study) (what robu's userweights path uses for the CR2 adjustment)
handdf <- function(m) {
  df <- m$data.full; X <- as.matrix(m$Xreg); W <- diag(df$userweights); V <- diag(df$avg.var.eff.size); st <- df$study
  Q <- solve(t(X)%*%W%*%X); H <- X%*%Q%*%t(X)%*%W; ImH <- diag(nrow(X)) - H
  p <- ncol(X); ids <- unique(st); G <- vector("list", p); for (i in 1:p) G[[i]] <- matrix(0, nrow(X), length(ids))
  ms <- function(S, pw) { e <- eigen(S, symmetric=TRUE); v <- ifelse(e$values > max(e$values)*1e-12, e$values^pw, 0); e$vectors %*% (v*t(e$vectors)) }
  meat <- matrix(0,p,p); e <- df$effect.size - X%*%m$b.r
  for (j in seq_along(ids)) { ix <- which(st==ids[j]); Vj <- V[ix,ix,drop=FALSE]; Vh <- sqrt(Vj)
    B <- Vh %*% ImH[ix,,drop=FALSE] %*% V %*% t(ImH[ix,,drop=FALSE]) %*% Vh   # BRL: A = V^.5 (V^.5 (I-H)_j V (I-H)_j' V^.5)^-.5 V^.5
    A <- Vh %*% ms(B, -0.5) %*% Vh
    gj <- t(ImH[ix,,drop=FALSE]) %*% A %*% W[ix,ix,drop=FALSE] %*% X[ix,,drop=FALSE] %*% Q
    for (i in 1:p) G[[i]][,j] <- gj[,i]
    u <- t(X[ix,,drop=FALSE]) %*% W[ix,ix,drop=FALSE] %*% A %*% e[ix]; meat <- meat + u%*%t(u) }
  dfs <- sapply(G, function(g) { B <- t(g) %*% V %*% g; sum(diag(B))^2/sum(B*B) })
  list(se = sqrt(diag(Q%*%meat%*%Q)), df = dfs)
}
h <- handdf(m); cat("hand SE:", signif(h$se,7), "\nhand df:", signif(h$df,6), "\n")
ct <- tryCatch(coef_test(m, vcov="CR2"), error=function(e) {cat("clubSandwich error:", conditionMessage(e), "\n"); NULL})
if (!is.null(ct)) print(ct)
cat("package's own test case (rho=1 weights, followup):\n")
uw <- robu(effectsize ~ followup, data=corrdat, studynum=studyid, var.eff.size=var, modelweights="CORR", small=TRUE, rho=1)$data.full$r.weights
cd <- corrdat[order(as.numeric(as.factor(corrdat$studyid))),]; cd$uw <- uw
m2 <- robu(effectsize ~ followup, data=cd, studynum=studyid, var.eff.size=var, userweights=uw, small=TRUE)
cat("robu df:", signif(m2$dfs,9), " (test expects 9.88413624629 1.32957029417)\n"); h2 <- handdf(m2); cat("hand df:", signif(h2$df,6), "\n")
ct2 <- tryCatch(coef_test(m2, vcov="CR2"), error=function(e) NULL); if (!is.null(ct2)) print(ct2)
m2c <- robu(effectsize ~ followup, data=corrdat, studynum=studyid, var.eff.size=var, modelweights="CORR", small=TRUE, rho=1)
cat("same weights via CORR path, df:", signif(m2c$dfs,9), " SE:", signif(m2c$reg_table$SE,7), " | userweights SE:", signif(m2$reg_table$SE,7), "\n")

hr("ROW 3  predict() negative prediction")
m <- robu(effectsize ~ males + college + binge, data=corrdat, studynum=studyid, var.eff.size=var, modelweights="CORR", small=TRUE)
print(m$b.r[,1])
for (pv in list(c(1,0,0,0), c(1,100,0,0), c(1,95,0,0), c(1, 60, 0, 1), c(-1,-60,0,-1))) {
  r <- tryCatch(suppressWarnings(predict(m, pred.vector=pv)), error=function(e) conditionMessage(e)); cat("pred.vector", pv, "->", if (is.character(r)) r else paste(names(r), signif(r,5), collapse="  "), "\n") }

hr("ROW 4  predict() recycles short vector")
for (pv in list(c(1,60), c(1,60,1,60), c(1,60,0,0))) {
  w <- NULL; r <- withCallingHandlers(tryCatch(predict(m, pred.vector=pv), error=function(e) conditionMessage(e)), warning=function(x) {w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning")})
  cat("pred.vector", pv, "->", if (is.character(r)) r else paste(names(r), signif(r,5), collapse="  "), "| warnings:", length(w), "\n") }

hr("ROW 5  subset= ignored")
w <- NULL
m <- withCallingHandlers(robu(effectsize ~ 1, data=corrdat, studynum=studyid, var.eff.size=var, subset = studyid < 10), warning=function(x) {w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning")})
cat("with subset=studyid<10: N studies", m$N, " M effects", m$M, "| warnings:", length(w), "| truth:", length(unique(corrdat$studyid[corrdat$studyid<10])), "studies", sum(corrdat$studyid<10), "effects\n")

hr("ROW 6  covariate named studynum")
d <- corrdat; set.seed(1); d$studynum <- (d$studyid %% 31) + 1   # a covariate that happens to be called studynum
m <- robu(effectsize ~ studynum, data=d, studynum=studyid, var.eff.size=var)
cat("clusters used:", m$N, "| true studies:", length(unique(d$studyid)), "\n"); tb(m)
d2 <- d; names(d2)[names(d2)=="studynum"] <- "zz"; m0 <- robu(effectsize ~ zz, data=d2, studynum=studyid, var.eff.size=var); cat("same covariate renamed zz: clusters", m0$N, "\n"); tb(m0)

hr("ROW 128  clubSandwich CR2 unit dependence, rma.mv")
cat("matrix_power default tol:", deparse(formals(if (exists("matrix_power")) matrix_power else clubSandwich:::matrix_power)$tol), "\n")
for (s in c(1, 0.1, 0.01, 0.007, 0.001, 100)) {
  d <- corrdat; d$y <- d$effectsize*s; d$v <- d$var*s^2; d$es <- seq_len(nrow(d))
  f <- suppressWarnings(rma.mv(y, v, random = ~ 1 | studyid, data=d, sparse=FALSE))
  ct <- coef_test(f, vcov="CR2", cluster=d$studyid)
  mp <- get("matrix_power", envir = environment(coef_test)); 
  cat(sprintf("scale %-6g beta/s %.6f  model SE/s %.6f  CR2 SE/s %.6f  df %.3f  sigma2/s^2 %.6g\n", s, coef(f)/s, f$se/s, ct$SE/s, ct$df_Satt, f$sigma2/s^2))
}

hr("ROW 128b  clubSandwich on rma.mv CHE-type model (study + effect levels), corrdat and hierdat")
for (nm in c("corrdat","hierdat")) for (s in c(1, 0.01, 0.007, 0.003, 0.001, 1e-4, 100)) {
  d <- get(nm); d$y <- d$effectsize*s; d$v <- d$var*s^2; d$es <- seq_len(nrow(d))
  f <- tryCatch(suppressWarnings(rma.mv(y, v, random = ~ 1 | studyid/es, data=d, sparse=FALSE)), error=function(e) NULL); if (is.null(f)) { cat(nm, s, "rma.mv error\n"); next }
  ct <- coef_test(f, vcov="CR2", cluster=d$studyid)
  cat(sprintf("%s scale %-6g beta/s %.6f  model SE/s %.6f  CR2 SE/s %.6f  df %.3f  sigma2/s^2 %s\n", nm, s, coef(f)/s, f$se/s, ct$SE/s, ct$df_Satt, paste(signif(f$sigma2/s^2,5), collapse=" ")))
}
hr("ROW 128c  clubSandwich on robu objects (CORR, HIER) and on lm with weights")
for (s in c(1, 0.01, 0.001, 1e-4)) {
  d <- hierdat; d$y <- d$effectsize*s; d$v <- d$var*s^2
  mh <- suppressWarnings(robu_fix(y ~ binge, data=d, studynum=studyid, var.eff.size=v, modelweights="HIER", small=TRUE))
  ch <- tryCatch(coef_test(mh, vcov="CR2"), error=function(e) NULL)
  d2 <- corrdat; d2$y <- d2$effectsize*s; d2$v <- d2$var*s^2
  mc <- robu(y ~ binge, data=d2, studynum=studyid, var.eff.size=v, modelweights="CORR", small=TRUE)
  cc <- tryCatch(coef_test(mc, vcov="CR2"), error=function(e) NULL)
  cat(sprintf("scale %-6g HIER patched-robu SE/s %s | clubSandwich SE/s %s || CORR robu SE/s %s | clubSandwich SE/s %s\n", s,
     paste(signif(mh$reg_table$SE/s,6), collapse=" "), if (is.null(ch)) "error" else paste(signif(ch$SE/s,6), collapse=" "),
     paste(signif(mc$reg_table$SE/s,6), collapse=" "), if (is.null(cc)) "error" else paste(signif(cc$SE/s,6), collapse=" ")))
}

hr("NEIGHBOURS  rows 18 19 20 42 43 44 46 47 54 (inputs the page must also face)")
try1 <- function(label, expr) { w <- NULL; r <- withCallingHandlers(tryCatch(expr, error=function(e) paste("ERROR:", conditionMessage(e))), warning=function(x) {w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning")})
  cat(sprintf("%-34s -> %s | warnings: %s\n", label, if (is.character(r)) r else paste(sprintf("b=%.5g se=%.5g df=%.4g p=%.4g", r$reg_table$b.r, r$reg_table$SE, r$reg_table$dfs, r$reg_table$prob), collapse="; "), if (length(w)) paste(unique(w), collapse=" / ") else "none")) }
d <- corrdat; d$v2 <- d$var; d$v2[3] <- -0.03
try1("row18 one negative variance", robu(effectsize ~ 1, data=d, studynum=studyid, var.eff.size=v2))
d$w <- 1/d$var; d$w[1:3] <- -d$w[1:3]
try1("row19 negative user weights", robu(effectsize ~ 1, data=d, studynum=studyid, var.eff.size=var, userweights=w))
d$w <- 1/d$var; d$w[d$studyid %in% unique(d$studyid)[1:4]] <- 0
try1("row20 zero-weight studies small=F", robu(effectsize ~ 1, data=d, studynum=studyid, var.eff.size=var, userweights=w, small=FALSE))
d1 <- corrdat[!duplicated(corrdat$studyid),]
try1("row42 HIER all single-effect", robu(effectsize ~ 1, data=d1, studynum=studyid, var.eff.size=var, modelweights="HIER"))
try1("row43 one study", robu(effectsize ~ 1, data=corrdat[corrdat$studyid==corrdat$studyid[1],], studynum=studyid, var.eff.size=var))
d3 <- corrdat[corrdat$studyid %in% unique(corrdat$studyid)[1:3],]
try1("row44 3 studies 3 coefs small=F", robu(effectsize ~ males + binge, data=d3, studynum=studyid, var.eff.size=var, small=FALSE))
d <- corrdat; d$v2 <- d$var; d$v2[5] <- 0
try1("row46 zero variance HIER", robu(effectsize ~ 1, data=d, studynum=studyid, var.eff.size=v2, modelweights="HIER"))
try1("row46 zero variance CORR", robu(effectsize ~ 1, data=d, studynum=studyid, var.eff.size=v2, modelweights="CORR"))
d$v2[5] <- Inf
try1("row47 infinite variance", robu(effectsize ~ 1, data=d, studynum=studyid, var.eff.size=v2))
d <- corrdat; d$y <- d$effectsize + 20
try1("row54 huge t", robu(y ~ 1, data=d, studynum=studyid, var.eff.size=var))
d <- corrdat; d$dm <- as.numeric(d$studyid == unique(d$studyid)[2])
try1("row56 dummy for one study CORR", robu(effectsize ~ dm, data=d, studynum=studyid, var.eff.size=var))
try1("row56 dummy for one study HIER", robu(effectsize ~ dm, data=d, studynum=studyid, var.eff.size=var, modelweights="HIER"))
cat("\nDONE crit.R\n")
