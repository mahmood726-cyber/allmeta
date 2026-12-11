// Generates hub/shared/tests/fixtures/multilevel-likelihood-reference.json: metafor::rma.mv three-level fits
// (random = ~ 1 | study/es_id) under REML and ML with everything multilevel-ma/likelihood-panel.js reports:
// estimate/SE/z and t (dfs "residual" and "contain"), fit.stats, confint() profile CIs of both sigma^2,
// anova() LRTs against each sigma^2 fixed at 0, and the multilevel I^2. Inputs: _multilevel_lik_cases.mjs.
//   node _multilevel_lik_gen.mjs --print-r [--only=id1,id2] [--skip=id1,id2]   prints the R program
//   node _multilevel_lik_gen.mjs --print-verify --from=a.txt[,..]              prints the verification program for
//        those fits: (a) confint with metafor's default control wherever the tight one gave NA or a "<"/">" bound
//        (its profile refits failed at the search ends); (b) R's own profile statistic -2(logLik(sigma2_j fixed at x)
//        - logLik(full)) at each nonzero profile limit x the app reports (it should be qchisq(.95, 1)).
//   node _multilevel_lik_gen.mjs --from=a.txt,b.txt,... [--note=text]          builds the fixture (main + verify outputs)
// Tight control: nlminb rel.tol 1e-12 (iter.max 1e4, eval.max 2e4) for every fit, including the refits inside
// confint (profile refits use the model's control); confint's uniroot tol 1e-12. Where the tight nlminb run stops
// ("false convergence"), metafor's default control, then BFGS (reltol 1e-12), is used; the case records which.
// For the four inputs with k > 300, confint is not run (webR is too slow); their limits are checked by --print-verify.
// Where confint stops at its default vc.max (ub.sign ">"), it is re-run with vc.max = 1e8 * max(1, sigma^2).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { cases, read, sources } from './_multilevel_lik_cases.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
const list = (n) => arg(n).split(',').filter(Boolean);
const HEAD = String.raw`suppressMessages(library(metafor))
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("metafor")), "\n")
f <- function(v) paste0("[", paste(ifelse(is.na(v), "null", sprintf("%.17g", v)), collapse=","), "]")
s <- function(x) paste0('"', gsub('[\r\n]+', ' ', gsub('"', '\\"', gsub('\\', '\\\\', x, fixed=TRUE), fixed=TRUE)), '"')
sv <- function(x) paste0("[", paste(vapply(x, s, ""), collapse=","), "]")
ctl <- list(rel.tol=1e-12, iter.max=10000, eval.max=20000)
cictl <- list(tol=1e-12, maxiter=10000)
catch <- function(expr) { W <- character(0)
  v <- withCallingHandlers(tryCatch(expr, error=function(e) structure(conditionMessage(e), class="almerr")),
    warning=function(w) { W <<- c(W, conditionMessage(w)); invokeRestart("muffleWarning") })
  list(v=v, w=W) }
ctls <- list(tight=ctl, default=list(), bfgs=list(optimizer="BFGS", reltol=1e-12, maxit=10000))
# Fit with the first control of the ladder that converges: tight nlminb, metafor's default, tight BFGS.
ladder <- function(dat, m, ...) { errs <- character(0)
  for (cn in names(ctls)) { r <- catch(rma.mv(yi, vi, random=~1|study/es_id, data=dat, method=m, control=ctls[[cn]], sparse=nrow(dat) > 300, ...))
    if (!inherits(r$v, "almerr")) return(c(r, list(ctl=cn, errs=errs))); errs <- c(errs, paste0(cn, ": ", r$v)) }
  list(v=structure(paste(errs, collapse=" | "), class="almerr"), w=character(0), ctl="none", errs=errs) }
cival <- function(res, j) {
  ci <- catch(confint(res, sigma2=j, control=cictl))
  if (inherits(ci$v, "almerr")) return(paste0('"error":', s(ci$v), ',"ci_warnings":', sv(ci$w)))
  piece <- paste0('"ci":', f(ci$v$random[1, ]), ',"lb_sign":', s(ci$v$lb.sign), ',"ub_sign":', s(ci$v$ub.sign), ',"ci_warnings":', sv(ci$w))
  if (ci$v$ub.sign == ">") {
    ext <- catch(confint(res, sigma2=j, control=c(cictl, list(vc.max=1e8 * max(1, res$sigma2[j])))))
    piece <- paste0(piece, if (inherits(ext$v, "almerr")) paste0(',"ext_error":', s(ext$v)) else
      paste0(',"ext":', f(ext$v$random[1, ]), ',"ext_ub_sign":', s(ext$v$ub.sign), ',"ext_warnings":', sv(ext$w)))
  }
  piece }
one <- function(id, study, yi, vi, ci=TRUE) {
  dat <- data.frame(study=study, yi=yi, vi=vi); dat$es_id <- seq_len(nrow(dat))
  for (m in c("REML", "ML")) {
    full <- ladder(dat, m)
    if (inherits(full$v, "almerr")) { cat("ALMLIK", id, m, paste0('{"error":', s(full$v), ',"warnings":', sv(full$w), '}'), "\n"); next }
    res <- full$v; fs <- res$fit.stats[, m]
    out <- c(paste0('"ctl":', s(full$ctl)), paste0('"ctl_errors":', sv(full$errs)),
      paste0('"sigma2":', f(res$sigma2)), paste0('"beta":', f(c(res$beta))), paste0('"se":', f(res$se)),
      paste0('"zval":', f(res$zval)), paste0('"pval":', f(res$pval)), paste0('"ci":', f(c(res$ci.lb, res$ci.ub))),
      paste0('"fitstats":', f(fs)), paste0('"parms":', res$parms), paste0('"warnings":', sv(full$w)))
    for (d in c("residual", "contain")) {
      t <- ladder(dat, m, test="t", dfs=d)
      out <- c(out, if (inherits(t$v, "almerr")) paste0('"t_', d, '":{"error":', s(t$v), '}') else
        paste0('"t_', d, '":{"ddf":', f(t$v$ddf), ',"tval":', f(t$v$zval), ',"pval":', f(t$v$pval), ',"ci":', f(c(t$v$ci.lb, t$v$ci.ub)), '}'))
    }
    for (j in 1:2) {
      if (!ci) { piece <- '"skipped":"confint not run for k > 300 (webR time); limits checked by the verification run"' } else {
      piece <- cival(res, j)
      # Where confint fails or gives NA with the tight control, also record it with metafor's default control.
      if (!grepl('"ci":', piece, fixed=TRUE) || grepl('"ci":\\[[^]]*null', piece)) {
        d0 <- ladder(dat, m)
        if (full$ctl == "tight") { d0 <- catch(rma.mv(yi, vi, random=~1|study/es_id, data=dat, method=m, sparse=nrow(dat) > 300)) }
        piece <- paste0(piece, ',"default":{', if (inherits(d0$v, "almerr")) paste0('"error":', s(d0$v)) else cival(d0$v, j), '}')
      } }
      fix <- if (j == 1) c(0, NA) else c(NA, 0)
      r0 <- ladder(dat, m, sigma2=fix)
      lrt <- if (inherits(r0$v, "almerr")) paste0('"lrt_error":', s(r0$v)) else {
        a <- catch(anova(res, r0$v))
        if (inherits(a$v, "almerr")) paste0('"lrt_error":', s(a$v)) else
          paste0('"LRT":', f(a$v$LRT), ',"lrt_pval":', f(a$v$pval), ',"ll0":', f(c(logLik(r0$v))), ',"fitstats0":', f(r0$v$fit.stats[, m]), ',"ctl0":', s(r0$ctl))
      }
      out <- c(out, paste0('"vc', j, '":{', piece, ',', lrt, '}'))
    }
    W <- diag(1/dat$vi); X <- model.matrix(res)
    P <- W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W
    out <- c(out, paste0('"I2":', f(res$sigma2 / (sum(res$sigma2) + (res$k - res$p) / sum(diag(P))))))
    cat("ALMLIK", id, m, paste0("{", paste(out, collapse=","), "}"), "\n")
  }
}
vfy <- function(id, m, study, yi, vi, needs, comp, value) {
  dat <- data.frame(study=study, yi=yi, vi=vi); dat$es_id <- seq_len(nrow(dat))
  full <- ladder(dat, m)
  for (j in needs) {
    d0 <- catch(rma.mv(yi, vi, random=~1|study/es_id, data=dat, method=m, sparse=nrow(dat) > 300))
    cat("ALMVFY", id, m, paste0('{"type":"default_ci","comp":', j, ',', if (inherits(d0$v, "almerr")) paste0('"error":', s(d0$v)) else cival(d0$v, j), '}'), "\n")
  }
  for (i in seq_along(comp)) {
    fix <- c(NA, NA); fix[comp[i]] <- value[i]
    r <- ladder(dat, m, sigma2=fix)
    cat("ALMVFY", id, m, paste0('{"type":"stat","comp":', comp[i], ',"value":', f(value[i]), ',', if (inherits(r$v, "almerr")) paste0('"error":', s(r$v)) else
      paste0('"stat":', f(-2 * (c(logLik(r$v)) - c(logLik(full$v)))), ',"ctl":', s(r$ctl)), '}'), "\n")
  }
}
`;
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
const str = (a) => 'c(' + a.map((v) => JSON.stringify(v)).join(',') + ')';
function program() {
  const only = list('only'), skip = list('skip');
  const body = cases().filter((c) => (!only.length || only.includes(c.id)) && !skip.includes(c.id))
    .map((c) => `one("${c.id}", ${str(c.rows.map((r) => r.cluster))}, ${num(c.rows.map((r) => r.y))}, ${num(c.rows.map((r) => r.v))}${c.rows.length > 300 ? ', ci=FALSE' : ''})`);
  return HEAD + body.join('\n') + '\ncat("ALMEND\\n")\n';
}
if (process.argv.includes('--print-r')) { fs.writeSync(1, program()); process.exit(0); }
const texts = list('from').map((f) => fs.readFileSync(f, 'utf8'));
const mainLines = (t) => [...t.matchAll(/^ALMLIK (\S+) (\S+) (.*?)\s*$/gm)].map((m) => ({ id: m[1], method: m[2], ...JSON.parse(m[3]) }));
const bad = (v) => v.skipped ? false : !v.ci || v.ci.includes(null) || v.lb_sign !== '' || v.ub_sign !== '';
if (process.argv.includes('--print-verify')) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  require('../../../multilevel-ma/plus-engine.js');
  const L = require('../../../multilevel-ma/likelihood-panel.js');
  const byId = new Map(cases().map((c) => [c.id, c])), out = [HEAD];
  for (const c of texts.flatMap(mainLines)) {
    if (c.error) continue;
    const rows = byId.get(c.id).rows, needs = [1, 2].filter((j) => bad(c['vc' + j]));
    let a; try { a = L.fit(rows, { method: c.method }); } catch { a = null; }
    const lim = a ? [[1, a.between.lower], [1, a.between.upper], [2, a.within.lower], [2, a.within.upper]].filter(([, x]) => x > 0) : [];
    out.push(`vfy("${c.id}", "${c.method}", ${str(rows.map((r) => r.cluster))}, ${num(rows.map((r) => r.y))}, ${num(rows.map((r) => r.v))}, c(${needs.join(',')}), c(${lim.map((x) => x[0]).join(',')}), ${lim.length ? num(lim.map((x) => x[1])) : 'numeric(0)'})`);
  }
  // R's own chi-square(1) and normal tails, for the unit test of the panel's pchisq1Upper / erfc.
  out.push('cat("ALMCHISQ", sprintf("%.17g", pchisq(c(1e-10, 0.5, 3.841458820694124, 20, 100), 1, lower.tail = FALSE)), "\\n")',
    'cat("ALMPNORM", sprintf("%.17g", 2 * pnorm(-c(1, 4, 9))), "\\n")');
  fs.writeSync(1, out.join('\n') + '\ncat("ALMEND\\n")\n'); process.exit(0);
}
if (!texts.length || !texts.every((t) => /^ALMEND$/m.test(t))) throw Error('Give --from=out.txt[,more.txt]; each output must be complete (ALMEND line).');
const text = texts.join('\n'), ver = text.match(/ALMVER (\S+) (\S+)/), last = new Map();
for (const line of text.split('\n')) { const m = line.match(/^ALMLIK (\S+) (\S+) (.*?)\s*$/); if (m) last.set(m[1] + ' ' + m[2], { id: m[1], method: m[2], ...JSON.parse(m[3]) }); }
for (const line of text.split('\n')) {
  const m = line.match(/^ALMVFY (\S+) (\S+) (.*?)\s*$/); if (!m) continue;
  const c = last.get(m[1] + ' ' + m[2]), v = JSON.parse(m[3]);
  if (!c) throw Error('verification line without a fit: ' + m[1] + ' ' + m[2]);
  (c.verify ||= []).push(v);
}
const tails = (tag) => { const m = text.match(new RegExp('^' + tag + ' (.*?)\\s*$', 'm')); return m ? m[1].split(/\s+/).map(Number) : null; };
const all = cases(), want = all.length * 2;
if (last.size !== want) throw Error(`Expected ${want} fits, got ${last.size}.`);
if (!tails('ALMCHISQ') || !tails('ALMPNORM')) throw Error('Include a verification output (ALMCHISQ / ALMPNORM lines).');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
// The program without --only/--skip: the md5 of what all the runs together executed.
process.argv = process.argv.filter((a) => !/^--(only|skip)=/.test(a));
const fixture = {
  provenance: { generator: 'hub/shared/tests/_multilevel_lik_gen.mjs', cases: 'hub/shared/tests/_multilevel_lik_cases.mjs', R: ver[1], metafor: ver[2],
    ...(arg('note') ? { note: arg('note') } : {}),
    sources: Object.fromEntries(Object.entries(sources).map(([k, p]) => [k, { path: p, md5: md5(read(p)) }])), script_md5: md5(program()),
    model: 'rma.mv(yi, vi, random = ~ 1 | study/es_id, method = "REML" | "ML"), sparse = TRUE when k > 300 (computation only)',
    control: 'rma.mv control = list(rel.tol = 1e-12, iter.max = 10000, eval.max = 20000), else metafor default, else optimizer BFGS reltol 1e-12 (per case: ctl); confint control = list(tol = 1e-12, maxiter = 10000); vc.max = 1e8 * max(1, sigma2) re-run where ub.sign is ">"' },
  tails: { pchisq1_upper: { x: [1e-10, 0.5, 3.841458820694124, 20, 100], p: tails('ALMCHISQ') }, two_pnorm_neg: { z: [1, 4, 9], p: tails('ALMPNORM') } },
  cases: [...last.values()] };
fs.writeFileSync(path.join(here, 'fixtures/multilevel-likelihood-reference.json'), JSON.stringify(fixture) + '\n');
console.log('fits', fixture.cases.length, 'errors', fixture.cases.filter((c) => c.error).length);
