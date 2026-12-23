// Generates hub/shared/tests/fixtures/copas-orbbound-reference.json: metasens::orbbound() (Copas & Jackson
// bound for outcome reporting bias) on metagen(TE, seTE) for every dataset of the pinned limit-ma R corpus
// (limit-ma/validate/corpus/corpus.json) plus a few edge cases where R refuses.
//   node _copas_orbbound_gen.mjs --print-r          prints the R program (run it with Rscript or webR)
//   node _copas_orbbound_gen.mjs --from=out.txt     builds the fixture from that program's output
//   node _copas_orbbound_gen.mjs                    runs Rscript, then builds the fixture
// tau^2: DL (closed form), REML with metafor's default control (what metagen(TE, seTE) gives, and what the
// copas page reproduces), and REML with a tight control (threshold/tol 1e-12) as the method reference.
// Variants: A = k.suspect c(1,2,3,5,10); B = k.suspect c(4,0,2.5,2.5), tau = 0.15, left = TRUE;
// C = level.ma 0.9, left = FALSE, k.suspect default (1).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
export const FITS = [['DL', 'default'], ['REML', 'default'], ['REML', 'tight']];
export const VARIANTS = {
  A: { k_suspect: [1, 2, 3, 5, 10], level_ma: 0.95 },
  B: { k_suspect: [4, 0, 2.5, 2.5], tau: 0.15, left: true, level_ma: 0.95 },
  C: { level_ma: 0.9, left: false }
};
// Edge cases (not in the corpus): R's refusals and answers at k = 1, 2 and with equal standard errors.
export const EDGE = [
  { id: 'edge::k1', te: [0.2], se: [0.1] },
  { id: 'edge::k2', te: [0.2, 0.45], se: [0.1, 0.2] },
  { id: 'edge::equal-se', te: [0.1, 0.3, 0.2, 0.5, -0.1], se: [0.2, 0.2, 0.2, 0.2, 0.2] }
];
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
const rArgs = (v) => [v.k_suspect ? 'k.suspect = ' + num(v.k_suspect) : '', v.tau !== undefined ? 'tau = ' + v.tau : '',
  v.left !== undefined ? 'left = ' + (v.left ? 'TRUE' : 'FALSE') : ''].filter(Boolean).map((s) => ', ' + s).join('');
function program() {
  const out = [`suppressMessages({library(meta); library(metasens)})
f <- function(v) ifelse(is.finite(v), sprintf("%.17g", v), paste0('"', v, '"'))
vec <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
cl <- function(z) paste0('{"TE":', vec(z$TE), ',"seTE":', f(z$seTE), ',"lower":', vec(z$lower), ',"upper":', vec(z$upper), ',"statistic":', vec(z$statistic), ',"p":', vec(z$p), '}')
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("meta")), as.character(packageVersion("metasens")), as.character(packageVersion("metafor")), "\\n")
one <- function(id, te, se) for (fit in list(c("DL","default"), c("REML","default"), c("REML","tight"))) for (v in c("A","B","C")) {
  w <- character(0)
  r <- try(withCallingHandlers({
    lev <- if (v == "C") 0.9 else 0.95
    x <- if (fit[2] == "tight") metagen(te, se, method.tau = fit[1], level.ma = lev, control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000))
         else metagen(te, se, method.tau = fit[1], level.ma = lev)
    eg <- tryCatch(metabias(x, meth = "linreg", k.min = 3)$estimate[1], error = function(e) NA, warning = function(e) NA)
    o <- switch(v, A = orbbound(x${rArgs(VARIANTS.A)}), B = orbbound(x${rArgs(VARIANTS.B)}), C = orbbound(x${rArgs(VARIANTS.C)}))
    paste0('{"tau2":', f(x$tau2), ',"tau":', f(o$tau), ',"TE_common":', f(x$TE.common), ',"seTE_common":', f(x$seTE.common),
      ',"TE_random":', f(x$TE.random), ',"seTE_random":', f(x$seTE.random), ',"egger":', f(if (is.null(eg)) NA else eg),
      ',"left":', tolower(as.character(o$left)), ',"k_suspect":', vec(o$k.suspect), ',"maxbias":', vec(o$maxbias),
      ',"common":', cl(o$common), ',"random":', cl(o$random), '}')
  }, warning = function(c) { w <<- c(w, conditionMessage(c)); invokeRestart("muffleWarning") }), silent = TRUE)
  wtxt <- if (length(w)) paste0(" WARN ", gsub("[\\r\\n]+", " ", paste(w, collapse = " | "))) else ""
  if (inherits(r, "try-error")) cat("ALMORB", id, fit[1], fit[2], v, "ERR", gsub("[\\r\\n]+", " ", as.character(r)), wtxt, "\\n")
  else cat("ALMORB", id, fit[1], fit[2], v, r, wtxt, "\\n")
}`];
  [...corpus, ...EDGE].forEach((d) => out.push(`one("${d.id}", ${num(d.te)}, ${num(d.se)})`));
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.argv.includes('--print-r')) process.stdout.write(program());   // no exit(): a pipe would cut it at 64 KiB
else if (isMain) {
  const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
  const text = arg('from') ? fs.readFileSync(arg('from'), 'utf8') : execFileSync('Rscript', ['-e', program()], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (!/^ALMEND$/m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
  const ver = text.match(/ALMVER (\S+) (\S+) (\S+) (\S+)/);
  const cases = [], refusals = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^ALMORB (\S+) (\S+) (\S+) (\S+) (.*?)(?: WARN (.*?))?\s*$/);
    if (!m) continue;
    const base = { id: m[1], method: m[2], control: m[3], variant: m[4] };
    if (m[6]) base.warnings = m[6].trim();
    if (m[5].startsWith('ERR')) refusals.push({ ...base, error: m[5].slice(4).trim() });
    else cases.push({ ...base, ...JSON.parse(m[5]) });
  }
  const total = (corpus.length + EDGE.length) * FITS.length * Object.keys(VARIANTS).length;
  if (cases.length + refusals.length !== total) throw Error('Expected ' + total + ' results, got ' + (cases.length + refusals.length) + '.');
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_copas_orbbound_gen.mjs', R: ver[1], meta: ver[2], metasens: ver[3], metafor: ver[4],
      corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(program()),
      fits: FITS, variants: VARIANTS, edge: EDGE,
      control: 'REML "default": metafor defaults (threshold 1e-5, as metagen(TE, seTE) runs); "tight": threshold = 1e-12, tol = 1e-12, maxiter = 10000' },
    cases, refusals };
  // One result per line: compact, and a regenerated fixture diffs line by line.
  const list = (xs) => '[\n' + xs.map((x) => '  ' + JSON.stringify(x)).join(',\n') + '\n ]';
  fs.writeFileSync(path.join(here, 'fixtures/copas-orbbound-reference.json'), '{\n "provenance": ' + JSON.stringify(fixture.provenance) +
    ',\n "cases": ' + list(cases) + ',\n "refusals": ' + list(refusals) + '\n}\n');
  console.log('cases', cases.length, 'refusals', refusals.length);
}
