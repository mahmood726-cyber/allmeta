// Generates hub/shared/tests/fixtures/gosh-estimators-reference.json: metafor::gosh() of rma(yi, sei, method = M)
// for the iterative and closed-form tau^2 estimators the GOSH page adds (gosh/estimators.js), on the corpus datasets
// of limit-ma/validate/corpus/corpus.json with 4 <= k <= 9, three with k = 10 and one with k = 12.
//   node _gosh_estimators_gen.mjs --print-r [--chunk=i/n]   prints the R program (or chunk i of n; run each with webR)
//   node _gosh_estimators_gen.mjs --from=a.txt,b.txt         builds the fixture from the outputs
// REML, ML, PM, HE and SJ run on every chosen dataset; EB, HS and HSk on those with k <= 8.
// Iterative estimators get control = list(threshold = 1e-10, tol = 1e-10, maxiter = 1000) (tol is uniroot's for PM),
// the same control the page uses and shows in its R call. tau2.max keeps metafor's default, max(100, 10 * mad(yi)^2).
// The fixture keeps every subset row for the datasets with k <= 6 plus one with k = 8 and one with k = 9 (size), and
// print.gosh.rma's summary (mean, min, quartiles, max of every res column) plus the failed-fit rows for all of them.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
export const CORE = ['REML', 'ML', 'PM', 'HE', 'SJ'], EXTRA = ['EB', 'HS', 'HSk'];
const K10 = ['dat.bassler2004::001', 'dat.berkey1998::001', 'dat.meeker2017::001'], K12 = ['dat.hahn2001::001'];
const FULL = ['dat.woods2010::001', 'dat.bonett2010::001'];
export const chosen = corpus.filter((d) => (d.te.length >= 4 && d.te.length <= 9) || K10.includes(d.id) || K12.includes(d.id));
const methodsFor = (d) => d.te.length <= 8 ? CORE.concat(EXTRA) : CORE;
const fullRows = (d) => d.te.length <= 6 || FULL.includes(d.id);
const CONTROL = 'list(threshold = 1e-10, tol = 1e-10, maxiter = 1000)';
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
function program(chunk) {
  const head = `suppressMessages(library(metafor))
f <- function(v) sprintf("%.17g", v)
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("metafor")), "\\n")
one <- function(id, yi, sei, m) {
  t0 <- proc.time()[3]
  g <- try(gosh(rma(yi = yi, sei = sei, method = m, control = ${CONTROL}), progbar = FALSE), silent = TRUE)
  if (inherits(g, "try-error")) { cat("ALMG", id, m, "ERR", gsub("[\\r\\n]+", " ", as.character(g)), "\\n"); return(invisible()) }
  mask <- as.vector(g$incl %*% 2^(seq_len(ncol(g$incl)) - 1))
  r <- g$res
  cat(paste("ALMR", id, m, seq_len(nrow(r)), mask, r$k, f(r$QE), f(r$I2), f(r$H2), f(r$tau2), f(r$estimate)), sep = "\\n")
  cat("ALMG", id, m, "OK", nrow(r), sum(g$fit), proc.time()[3] - t0, "\\n")
}`;
  // Balance chunks by fit count (2^k - 1 subsets x methods), largest first.
  const jobs = [];
  chosen.forEach((d) => methodsFor(d).forEach((m) => jobs.push({ d, m, cost: (2 ** d.te.length - 1) })));
  let pick = jobs;
  if (chunk) {
    const [i, n] = chunk.split('/').map(Number), load = new Array(n).fill(0), who = [];
    jobs.slice().sort((a, b) => b.cost - a.cost).forEach((j) => { const c = load.indexOf(Math.min(...load)); load[c] += j.cost; who.push([j, c]); });
    pick = who.filter((x) => x[1] === i - 1).map((x) => x[0]);
  }
  return head + '\n' + pick.map((j) => `one("${j.d.id}", ${num(j.d.te)}, ${num(j.d.se)}, "${j.m}")`).join('\n') + '\ncat("ALMEND\\n")\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
export function parseOutputs(texts) {
  if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
  const text = texts.join('\n'), ver = text.match(/ALMVER (\S+) (\S+)/), runs = new Map();
  const n = (s) => s === 'NA' ? null : Number(s);
  for (const line of text.split('\n')) {
    let m = line.match(/^ALMR (\S+) (\S+) (\d+) (\d+) (\d+) (\S+) (\S+) (\S+) (\S+) (\S+)\s*$/);
    if (m) {
      const key = m[1] + ' ' + m[2]; if (!runs.has(key)) runs.set(key, { id: m[1], method: m[2], rows: [] });
      runs.get(key).rows.push({ row: +m[3], mask: +m[4], k: +m[5], QE: n(m[6]), I2: n(m[7]), H2: n(m[8]), tau2: n(m[9]), estimate: n(m[10]) });
      continue;
    }
    m = line.match(/^ALMG (\S+) (\S+) (OK|ERR)\s*(.*?)\s*$/);
    if (m) {
      const key = m[1] + ' ' + m[2]; if (!runs.has(key)) runs.set(key, { id: m[1], method: m[2], rows: [] });
      const r = runs.get(key);
      if (m[3] === 'ERR') r.error = m[4]; else { const [rows, fits, secs] = m[4].split(/\s+/).map(Number); r.nrow = rows; r.nfit = fits; r.seconds = secs; }
    }
  }
  return { R: ver[1], metafor: ver[2], runs: [...runs.values()] };
}
// print.gosh.rma: mean, min, type-7 quartiles, max of each res column with na.rm = TRUE (k is never NA in gosh).
const COLS = ['k', 'QE', 'I2', 'H2', 'tau2', 'tau', 'estimate'];
function q7(s, p) { const h = (s.length - 1) * p, lo = Math.floor(h); return lo + 1 >= s.length ? s[s.length - 1] : s[lo] + (h - lo) * (s[lo + 1] - s[lo]); }
export function summaryOf(rows) {
  const out = {};
  for (const c of COLS) {
    const v = rows.map((r) => c === 'tau' ? (r.tau2 === null ? null : Math.sqrt(r.tau2)) : r[c]).filter((x) => x !== null), s = v.slice().sort((a, b) => a - b);
    out[c] = [v.reduce((a, b) => a + b, 0) / v.length, s[0], q7(s, 0.25), q7(s, 0.5), q7(s, 0.75), s[s.length - 1]];
  }
  return out;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.argv.includes('--print-r')) { process.stdout.write(program(arg('chunk'))); process.exit(0); }
  const parsed = parseOutputs(arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8')));
  const expected = chosen.reduce((a, d) => a + methodsFor(d).length, 0);
  if (parsed.runs.length !== expected) throw Error('Expected ' + expected + ' gosh runs, got ' + parsed.runs.length);
  const byId = new Map(chosen.map((d) => [d.id, d]));
  const cases = parsed.runs.map((r) => {
    const d = byId.get(r.id), c = { id: r.id, method: r.method, k: d.te.length };
    if (r.error) return Object.assign(c, { error: r.error });
    if (r.rows.length !== 2 ** c.k - 1 || r.nrow !== r.rows.length) throw Error(r.id + ' ' + r.method + ': incomplete rows');
    c.fits = r.nfit; c.na_rows = r.rows.filter((x) => x.estimate === null).map((x) => x.row);
    c.summary = summaryOf(r.rows);
    if (fullRows(d)) c.rows = { mask: r.rows.map((x) => x.mask), QE: r.rows.map((x) => x.QE), I2: r.rows.map((x) => x.I2), H2: r.rows.map((x) => x.H2), tau2: r.rows.map((x) => x.tau2), estimate: r.rows.map((x) => x.estimate) };
    return c;
  });
  const fixture = {
    provenance: { generator: 'hub/shared/tests/_gosh_estimators_gen.mjs', R: parsed.R, metafor: parsed.metafor, engine: 'webR (single thread)',
      corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(program()),
      call: 'gosh(rma(yi = te, sei = se, method = M, control = ' + CONTROL + '), progbar = FALSE)',
      methods_all: CORE, methods_k_le_8: EXTRA, datasets: chosen.map((d) => d.id),
      full_rows: chosen.filter(fullRows).map((d) => d.id),
      note: 'rows: metafor gosh res order; mask bit j-1 = study j included. summary: print.gosh.rma table (mean, min, q1, median, q3, max), na.rm = TRUE.' },
    cases };
  fs.writeFileSync(path.join(here, 'fixtures/gosh-estimators-reference.json'), JSON.stringify(fixture) + '\n');
  console.log('runs', cases.length, 'errors', cases.filter((c) => c.error).length, 'NA rows', cases.reduce((a, c) => a + (c.na_rows ? c.na_rows.length : 0), 0));
}
