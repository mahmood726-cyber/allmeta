// Generates hub/shared/tests/fixtures/limit-adjust-reference.json: metasens::limitmeta under every
// method.adjust (beta0, betalim, mulim) and tau^2 estimator (DL, REML, PM, ML, HE, SJ), for every dataset
// of the pinned limit-ma R corpus (limit-ma/validate/corpus/corpus.json).
//   node _limit_adjust_gen.mjs --print-r          prints the R program (run it with Rscript or webR)
//   node _limit_adjust_gen.mjs --from=out.txt     builds the fixture from that program's output
//   node _limit_adjust_gen.mjs                    runs Rscript, then builds the fixture
// Iterative estimators run to a tight convergence threshold (control threshold/tol 1e-12) so the
// comparison measures the method, not metafor's default stopping rule (1e-5).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
const METHODS = ['DL', 'REML', 'PM', 'ML', 'HE', 'SJ'], ADJUST = ['beta0', 'betalim', 'mulim'];
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
function program() {
  const out = [`suppressMessages({library(meta); library(metasens)})
f <- function(v) sprintf("%.17g", v)
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("meta")), as.character(packageVersion("metasens")), as.character(packageVersion("metafor")), "\\n")
one <- function(id, te, se) for (m in c(${METHODS.map((m) => `"${m}"`).join(',')})) {
  r <- try({
    x <- try(metagen(te, se, method.tau = m, control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)), silent = TRUE)
    # Where the tight threshold is not reached, fall back to metafor's defaults (as a user would see).
    if (inherits(x, "try-error")) x <- metagen(te, se, method.tau = m)
    paste(sapply(c(${ADJUST.map((a) => `"${a}"`).join(',')}), function(a) { l <- limitmeta(x, method.adjust = a)
      paste0('"', a, '":{"est":', f(l$TE.adjust), ',"se":', f(l$seTE.adjust), ',"lower":', f(l$lower.adjust), ',"upper":', f(l$upper.adjust), ',"p":', f(l$pval.adjust), '}') }), collapse = ",")
  }, silent = TRUE)
  if (inherits(r, "try-error")) cat("ALMLIM", id, m, "ERR", gsub("[\\r\\n]+", " ", as.character(r)), "\\n")
  else cat("ALMLIM", id, m, paste0('{"tau2":', f(x$tau2), ',', r, '}'), "\\n")
}`];
  const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  corpus.filter((d) => !only.length || only.includes(d.id)).forEach((d, i) => { out.push((i % 20 === 0 && i ? '#--CHUNK--\n' : '') + `one("${d.id}", ${num(d.te)}, ${num(d.se)})`); });
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv.includes('--print-r')) { process.stdout.write(program()); process.exit(0); }
// --from=a.txt,b.txt: later files replace earlier results for the same dataset and estimator (re-runs).
const texts = arg('from') ? arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8')) : [execFileSync('Rscript', ['-e', program()], { encoding: 'utf8', maxBuffer: 1 << 28 })];
if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
const text = texts.join('\n');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+) (\S+)/);
const last = new Map();
for (const line of text.split('\n')) {
  const m = line.match(/^ALMLIM (\S+) (\S+) (.*?)\s*$/);
  if (m) last.set(m[1] + ' ' + m[2], m);
}
const cases = [], refusals = [];
for (const m of last.values()) {
  if (m[3].startsWith('ERR')) refusals.push({ id: m[1], method: m[2], error: m[3].slice(4).trim() });
  else cases.push({ id: m[1], method: m[2], ...JSON.parse(m[3]) });
}
if (cases.length + refusals.length !== corpus.length * METHODS.length) throw Error('Expected ' + corpus.length * METHODS.length + ' fits, got ' + (cases.length + refusals.length) + '.');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const fixture = {
  provenance: { generator: 'hub/shared/tests/_limit_adjust_gen.mjs', R: ver[1], meta: ver[2], metasens: ver[3], metafor: ver[4],
    corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(program()),
    methods: METHODS, adjust: ADJUST, control: 'threshold = 1e-12, tol = 1e-12, maxiter = 10000; metafor defaults where that is not reached' },
  cases, refusals };
fs.writeFileSync(path.join(here, 'fixtures/limit-adjust-reference.json'), JSON.stringify(fixture, null, 1) + '\n');
console.log('cases', cases.length, 'refusals', refusals.length);
