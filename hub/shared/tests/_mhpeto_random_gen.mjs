// Generates hub/shared/tests/fixtures/mh-peto-random-reference.json: the random-effects part of
// meta::metabin(e1, n1, e2, n2, sm, method = "MH", method.tau = m, method.random.ci = ci, prediction = TRUE)
// for every 2x2 dataset in metadat (yusuf1985 split by table, tables with >= 10 studies), sm OR / RR / RD,
// tau^2 estimators DL, REML, PM, ML, HS, SJ, HE, EB and CI "classic" / "HK". Per-study TE and seTE are stored
// too, so the study-level conventions (zero-cell correction, excluded tables) are checked as well.
//   node _mhpeto_random_gen.mjs --print-r       prints the R program (Rscript or webR)
//   node _mhpeto_random_gen.mjs --from=out.txt  builds the fixture from its output
// Iterative tau^2 estimators run with control threshold/tol 1e-12 (metafor's default stops at 1e-5).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const R = String.raw`suppressMessages({library(meta); library(metadat)})
f <- function(v) if (length(v) == 0 || is.na(v)) "null" else sprintf("%.17g", v)
fv <- function(v) paste0("[", paste(vapply(v, f, ""), collapse = ","), "]")
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("meta")), as.character(packageVersion("metafor")), "\n")
one <- function(id, e1, n1, e2, n2) {
  cat("ALMDATA", id, paste(e1, collapse = ","), paste(n1, collapse = ","), paste(e2, collapse = ","), paste(n2, collapse = ","), "\n")
  for (sm in c("OR", "RR", "RD")) {
    m0 <- suppressWarnings(metabin(e1, n1, e2, n2, sm = sm, method = "MH"))
    cat("ALMSTUDY", id, sm, paste0('{"TE":', fv(m0$TE), ',"seTE":', fv(m0$seTE), '}'), "\n")
    for (mt in c("DL", "REML", "PM", "ML", "HS", "SJ", "HE", "EB")) for (ci in c("classic", "HK")) {
      r <- try(suppressWarnings(metabin(e1, n1, e2, n2, sm = sm, method = "MH", method.tau = mt, method.random.ci = ci,
        prediction = TRUE, control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000))), silent = TRUE)
      if (inherits(r, "try-error")) { cat("ALMFIT", id, sm, mt, ci, "ERR", gsub("[\r\n]+", " ", as.character(r)), "\n"); next }
      cat("ALMFIT", id, sm, mt, ci, paste0('{"k":', r$k, ',"tau2":', f(r$tau2), ',"TE":', f(r$TE.random), ',"seTE":', f(r$seTE.random),
        ',"lower":', f(r$lower.random), ',"upper":', f(r$upper.random), ',"pval":', f(r$pval.random),
        ',"lower_predict":', f(r$lower.predict), ',"upper_predict":', f(r$upper.predict), ',"seTE_predict":', f(r$seTE.predict), '}'), "\n")
    }
  }
}
std <- function(x) {
  if (all(c("ai", "n1i", "ci", "n2i") %in% names(x))) list(x$ai, x$n1i, x$ci, x$n2i)
  else if (all(c("ai", "bi", "ci", "di") %in% names(x))) list(x$ai, x$ai + x$bi, x$ci, x$ci + x$di)
  else if (all(c("tpos", "tneg", "cpos", "cneg") %in% names(x))) list(x$tpos, x$tpos + x$tneg, x$cpos, x$cpos + x$cneg)
  else NULL
}
i <- 0
for (d in data(package = "metadat")$results[, "Item"]) {
  x <- try(get(d, envir = asNamespace("metadat")), silent = TRUE)
  if (!is.data.frame(x)) next
  s <- std(x); if (is.null(s)) next
  ok <- stats::complete.cases(as.data.frame(s)); s <- lapply(s, function(v) v[ok])
  if (d == "dat.yusuf1985") {
    tb <- x$table[ok]
    for (t in unique(tb)) if (sum(tb == t) >= 10) one(paste0(d, "::", t), s[[1]][tb == t], s[[2]][tb == t], s[[3]][tb == t], s[[4]][tb == t])
  } else one(d, s[[1]], s[[2]], s[[3]], s[[4]])
}
cat("ALMEND\n")
`;
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv.includes('--print-r')) { process.stdout.write(R); process.exit(0); }
const text = arg('from') ? fs.readFileSync(arg('from'), 'utf8') : execFileSync('Rscript', ['-e', R], { encoding: 'utf8', maxBuffer: 1 << 28 });
if (!/^ALMEND$/m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+)/), ds = new Map();
for (const line of text.split('\n')) {
  let m = line.match(/^ALMDATA (\S+) (\S+) (\S+) (\S+) (\S+)/);
  if (m) { ds.set(m[1], { id: m[1], e1: m[2].split(',').map(Number), n1: m[3].split(',').map(Number), e2: m[4].split(',').map(Number), n2: m[5].split(',').map(Number), studies: {}, fits: [] }); continue; }
  m = line.match(/^ALMSTUDY (\S+) (\S+) (.*?)\s*$/);
  if (m) { ds.get(m[1]).studies[m[2]] = JSON.parse(m[3].replace(/-?\bInf\b/g, 'null')); continue; }
  m = line.match(/^ALMFIT (\S+) (\S+) (\S+) (\S+) (.*?)\s*$/);
  if (m) ds.get(m[1]).fits.push({ sm: m[2], method: m[3], ci: m[4], ...(m[5].startsWith('ERR') ? { error: m[5].slice(4).trim() } : JSON.parse(m[5])) });
}
const out = { provenance: { generator: 'hub/shared/tests/_mhpeto_random_gen.mjs', R: ver[1], meta: ver[2], metafor: ver[3],
  script_md5: crypto.createHash('md5').update(R).digest('hex'), control: 'threshold = 1e-12, tol = 1e-12, maxiter = 10000' }, datasets: [...ds.values()] };
fs.writeFileSync(path.join(here, 'fixtures/mh-peto-random-reference.json'), JSON.stringify(out) + '\n');
console.log('datasets', out.datasets.length, 'fits', out.datasets.reduce((a, d) => a + d.fits.length, 0));
