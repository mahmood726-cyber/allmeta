// Generates hub/shared/tests/fixtures/pet-peese-trimfill-reference.json: metafor::trimfill on the page's
// fixed-effect model, rma(yi, sei = sei, method = "FE"), for estimator = "L0", "R0" and "Q0", over every
// dataset of the pinned limit-ma R corpus (limit-ma/validate/corpus/corpus.json, 169 published datasets).
//   node _petpeese_trimfill_gen.mjs --print-r       prints the R program (run it with Rscript or webR)
//   node _petpeese_trimfill_gen.mjs --from=out.txt  builds the fixture from that program's output
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusText = fs.readFileSync(path.join(root, 'limit-ma/validate/corpus/corpus.json'), 'utf8'), corpus = JSON.parse(corpusText);
const EST = ['L0', 'R0', 'Q0'];
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
function program() {
  const out = [`suppressMessages(library(metafor))
f <- function(v) sprintf("%.17g", v)
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("metafor")), "\\n")
one <- function(id, yi, sei) for (e in c(${EST.map((e) => `"${e}"`).join(',')})) {
  r <- try({ t <- trimfill(rma(yi, sei = sei, method = "FE"), estimator = e)
    paste0('{"k0":', t$k0, ',"side":"', t$side, '","beta":', f(t$beta), ',"se":', f(t$se), ',"ci_lb":', f(t$ci.lb), ',"ci_ub":', f(t$ci.ub),
      ',"se_k0":', f(t$se.k0), ',"p_k0":', f(t$p.k0), '}') }, silent = TRUE)
  if (inherits(r, "try-error")) cat("ALMTF", id, e, "ERR", gsub("[\\r\\n]+", " ", as.character(r)), "\\n") else cat("ALMTF", id, e, r, "\\n")
}`];
  corpus.forEach((d, i) => out.push((i % 40 === 0 && i ? '#--CHUNK--\n' : '') + `one("${d.id}", ${num(d.te)}, ${num(d.se)})`));
  out.push('cat("ALMEND\\n")');
  return out.join('\n') + '\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv.includes('--print-r')) { process.stdout.write(program()); process.exit(0); }
const text = arg('from') ? fs.readFileSync(arg('from'), 'utf8') : execFileSync('Rscript', ['-e', program()], { encoding: 'utf8', maxBuffer: 1 << 28 });
if (!/^ALMEND$/m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
const ver = text.match(/ALMVER (\S+) (\S+)/), cases = [], refusals = [];
for (const line of text.split('\n')) {
  const m = line.match(/^ALMTF (\S+) (\S+) (.*?)\s*$/);
  if (!m) continue;
  if (m[3].startsWith('ERR')) refusals.push({ id: m[1], estimator: m[2], error: m[3].slice(4).trim() });
  else cases.push({ id: m[1], estimator: m[2], ...JSON.parse(m[3].replace(/:NA\b/g, ':null')) });
}
if (cases.length + refusals.length !== corpus.length * EST.length) throw Error('Expected ' + corpus.length * EST.length + ' fits.');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
fs.writeFileSync(path.join(here, 'fixtures/pet-peese-trimfill-reference.json'), JSON.stringify({
  provenance: { generator: 'hub/shared/tests/_petpeese_trimfill_gen.mjs', R: ver[1], metafor: ver[2], corpus: 'limit-ma/validate/corpus/corpus.json',
    corpus_md5: md5(corpusText), script_md5: md5(program()), model: 'rma(yi, sei = sei, method = "FE")', estimators: EST },
  cases, refusals }, null, 1) + '\n');
console.log('cases', cases.length, 'refusals', refusals.length);
