// Generates hub/shared/tests/fixtures/tes-reference.json: metafor::tes() (test of excess significance) for every
// dataset of the pinned limit-ma R corpus (limit-ma/validate/corpus/corpus.json), under a fixed set of
// configurations: theta from the fixed-effect estimate (tes(yi, vi), metafor's default), from rma() fits
// (REML, DL, PM; tes(fit)), or a given value; test = "chi2", "binom", "exact" and the default; tes.alternative
// = "greater", "less", "two.sided"; alternative, alpha, tes.alpha, H0 and correct varied in a few configurations.
//   node _tes_gen.mjs --print-r          prints the R program (run it with Rscript or webR)
//   node _tes_gen.mjs --from=out.txt     builds the fixture from that program's output
//   node _tes_gen.mjs                    runs Rscript, then builds the fixture
// rma() fits use a tight convergence threshold (control threshold/tol 1e-12, maxiter 10000). tes() is run with
// metafor's defaults (integrate() rel.tol = .Machine$double.eps^0.25, uniroot() default tol), as a user sees it;
// the REML default configuration is also run with rel.tol = 1e-12 ("REML-default-tight") to measure how much of
// any difference comes from integrate()'s default tolerance.
// Exact tests sum over every subset of studies (combn); a configuration with test = "exact" is run in R only where
// that sum has at most EXACT_CAP terms, and with find.lim = FALSE up to EXACT_CAP_NOLIM terms (the page computes
// the same distribution by convolution for any k).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const T = require(path.join(root, 'pubbias-tests/tes.js'));
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
const EXACT_CAP = 2000, EXACT_CAP_NOLIM = 20000;

// Configurations: src FE | REML | DL | PM | value; tes() arguments in the page's option names.
export const CONFIGS = [
  { id: 'FE-default', src: 'FE', o: {} },
  ...['chi2', 'binom', 'exact'].flatMap((test) => ['greater', 'less', 'two.sided'].map((ta) => ({ id: `FE-${test}-${ta}`, src: 'FE', o: { test, tesAlternative: ta } }))),
  { id: 'FE-chi2-altgreater', src: 'FE', o: { test: 'chi2', alternative: 'greater' } },
  { id: 'FE-binom-altless', src: 'FE', o: { test: 'binom', alternative: 'less' } },
  { id: 'FE-exact-altgreater', src: 'FE', o: { test: 'exact', alternative: 'greater' } },
  { id: 'FE-chi2-alpha', src: 'FE', o: { test: 'chi2', alpha: 0.1, tesAlpha: 0.05 } },
  { id: 'FE-chi2-correct', src: 'FE', o: { test: 'chi2', correct: true } },
  { id: 'FE-binom-H0', src: 'FE', o: { test: 'binom', H0: 0.1 } },
  { id: 'value-chi2', src: 'value', o: { test: 'chi2' } },
  { id: 'REML-default', src: 'REML', o: {} },
  { id: 'REML-default-tight', src: 'REML', o: {}, relTol: 1e-12 },
  ...['chi2', 'binom', 'exact'].flatMap((test) => ['greater', 'two.sided'].map((ta) => ({ id: `REML-${test}-${ta}`, src: 'REML', o: { test, tesAlternative: ta } }))),
  { id: 'REML-chi2-altgreater', src: 'REML', o: { test: 'chi2', alternative: 'greater' } },
  { id: 'DL-default', src: 'DL', o: {} },
  { id: 'DL-binom-less', src: 'DL', o: { test: 'binom', tesAlternative: 'less' } },
  { id: 'PM-default', src: 'PM', o: {} },
];
const wmean = (d) => { let sw = 0, swy = 0; d.te.forEach((y, i) => { const w = 1 / (d.se[i] * d.se[i]); sw += w; swy += w * y; }); return swy / sw; };
// The given theta of the "value" configuration: half the fixed-effect estimate, rounded to 4 decimals.
export const valueTheta = (d) => Math.round(wmean(d) / 2 * 1e4) / 1e4;
// Number of combn() terms the exact test sums (metafor's own rule for the default test uses <= 1e6).
export function exactTerms(d, c) {
  const o = Object.assign({ H0: 0, alternative: 'two.sided', alpha: 0.05, tesAlternative: 'greater' }, c.o);
  const crit = o.alternative === 'two.sided' ? T._internal.qnorm(1 - o.alpha / 2) : o.alternative === 'greater' ? T._internal.qnorm(1 - o.alpha) : T._internal.qnorm(o.alpha);
  const z = d.te.map((y, i) => (y - o.H0) / d.se[i]);
  const O = z.filter((v) => (o.alternative === 'two.sided' ? Math.abs(v) >= crit : o.alternative === 'greater' ? v >= crit : v <= crit)).length, k = z.length;
  const js = []; for (let j = o.tesAlternative === 'greater' ? O : 0; j <= (o.tesAlternative === 'less' ? O : k); j++) js.push(j);
  return T._internal.chooseSum(k, js);
}
// Whether R runs this configuration on this dataset: 'lim' (with the limit estimate), 'nolim' (find.lim = FALSE:
// one exact distribution instead of one per uniroot() step) or false (combn() too slow in webR).
export function runsInR(d, c) {
  if (c.o.test && c.o.test !== 'exact') return 'lim';
  const n = exactTerms(d, c);
  if (!c.o.test && n > 1e6) return 'lim'; // default test is then chi2
  return n <= EXACT_CAP ? 'lim' : n <= EXACT_CAP_NOLIM ? 'nolim' : false;
}
const rnum = (v) => (Number.isInteger(v) ? String(v) : String(v));
function rArgs(c, d) {
  const how = runsInR(d, c);
  const o = c.o, a = [];
  if (o.H0 !== undefined) a.push('H0 = ' + rnum(o.H0));
  if (o.alternative) a.push(`alternative = "${o.alternative}"`);
  if (o.alpha !== undefined) a.push('alpha = ' + rnum(o.alpha));
  if (c.src === 'value') a.push('theta = ' + valueTheta(d).toPrecision(17));
  if (o.test) a.push(`test = "${o.test}"`);
  if (o.tesAlternative) a.push(`tes.alternative = "${o.tesAlternative}"`);
  if (o.tesAlpha !== undefined) a.push('tes.alpha = ' + rnum(o.tesAlpha));
  if (o.correct) a.push('correct = TRUE');
  if (c.relTol) a.push('rel.tol = ' + c.relTol);
  if (how === 'nolim') a.push('find.lim = FALSE');
  a.push('progbar = FALSE');
  return a.join(', ');
}
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
function program() {
  const out = [`suppressMessages(library(metafor))
f <- function(v) if (is.null(v)) "null" else if (length(v) > 1) paste0("[", paste(sapply(v, f), collapse = ","), "]") else if (is.na(v)) "null" else sprintf("%.17g", v)
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("metafor")), "\\n")
ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
fits <- list()
fitof <- function(m, yi, vi) {
  x <- try(rma(yi, vi, method = m, control = ctl), silent = TRUE)
  if (inherits(x, "try-error")) x <- rma(yi, vi, method = m)
  x
}
one <- function(id, cfg, src, yi, vi, call) {
  t0 <- proc.time()[["elapsed"]]
  r <- try({
    x <- eval(call)
    paste0('{"k":', x$k, ',"O":', x$O, ',"E":', f(x$E), ',"test":"', x$test, '","X2":', f(x$X2), ',"pval":', f(x$pval),
      ',"theta":', f(x$theta), ',"theta_lim":', f(x$theta.lim), ',"pow_min":', f(min(x$power)), ',"pow_max":', f(max(x$power)),
      if (src %in% c("REML","DL","PM")) paste0(',"fit_beta":', f(c(fits[[src]]$beta)), ',"fit_tau2":', f(fits[[src]]$tau2)) else "", '}')
  }, silent = TRUE)
  el <- proc.time()[["elapsed"]] - t0
  if (inherits(r, "try-error")) cat("ALMTES", id, cfg, "ERR", gsub("[\\r\\n]+", " ", as.character(r)), "\\n")
  else cat("ALMTES", id, cfg, r, sprintf("%.2f", el), "\\n")
}`];
  const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  corpus.filter((d) => !only.length || only.includes(d.id)).forEach((d, i) => {
    const lines = [(i % 10 === 0 && i ? '#--CHUNK--\n' : '') + `yi <- ${num(d.te)}; vi <- ${num(d.se)}^2; fits <- list()`];
    for (const m of ['REML', 'DL', 'PM']) lines.push(`fits[["${m}"]] <- try(fitof("${m}", yi, vi), silent = TRUE)`);
    for (const c of CONFIGS) {
      if (!runsInR(d, c)) continue;
      const target = c.src === 'FE' || c.src === 'value' ? 'yi, vi = vi' : `fits[["${c.src}"]]`;
      lines.push(`one("${d.id}", "${c.id}", "${c.src}", yi, vi, quote(tes(${target}, ${rArgs(c, d)})))`);
    }
    out.push(lines.join('\n'));
  });
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.argv.includes('--print-r')) { process.stdout.write(program()); process.exit(0); }
  // --from=a.txt,b.txt: several R outputs (chunks of the program); later results replace earlier ones.
  const texts = arg('from') ? arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8')) : [execFileSync('Rscript', ['-e', program()], { encoding: 'utf8', maxBuffer: 1 << 28 })];
  if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
  const text = texts.join('\n');
  const ver = text.match(/ALMVER (\S+) (\S+)/);
  const last = new Map();
  for (const line of text.split('\n')) {
    const m = line.match(/^ALMTES (\S+) (\S+) (.*?)\s*$/);
    if (m) last.set(m[1] + ' ' + m[2], m);
  }
  const cases = [], refusals = [];
  for (const m of last.values()) {
    if (m[3].startsWith('ERR')) refusals.push({ id: m[1], config: m[2], error: m[3].slice(4).trim() });
    else {
      const j = m[3].lastIndexOf(' '), d = corpus.find((x) => x.id === m[1]), c = CONFIGS.find((x) => x.id === m[2]);
      cases.push({ id: m[1], config: m[2], find_lim: runsInR(d, c) === 'lim', ...JSON.parse(m[3].slice(0, j)) }); // the trailing R timing is dropped
    }
  }
  const expected = corpus.reduce((s, d) => s + CONFIGS.filter((c) => runsInR(d, c)).length, 0);
  if (cases.length + refusals.length !== expected) throw Error('Expected ' + expected + ' runs, got ' + (cases.length + refusals.length) + '.');
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_tes_gen.mjs', R: ver[1], metafor: ver[2],
      corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(program()),
      configs: CONFIGS.map((c) => c.id), exact_cap: EXACT_CAP, exact_cap_nolim: EXACT_CAP_NOLIM,
      control: 'rma(): threshold = 1e-12, tol = 1e-12, maxiter = 10000 (metafor defaults where that fails); tes(): metafor defaults' },
    cases, refusals };
  fs.writeFileSync(path.join(here, 'fixtures/tes-reference.json'), JSON.stringify(fixture) + '\n');
  console.log('cases', cases.length, 'refusals', refusals.length);
}
