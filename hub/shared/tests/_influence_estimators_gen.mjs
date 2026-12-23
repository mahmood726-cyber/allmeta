// Generates hub/shared/tests/fixtures/influence-estimators-reference.json: metafor::influence() and
// leave1out() for an intercept-only rma(yi, vi, method = M) under every tau^2 estimator of the influence
// app's "Influence under any tau^2 estimator" panel (influence/estimator-panel.js), over the pinned R
// corpus limit-ma/validate/corpus/corpus.json (datasets with k >= 3, as the page requires).
//   node _influence_estimators_gen.mjs --print-r [--only=id,..] [--kmax=N]   prints the R program
//   node _influence_estimators_gen.mjs --from=a.txt,b.txt                    builds the fixture from R output
//   node _influence_estimators_gen.mjs --report --from=a.txt,...             compares the panel module with
//                                                                            ALL of that R output (not just the fixture);
//                                                                            add --partial for an incomplete set of runs
// Iterative estimators run to a tight convergence (threshold = tol = 1e-12, maxiter = 10000); tau2.max is raised
// to 1e8 so Paule-Mandel is not stopped by metafor's default search ceiling of 100 (two corpus datasets exceed it).
// The R program writes every number with sprintf("%.17g"). To keep the fixture small it stores the full-data
// fit for every dataset and estimator, and the per-study columns for datasets with k <= FIXTURE_KMAX.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
export const METHODS = ['EE', 'DL', 'HE', 'HS', 'SJ', 'ML', 'REML', 'EB', 'PM'];
export const KMAX_R = 200, FIXTURE_KMAX = 8;
export const CONTROL = 'threshold = 1e-12, tol = 1e-12, maxiter = 10000, tau2.max = 1e8';
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
function program(only, kmax) {
  const out = [`suppressMessages(library(metafor))
f <- function(v) { if (is.null(v)) v <- 0; ifelse(is.finite(v), sprintf("%.17g", v), "null") }
a <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("metafor")), "\\n")
one <- function(id, yi, vi) for (m in c(${METHODS.map((m) => `"${m}"`).join(',')})) {
  used <- "tight"
  x <- try(rma(yi, vi, method = m, control = list(${CONTROL})), silent = TRUE)
  if (inherits(x, "try-error")) { tight <- gsub("[\\r\\n]+", " ", as.character(x)); used <- "default"; x <- try(rma(yi, vi, method = m), silent = TRUE) }
  if (inherits(x, "try-error")) { cat("ALMINF", id, m, "ERR", tight, "|", gsub("[\\r\\n]+", " ", as.character(x)), "\\n"); next }
  r <- try({
    i <- influence(x); l <- leave1out(x)
    # A deletion refit can stop under the tight control when tau^2 is large: the absolute threshold 1e-12 is below
    # the floating-point resolution of tau^2 near 1e4. influence()/leave1out() then give NA for that study. Those
    # rows are filled from the same model with metafor's default control and listed under "filled".
    na <- which(is.na(i$inf$rstudent) | is.na(l$estimate))
    if (length(na)) {
      x2 <- rma(yi, vi, method = m); i2 <- influence(x2); l2 <- leave1out(x2)
      for (cc in c("rstudent", "dffits", "cook.d", "cov.r", "tau2.del", "QE.del", "inf")) i$inf[[cc]][na] <- i2$inf[[cc]][na]
      i$dfbs$intrcpt[na] <- i2$dfbs$intrcpt[na]
      for (cc in intersect(names(l), c("estimate", "se", "zval", "pval", "ci.lb", "ci.ub", "Q", "Qp", "tau2", "I2", "H2"))) l[[cc]][na] <- l2[[cc]][na]
    }
    paste0('{"control":"', used, '"', if (used == "default") paste0(',"tight_error":', deparse(tight)) else "", if (length(na)) paste0(',"filled":[', paste(na, collapse = ","), ']') else "",
      ',"full":{"estimate":', f(x$beta), ',"se":', f(x$se), ',"zval":', f(x$zval), ',"pval":', f(x$pval), ',"ci_lb":', f(x$ci.lb), ',"ci_ub":', f(x$ci.ub),
      ',"tau2":', f(x$tau2), ',"QE":', f(x$QE), ',"QEp":', f(x$QEp), ',"I2":', f(x$I2), ',"H2":', f(x$H2), '}',
      ',"rstudent":', a(i$inf$rstudent), ',"dffits":', a(i$inf$dffits), ',"cook_d":', a(i$inf$cook.d), ',"cov_r":', a(i$inf$cov.r),
      ',"tau2_del":', a(i$inf$tau2.del), ',"QE_del":', a(i$inf$QE.del), ',"hat":', a(i$inf$hat), ',"weight":', a(i$inf$weight),
      ',"dfbetas":', a(i$dfbs$intrcpt), ',"inf":[', paste(ifelse(i$inf$inf == "*", 1, 0), collapse = ","), ']',
      ',"l1o_estimate":', a(l$estimate), ',"l1o_se":', a(l$se), ',"l1o_zval":', a(l$zval), ',"l1o_pval":', a(l$pval),
      ',"l1o_ci_lb":', a(l$ci.lb), ',"l1o_ci_ub":', a(l$ci.ub), ',"l1o_Q":', a(l$Q), ',"l1o_Qp":', a(l$Qp),
      ',"l1o_tau2":', a(if (is.null(l$tau2)) rep(0, x$k) else l$tau2), ',"l1o_I2":', a(l$I2), ',"l1o_H2":', a(l$H2), '}')
  }, silent = TRUE)
  if (inherits(r, "try-error")) cat("ALMINF", id, m, "ERR", gsub("[\\r\\n]+", " ", as.character(r)), "\\n")
  else cat("ALMINF", id, m, r, "\\n")
}`];
  corpus.filter((d) => d.te.length >= 3 && d.te.length <= kmax && (!only.length || only.includes(d.id)))
    .forEach((d) => out.push(`one("${d.id}", ${num(d.te)}, ${num(d.se.map((s) => s * s))})`));
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const fullProgram = () => program([], KMAX_R);
export function parseOutput(texts) {
  if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
  const text = texts.join('\n'), ver = text.match(/ALMVER (\S+) (\S+)/), last = new Map();
  for (const line of text.split('\n')) { const m = line.match(/^ALMINF (\S+) (\S+) (.*?)\s*$/); if (m) last.set(m[1] + ' ' + m[2], m); }
  const cases = [], refusals = [];
  for (const m of last.values()) {
    if (m[3].startsWith('ERR')) refusals.push({ id: m[1], method: m[2], error: m[3].slice(4).trim() });
    else cases.push({ id: m[1], method: m[2], ...JSON.parse(m[3]) });
  }
  return { R: ver[1], metafor: ver[2], cases, refusals };
}
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.argv.includes('--print-r')) {
  process.stdout.write(program(arg('only').split(',').filter(Boolean), Number(arg('kmax')) || KMAX_R)); process.exit(0);
}
if (isMain) {
  const texts = arg('from') ? arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8')) : [execFileSync('Rscript', ['-e', fullProgram()], { encoding: 'utf8', maxBuffer: 1 << 30 })];
  const R = parseOutput(texts);
  const eligible = corpus.filter((d) => d.te.length >= 3 && d.te.length <= KMAX_R);
  if (!process.argv.includes('--partial') && R.cases.length + R.refusals.length !== eligible.length * METHODS.length) throw Error('Expected ' + eligible.length * METHODS.length + ' fits, got ' + (R.cases.length + R.refusals.length) + '.');
  if (process.argv.includes('--report')) {
    const require = createRequire(import.meta.url);
    globalThis.AlmMaCore = require('../../../shared/ma-core.js');
    globalThis.AlmInfluenceExtra = require('../../../influence/influence-extra.js');
    const E = require('../../../influence/estimator-panel.js');
    const byId = new Map(corpus.map((d) => [d.id, d]));
    const keys = ['rstudent', 'dffits', 'cook_d', 'cov_r', 'tau2_del', 'QE_del', 'hat', 'weight', 'dfbetas', 'l1o_estimate', 'l1o_se', 'l1o_zval', 'l1o_pval', 'l1o_ci_lb', 'l1o_ci_ub', 'l1o_Q', 'l1o_Qp', 'l1o_tau2', 'l1o_I2', 'l1o_H2'];
    const worst = {}, infMismatch = [], naMismatch = [];
    let values = 0, studies = 0;
    for (const c of R.cases) {
      const d = byId.get(c.id), r = E.fit(d.te.map((te, i) => ({ te, se: d.se[i], label: String(i + 1) })), { method: c.method });
      const cols = E.columns(r);
      for (const [k, v] of Object.entries(c.full)) { const x = r.full[k]; if (v === null) continue; const ad = Math.abs(x - v), rd = ad / Math.max(1, Math.abs(v)); const w = worst[c.method + ' full'] ||= { rd: 0 }; if (!(rd <= w.rd)) Object.assign(w, { rd, ad, id: c.id, key: k, app: x, R: v }); values++; }
      for (const k of keys) c[k].forEach((v, i) => {
        const x = cols[k][i];
        if (v === null || !Number.isFinite(x)) { if ((v === null) !== !Number.isFinite(x)) naMismatch.push(`${c.id} ${c.method} ${k}[${i}] app ${x} R ${v}`); return; }
        const ad = Math.abs(x - v), rd = ad / Math.max(1, Math.abs(v)), w = worst[c.method] ||= { rd: 0 };
        if (!(rd <= w.rd)) Object.assign(w, { rd, ad, id: c.id, key: k + '[' + i + ']', app: x, R: v }); values++;
      });
      c.inf.forEach((v, i) => { if (v !== (cols.inf[i] ? 1 : 0)) infMismatch.push(`${c.id} ${c.method} study ${i + 1}: R ${v} app ${cols.inf[i]}`); });
      studies += c.hat.length;
    }
    console.log(JSON.stringify({ cases: R.cases.length, refusals: R.refusals, studies, values, worst, infMismatch, naMismatch,
      fallback: R.cases.filter((c) => c.control !== 'tight').map((c) => ({ id: c.id, method: c.method, tight_error: c.tight_error })),
      filled: R.cases.filter((c) => c.filled).map((c) => ({ id: c.id, method: c.method, filled: c.filled })) }, null, 1));
    process.exit(0);
  }
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const small = new Set(corpus.filter((d) => d.te.length >= 3 && d.te.length <= FIXTURE_KMAX).map((d) => d.id));
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_influence_estimators_gen.mjs', R: R.R, metafor: R.metafor,
      corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(fullProgram()),
      methods: METHODS, kmax_R: KMAX_R, fixture_kmax: FIXTURE_KMAX, control: CONTROL + '; metafor defaults where the tight fit stops',
      note: 'full-data fit stored for every dataset with 3 <= k <= kmax_R; per-study influence()/leave1out() columns only for k <= fixture_kmax (size) and for cases with filled rows. '
        + 'The --report mode compares the panel with every per-study value of the R output.',
      runs: 'four webR chunks over the corpus, then dat.maire2019::001 re-run after the "filled" branch was added (the earlier chunks are otherwise the same program; their output has no NA rows elsewhere)' },
    cases: R.cases.map((c) => small.has(c.id) || c.filled ? c : { id: c.id, method: c.method, control: c.control, ...(c.tight_error ? { tight_error: c.tight_error } : {}), full: c.full }),
    refusals: R.refusals };
  // One case per line, so a regenerated fixture diffs by dataset and estimator.
  const json = JSON.stringify({ ...fixture, cases: [], refusals: [] }).replace('"cases":[],"refusals":[]',
    '"cases":[\n' + fixture.cases.map((c) => JSON.stringify(c)).join(',\n') + '\n],"refusals":' + JSON.stringify(fixture.refusals));
  JSON.parse(json);
  fs.writeFileSync(path.join(here, 'fixtures/influence-estimators-reference.json'), json + '\n');
  console.log('cases', R.cases.length, 'refusals', R.refusals.length);
}
