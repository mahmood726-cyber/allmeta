// Generates hub/shared/tests/fixtures/pubbias-schwarzer-macaskill-reference.json: meta::metabias(method.bias =
// "Schwarzer" | "Macaskill") on metabin(event.e, n.e, event.c, n.c, sm = "OR") for every 2x2 dataset in metadat
// (and each yusuf1985 table with at least 10 studies). The R program writes the counts it used, so the app is
// tested on exactly R's data.
//   node _pubbias_extra_gen.mjs --print-r       prints the R program (Rscript or webR)
//   node _pubbias_extra_gen.mjs --from=out.txt  builds the fixture from its output
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const R = String.raw`suppressMessages({library(meta); library(metadat)})
f <- function(v) sprintf("%.17g", v)
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("meta")), as.character(packageVersion("metafor")), "\n")
one <- function(id, e1, n1, e2, n2) {
  cat("ALMDATA", id, paste(e1, collapse = ","), paste(n1, collapse = ","), paste(e2, collapse = ","), paste(n2, collapse = ","), "\n")
  m <- metabin(e1, n1, e2, n2, sm = "OR")
  for (b in c("Schwarzer", "Macaskill")) {
    r <- try(suppressWarnings(metabias(m, method.bias = b)), silent = TRUE)
    if (inherits(r, "try-error")) cat("ALMRES", id, b, "ERR", gsub("[\r\n]+", " ", as.character(r)), "\n")
    else if (is.null(r$statistic)) cat("ALMRES", id, b, "KMIN", r$k, "\n")
    else cat("ALMRES", id, b, paste0('{"k":', sum(!is.na(m$TE)), ',"statistic":', f(r$statistic), ',"p":', f(r$p.value),
      ',"estimate":', f(r$estimate[1]), ',"se":', f(r$estimate[2]), if (!is.null(r$df)) paste0(',"df":', r$df) else "", '}'), "\n")
  }
}
std <- function(x) {
  if (all(c("ai", "n1i", "ci", "n2i") %in% names(x))) list(x$ai, x$n1i, x$ci, x$n2i)
  else if (all(c("ai", "bi", "ci", "di") %in% names(x))) list(x$ai, x$ai + x$bi, x$ci, x$ci + x$di)
  else if (all(c("tpos", "tneg", "cpos", "cneg") %in% names(x))) list(x$tpos, x$tpos + x$tneg, x$cpos, x$cpos + x$cneg)
  else NULL
}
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
const text = arg('from') ? fs.readFileSync(arg('from'), 'utf8') : execFileSync('Rscript', ['-e', R], { encoding: 'utf8' });
if (!/^ALMEND$/m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+)/), datasets = new Map();
for (const line of text.split('\n')) {
  let m = line.match(/^ALMDATA (\S+) (\S+) (\S+) (\S+) (\S+)/);
  if (m) { datasets.set(m[1], { id: m[1], e1: m[2].split(',').map(Number), n1: m[3].split(',').map(Number), e2: m[4].split(',').map(Number), n2: m[5].split(',').map(Number), tests: {} }); continue; }
  m = line.match(/^ALMRES (\S+) (\S+) (.*?)\s*$/);
  if (!m) continue;
  const d = datasets.get(m[1]);
  d.tests[m[2]] = m[3].startsWith('ERR') ? { error: m[3].slice(4).trim() } : m[3].startsWith('KMIN') ? { kmin: Number(m[3].slice(5)) } : JSON.parse(m[3]);
}
const out = { provenance: { generator: 'hub/shared/tests/_pubbias_extra_gen.mjs', R: ver[1], meta: ver[2], metafor: ver[3],
  script_md5: crypto.createHash('md5').update(R).digest('hex'), call: 'metabias(metabin(e1, n1, e2, n2, sm = "OR"), method.bias = ...)' },
  datasets: [...datasets.values()] };
fs.writeFileSync(path.join(here, 'fixtures/pubbias-schwarzer-macaskill-reference.json'), JSON.stringify(out, null, 1) + '\n');
console.log('datasets', out.datasets.length);
