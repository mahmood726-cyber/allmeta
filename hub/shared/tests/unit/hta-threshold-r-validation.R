# Independent R reference for HTA/src/engine/thresholdAnalysis.js, headroomAnalysis.js and scenarioAnalysis.js.
# The engines wrap a user model function; the model here is a closed-form two-arm survival model, coded
# again in the test file. Threshold values are uniroot() roots of incremental net benefit (tol 1e-14).
# Base R only; prints JSON. Run: Rscript hta-threshold-r-validation.R > hta-threshold-r-validation.json
set.seed(20261221)
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0("\"", x, "\"", collapse = ","), "]")
ly <- function(h, r, T) (1 - exp(-(h + r) * T)) / (h + r)                 # discounted life-years, constant hazard h
model <- function(p) { L1 <- ly(p$h0 * p$hr, p$r, p$T); L0 <- ly(p$h0, p$r, p$T)
  list(cost = (p$price + p$c_bg) * L1 + p$c_admin, qaly = p$u * L1, comparatorCost = (p$c_comp + p$c_bg) * L0, comparatorQaly = p$u * L0) }
inb <- function(p, wtp) { m <- model(p); wtp * (m$qaly - m$comparatorQaly) - (m$cost - m$comparatorCost) }
icer <- function(p) { m <- model(p); (m$cost - m$comparatorCost) / (m$qaly - m$comparatorQaly) }
PN <- c("price", "hr", "u", "h0", "c_admin")
out <- character(0)
for (s in 1:12) {
  base <- list(price = round(runif(1, 2000, 12000)), hr = round(runif(1, 0.5, 0.9), 3), u = round(runif(1, 0.6, 0.9), 2), h0 = round(runif(1, 0.05, 0.3), 3), c_admin = round(runif(1, 0, 3000)),
               c_bg = round(runif(1, 500, 3000)), c_comp = round(runif(1, 0, 1500)), r = 0.035, T = sample(c(10, 20, 40), 1))
  wtp <- sample(c(20000, 30000, 50000), 1)
  rng <- list(price = c(0, 60000), hr = c(0.2, 1.2), u = c(0.05, 1), h0 = c(0.01, 0.8), c_admin = c(0, 200000))
  thr <- sapply(PN, function(nm) { f <- function(x) { p <- base; p[[nm]] <- x; inb(p, wtp) }; a <- f(rng[[nm]][1]); b <- f(rng[[nm]][2])
    if ((a >= 0) == (b >= 0)) NA else uniroot(f, rng[[nm]], tol = 1e-14, maxiter = 10000)$root })
  slope <- sapply(PN, function(nm) { if (is.na(thr[nm])) return(NA); f <- function(x) { p <- base; p[[nm]] <- x; inb(p, wtp) }; h <- 1e-6 * diff(rng[[nm]]); (f(thr[nm] + h) - f(thr[nm] - h)) / (2 * h) })
  grid <- lapply(PN, function(nm) { x <- rng[[nm]][1] + (0:10) * diff(rng[[nm]]) / 10; list(x = x, nmb = sapply(x, function(v) { p <- base; p[[nm]] <- v; inb(p, wtp) }), icer = sapply(x, function(v) { p <- base; p[[nm]] <- v; icer(p) })) })
  low <- sapply(PN, function(nm) base[[nm]] * 0.8); high <- sapply(PN, function(nm) base[[nm]] * 1.2)
  tl <- sapply(PN, function(nm) { p <- base; p[[nm]] <- low[nm]; inb(p, wtp) }); th <- sapply(PN, function(nm) { p <- base; p[[nm]] <- high[nm]; inb(p, wtp) })
  g1 <- rng$price[1] + (0:5) * diff(rng$price) / 5; g2 <- rng$hr[1] + (0:5) * diff(rng$hr) / 5
  two <- t(sapply(g1, function(a) sapply(g2, function(b) { p <- base; p$price <- a; p$hr <- b; inb(p, wtp) })))
  pop <- 2000; budget <- sample(c(4e6, 2e7, 1e8), 1)
  scen <- list(pess = list(hr = min(1, base$hr * 1.15), price = base$price * 1.2), opt = list(hr = base$hr * 0.85, price = base$price * 0.8), lowu = list(u = base$u * 0.8), long = list(T = base$T + 10))
  sres <- lapply(scen, function(o) { p <- base; p[names(o)] <- o; m <- model(p); c(unlist(m), icer = icer(p), nmb = inb(p, 50000)) })
  out <- c(out, sprintf('{"base":{%s},"wtp":%d,"ranges":%s,"threshold":%s,"slope":%s,"grid":[%s],"low":%s,"high":%s,"tornadoLow":%s,"tornadoHigh":%s,"baseNMB":%s,"baseICER":%s,"two":%s,"pop":%d,"budget":%s,"scenarios":{%s},"scenarioResults":{%s}}',
    paste(sprintf('"%s":%s', names(base), num(unlist(base))), collapse = ","), wtp, mat(do.call(rbind, rng[PN])), arr(thr), arr(slope),
    paste(sapply(grid, function(g) sprintf('{"x":%s,"nmb":%s,"icer":%s}', arr(g$x), arr(g$nmb), arr(g$icer))), collapse = ","), arr(low), arr(high), arr(tl), arr(th), num(inb(base, wtp)), num(icer(base)), mat(two), pop, num(budget),
    paste(sapply(names(scen), function(k) sprintf('"%s":{%s}', k, paste(sprintf('"%s":%s', names(scen[[k]]), num(unlist(scen[[k]]))), collapse = ","))), collapse = ","),
    paste(sapply(names(sres), function(k) sprintf('"%s":%s', k, arr(sres[[k]]))), collapse = ",")))
}
cat('{"reference":"base R: closed-form model, uniroot roots of incremental net benefit","r_version":"', R.version.string, '","params":', sarr(PN), ',\n"cases":[\n', paste(out, collapse = ",\n"), '\n]}\n', sep = "")
