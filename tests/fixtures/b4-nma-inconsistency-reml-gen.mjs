// [B4] nma-inconsistency REML / ML tau2: builds the R reference script.
//   node tests/fixtures/b4-nma-inconsistency-reml-gen.mjs        -> writes b4-nma-inconsistency-reml-reference.R
//   Rscript tests/fixtures/b4-nma-inconsistency-reml-reference.R > out.txt   (or the webR runner)
//   node tests/fixtures/b4-nma-inconsistency-reml-gen.mjs --from=out.txt     -> writes ...-reml-reference.json
// Networks: every accepted network of the page's validation corpus (validate/corpus/corpus.json) and
// 40 simulated networks (seeded; 3-6 treatments, heterogeneity from none to large, some three- and
// four-arm studies). The page's REML/ML tau2 is embedded so that R can evaluate metafor's (restricted)
// log-likelihood at it as well as at metafor's own maximum.
import { readFileSync, writeFileSync } from 'node:fs';
import { harness } from '../../nma-inconsistency/tests/numerics-harness.mjs';

const root = new URL('../../', import.meta.url);
const here = new URL('./', import.meta.url);
const arg = k => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('=');

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function simulate(seed) {
  const rnd = mulberry32(seed), norm = () => { let u = 0, v = 0; while (u === 0) u = rnd(); v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const nT = 3 + Math.floor(rnd() * 4), T = Array.from({ length: nT }, (_, i) => `T${i + 1}`);
  const d = T.map((_, i) => i === 0 ? 0 : norm() * 0.5);
  const tau = [0, 0.05, 0.15, 0.3, 0.6][seed % 5];
  const scale = [0.05, 0.2, 1][Math.floor(rnd() * 3)];
  const designs = [];
  for (let i = 1; i < nT; i++) designs.push([T[Math.floor(rnd() * i)], T[i]]);   // spanning tree: connected
  const nS = 6 + Math.floor(rnd() * 12);
  while (designs.length < nS) {
    const k = rnd() < 0.15 ? (rnd() < 0.3 && nT >= 4 ? 4 : 3) : 2;
    const pick = [...T].sort(() => rnd() - 0.5).slice(0, k);
    designs.push(pick);
  }
  const rows = [];
  designs.forEach((arms, s) => {
    const m = {}, v = {};
    for (const a of arms) { v[a] = scale * (0.02 + rnd() * 0.3); m[a] = d[T.indexOf(a)] + tau / Math.SQRT2 * norm() + Math.sqrt(v[a]) * norm(); }
    for (let i = 0; i < arms.length; i++) for (let j = i + 1; j < arms.length; j++) {
      const A = arms[j], B = arms[i];
      rows.push({ A, B, te: +(m[A] - m[B]).toFixed(12), se: +Math.sqrt(v[A] + v[B]).toFixed(12), study: `S${s + 1}` });
    }
  });
  return rows;
}

function networks() {
  const out = [];
  const corpus = JSON.parse(readFileSync(new URL('nma-inconsistency/validate/corpus/corpus.json', root), 'utf8'));
  const seen = new Set();
  for (const x of corpus) {
    if (typeof x.text !== 'string') continue;
    const k = x.key.replace(/::(FE|DL|PM)$/, '');
    if (seen.has(k)) continue; seen.add(k);
    const { c } = harness(); const rows = c.parse(x.text);
    if (c.inputIssue(rows)) continue;
    try { c.fitNMA(rows, undefined, 0); } catch (_) { continue; }
    out.push({ name: k, rows: rows.map(r => ({ A: r.A, B: r.B, te: r.te, se: r.se, study: String(r.study) })) });
  }
  for (let seed = 1; seed <= 40; seed++) out.push({ name: `sim${seed}`, rows: simulate(seed) });
  return out;
}

// Quoted CSV, as the validation corpus (study labels can contain commas).
export const csv = (rows, s = 1) => rows.map(r => [r.A, r.B, r.te * s, r.se * s, r.study].map(x => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\n');
export function appFit(rows, model, scale = 1) {
  const { c, elements } = harness();
  elements.get('f-model').value = model;
  c.__almIncoLoad(csv(rows, scale));
  return c._almLastInco();
}

const from = arg('from');
if (!from) {
  const only = arg('only') ? arg('only').split('|') : null;
  const [pi, pn] = (arg('part') || '1/1').split('/').map(Number);
  const nets = networks().filter((n, i) => (!only || only.includes(n.name)) && i % pn === pi - 1);
  for (const n of nets) {
    n.app = {};
    for (const m of ['REML', 'ML']) { const f = appFit(n.rows, m); if (!f || !(f.tau2 >= 0)) throw Error(`${n.name} ${m}: page refused: ${f && f.reason}`); n.app[m] = f.tau2; }
    n.multi = new Set(n.rows.map(r => r.study)).size < n.rows.length;
  }
  const { c } = harness();
  const R = c.AlmIncoPlusCore.R_SOURCE;
  const q = x => JSON.stringify(String(x)), num = x => Number(x).toPrecision(17);
  const rNets = ns => 'nets <- list(\n' + ns.map(n => `  list(name = ${q(n.name)}, multi = ${n.multi ? 'TRUE' : 'FALSE'}, app = list(REML = ${num(n.app.REML)}, ML = ${num(n.app.ML)}),
    rows = data.frame(A = c(${n.rows.map(r => q(r.A)).join(', ')}), B = c(${n.rows.map(r => q(r.B)).join(', ')}),
      te = c(${n.rows.map(r => num(r.te)).join(', ')}), se = c(${n.rows.map(r => num(r.se)).join(', ')}),
      study = c(${n.rows.map(r => q(r.study)).join(', ')}), stringsAsFactors = FALSE))`).join(',\n') + ')';
  const rcode = `# [B4] nma-inconsistency REML / ML tau2: R reference (generated by b4-nma-inconsistency-reml-gen.mjs).
# For each network and method (REML, ML):
#  - tau2: metafor rma.mv on each study's basic contrasts with the exact within-study covariance and a
#    shared tau2 (rho = 1/2), via lik_tau2(), the code of the page's exported R script;
#  - ll_R, ll_app: metafor's (restricted) log-likelihood at its own tau2 and at the page's tau2
#    (rma.mv with sigma2 fixed), so the test can check the page is at the maximum;
#  - tau2_netmeta: netmeta(method.tau = method)$tau^2 (equal to tau2 when no study is multi-arm);
#  - splits, global: netsplit(Back-calculation) and decomp.design at tau.preset = sqrt(page tau2), via the
#    exported script's fit(); splits_R, global_R: the same at metafor's tau2.
suppressPackageStartupMessages({ library(netmeta); library(metafor) })
# minimal JSON writer (no jsonlite dependency, so it also runs under webR)
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (!is.null(names(x)) && length(x)) return(paste0("{", paste(sprintf("%s:%s", sapply(names(x), js1), sapply(x, js)), collapse = ","), "}"))
    if (!length(x)) return(if (is.null(names(x))) "{}" else "{}")
    return(paste0("[", paste(sapply(x, js), collapse = ","), "]"))
  }
  if (length(x) == 1) return(js1(x))
  paste0("[", paste(sapply(x, js1), collapse = ","), "]")
}
js1 <- function(v) {
  if (is.character(v)) return(paste0('"', gsub('"', '\\\\"', gsub("\\\\", "\\\\\\\\", v, fixed = TRUE), fixed = TRUE), '"'))
  if (is.logical(v)) return(if (is.na(v)) "null" else if (v) "true" else "false")
  if (!is.finite(v)) return("null")
  sprintf("%.17g", v)
}
cat("VERSIONS", R.version.string, "netmeta", as.character(packageVersion("netmeta")), "metafor", as.character(packageVersion("metafor")), "\\n")
${R.R_PM}${R.R_LIK}
${R.R_FIT_MA.replace('fit <- function(d, model) {', 'fit_ma <- function(d, model) {')}
${R.R_FIT.replace('fit <- function(d, model) {', 'fit_two <- function(d, model) {')}
${R.R_LIK.replace('lik_tau2 <- function(d, method) {', 'lik_model <- function(d, method, sigma2 = NA) {').replace('if (length(y) - ncol(X) <= 0) return(0)', 'if (length(y) - ncol(X) <= 0) return(NULL)').replace('method = method, control', 'method = method, sigma2 = sigma2 / u^2, control').replace('u^2 * m$tau2', 'm')}
one <- function(net, method) {
  d <- as.data.frame(net$rows, stringsAsFactors = FALSE)
  t2 <- lik_tau2(d, method)
  mR <- lik_model(d, method); mA <- lik_model(d, method, net$app[[method]])
  nm <- tryCatch({ tr <- sort(unique(c(d$A, d$B)), method = "radix")
    netmeta(TE = d$te, seTE = d$se, treat1 = d$A, treat2 = d$B, studlab = d$study, sm = "MD", reference.group = tr[1],
            common = TRUE, random = TRUE, method.tau = method, warn = FALSE)$tau^2 }, error = function(e) NA_real_)
  # the exported script's fit(), with tau from lik_tau2 (model = method)
  f <- if (net$multi) fit_ma(d, method) else fit_two(d, method)
  # The same fit() at the page's tau2 (lik_tau2 replaced by it): netsplit and decomp.design at that tau,
  # so splits and the global test are compared at one tau2 (metafor stops within ~1e-5 of its maximum).
  keep <- lik_tau2; assign("lik_tau2", function(d, method) net$app[[method]], envir = globalenv())
  fa <- tryCatch(if (net$multi) fit_ma(d, method) else fit_two(d, method), finally = assign("lik_tau2", keep, envir = globalenv()))
  list(name = net$name, method = method, multi = net$multi, tau2 = t2, tau2_fit = f$tau2, tau2_netmeta = nm,
       ll_R = if (is.null(mR)) NA_real_ else as.numeric(logLik(mR)), ll_app = if (is.null(mA)) NA_real_ else as.numeric(logLik(mA)),
       app = net$app[[method]], tau2_at_app = fa$tau2, splits = fa$splits, global = fa$global, splits_R = f$splits, global_R = f$global)
}
${rNets(nets)}
#--CHUNK--
run_net <- function(i) for (method in c("REML", "ML")) {
  n <- nets[[i]]
  r <- tryCatch(one(n, method), error = function(e) list(name = n$name, method = method, error = conditionMessage(e)))
  cat("RESULT", js(r), "\\n")
}
${nets.map((_, i) => "run_net(" + (i + 1) + ")").join("\n#--CHUNK--\n")}
`;
  writeFileSync(arg('out') || new URL('b4-nma-inconsistency-reml-reference.R', here), rcode);
  console.log('wrote R script for', nets.length, 'networks');
}
else {
  const nets = networks(), byName = Object.fromEntries(nets.map(n => [n.name, n]));
  const text = from.split(',').map(f => readFileSync(f, 'utf8')).join('\n');
  const versions = (text.match(/^VERSIONS (.*)$/m) || [])[1];
  const byKey = new Map();
  for (const l of text.split('\n')) if (l.startsWith('RESULT ')) {
    const c = JSON.parse(l.slice(7)), k = c.name + ' ' + c.method;
    if (!byKey.has(k) || !c.error) byKey.set(k, c);   // a later file's fit replaces an earlier one
  }
  const cases = [...byKey.values()];
  const out = { meta: { generated: 'tests/fixtures/b4-nma-inconsistency-reml-gen.mjs', R: versions,
    note: 'tau2 = metafor rma.mv exact-likelihood REML/ML (lik_tau2 of the exported script); ll_R / ll_app = metafor (restricted) logLik at its tau2 / the page tau2; tau2_netmeta = netmeta(method.tau); splits/global = netsplit + decomp.design at tau.preset = sqrt(page tau2); splits_R/global_R = the same at metafor tau2' },
    networks: Object.fromEntries(nets.map(n => [n.name, n.rows])), cases };
  writeFileSync(new URL('b4-nma-inconsistency-reml-reference.json', here), JSON.stringify(out, null, 1) + '\n');
  console.log('cases', cases.length, 'errors', cases.filter(c => c.error).length);
}
