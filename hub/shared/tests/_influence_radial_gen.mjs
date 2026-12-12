// Generates hub/shared/tests/fixtures/influence-radial-reference.json: metafor 4.8-0 radial() and baujat() for
// rma(yi, vi, method = M, level = L) with every model of the "Radial and Baujat plots for any model" panel
// (influence/radial-re.js), for every dataset of the pinned R corpus (limit-ma/validate/corpus/corpus.json) with k <= 200.
//   node _influence_radial_gen.mjs --print-r [--part=i/n]   prints the R program (or part i of n, balanced by k^2)
//   node _influence_radial_gen.mjs --from=a.txt,b.txt      builds the fixture from the outputs of the parts
//   node _influence_radial_gen.mjs --report --from=...     compares the page module with ALL of that R output
//                                                          (every value, not just the fixture) and prints the summary
// The R program writes every number with sprintf("%.17g"). To keep the fixture small (~1 MB) it stores, for every case,
// the fit, the plot limits (usr), the arc tick label text and the arc point counts; and everything else (radial x/y,
// Baujat x/y, line, band, inner ends of the tick marks, tick label positions, CI ticks, arc ends) for k <= FIXTURE_KMAX.
// radial() is run as metafor's own function with graphics::text/segments/lines replaced by recorders (a copy of the
// closure in an environment whose parent is the metafor namespace), so the arc tick values and positions are the ones
// radial() computes, not a re-implementation. Iterative estimators use control threshold/tol 1e-12 (tau2.max 1e8);
// a Baujat leave-one-out refit that fails under that control is redone with metafor's default control ("filled").
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const corpusPath = path.join(root, 'limit-ma/validate/corpus/corpus.json');
const corpusText = fs.readFileSync(corpusPath, 'utf8'), corpus = JSON.parse(corpusText);
const KMAX = 200, FIXTURE_KMAX = 8;
const MODELS = ['FE', 'REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'EB', 'HS'];
// Every model at level 95 (radial + baujat); extra radial-only levels to exercise the band and CI arc.
const EXTRA = [['FE', 99], ['REML', 80], ['DL', 90]];
const CONTROL = 'threshold = 1e-12, tol = 1e-12, maxiter = 10000, tau2.max = 1e8';
const eligible = corpus.filter((d) => d.te.length >= 3 && d.te.length <= KMAX);
const byK = (id) => corpus.find((d) => d.id === id).te.length;
const num = (a) => 'c(' + a.map((v) => v.toPrecision(17)).join(',') + ')';
const HEADER = `suppressMessages(library(metafor))
pdf(NULL)
cat("ALMVER", paste(R.version$major, R.version$minor, sep="."), as.character(packageVersion("metafor")), "\\n")
J <- function(v) paste0("[", paste(ifelse(is.na(v), "null", sprintf("%.17g", v)), collapse = ","), "]")
rec <- new.env()
rad2 <- metafor:::radial.rma
e <- new.env(parent = asNamespace("metafor"))
e$text <- function(x, y, labels, ...) rec$text <- list(x = x, y = y, labels = as.character(labels))
e$segments <- function(x0, y0, x1, y1, ...) rec$seg[[length(rec$seg) + 1]] <- list(n = length(rec$lines), x0 = x0, y0 = y0, x1 = x1, y1 = y1)
e$lines <- function(x, y, ...) rec$lines[[length(rec$lines) + 1]] <- list(x = x, y = y)
environment(rad2) <- e
segJ <- function(s) if (is.null(s)) "null" else paste0('{"x0":', J(s$x0), ',"y0":', J(s$y0), ',"x1":', J(s$x1), ',"y1":', J(s$y1), '}')
lineJ <- function(l) paste0('{"n":', length(l$x), ',"x":', J(if (length(l$x)) l$x[c(1, length(l$x))] else numeric(0)), ',"y":', J(if (length(l$y)) l$y[c(1, length(l$y))] else numeric(0)), '}')
one <- function(id, yi, vi, m, level, bj) {
  slab <- paste0("row", seq_along(yi) - 1)
  r <- try({
    res <- rma(yi, vi, slab = slab, method = m, level = level, test = "z", control = list(${CONTROL}))
    rec$seg <- list(); rec$lines <- list(); rec$text <- NULL
    rd <- rad2(res)
    usr <- par("usr")
    seg <- rec$seg; segs <- function(n) { s <- Filter(function(z) z$n == n, seg); if (length(s)) s[[1]] else NULL }
    base <- Filter(function(z) z$n == 0, seg)
    out <- paste0('{"tau2":', J(res$tau2), ',"beta":', J(c(res$beta)), ',"ci_lb":', J(res$ci.lb), ',"ci_ub":', J(res$ci.ub),
      ',"usr":', J(usr), ',"ids_ok":', tolower(identical(as.numeric(rd$ids), as.numeric(seq_along(yi)))), ',"slab_ok":', tolower(identical(rd$slab, slab)),
      ',"rx":', J(rd$x), ',"ry":', J(rd$y),
      ',"line":', segJ(base[[1]]), ',"band_lo":', segJ(base[[2]]), ',"band_hi":', segJ(base[[3]]),
      ',"ticks":', segJ(segs(1)), ',"ci_ticks":', segJ(segs(2)),
      ',"labels":', if (is.null(rec$text)) "null" else paste0('{"x":', J(rec$text$x), ',"y":', J(rec$text$y), ',"labels":[', paste0('"', rec$text$labels, '"', collapse = ","), ']}'),
      ',"arc":', lineJ(rec$lines[[1]]), ',"ci_arc":', lineJ(rec$lines[[2]]))
    if (bj) {
      b <- baujat(res)
      filled <- which(is.na(b$y))
      if (length(filled)) {
        b0 <- baujat(rma(yi, vi, slab = slab, method = m, level = level, test = "z", control = list(tau2.max = 1e8)))
        b$y[filled] <- b0$y[filled]
      }
      out <- paste0(out, ',"bx":', J(b$x), ',"by":', J(b$y), ',"bslab_ok":', tolower(identical(b$slab, slab)), if (length(filled)) paste0(',"filled":', J(filled)) else "")
    }
    paste0(out, "}")
  }, silent = TRUE)
  if (inherits(r, "try-error")) cat("ALMRAD", id, m, level, "ERR", gsub("[\\r\\n]+", " ", as.character(r)), "\\n")
  else cat("ALMRAD", id, m, level, r, "\\n")
}
run <- function(id, yi, vi) {
  for (m in c(${MODELS.map((m) => `"${m}"`).join(',')})) one(id, yi, vi, m, 95, TRUE)
${EXTRA.map(([m, l]) => `  one(id, yi, vi, "${m}", ${l}, FALSE)`).join('\n')}
}
`;
function parts(n) {
  const bins = Array.from({ length: n }, () => ({ load: 0, ds: [] }));
  [...eligible].sort((a, b) => b.te.length - a.te.length).forEach((d) => { const b = bins.reduce((x, y) => (y.load < x.load ? y : x)); b.load += d.te.length ** 2 + 50; b.ds.push(d.id); });
  return bins.map((b) => new Set(b.ds));
}
function program(part) {
  const keep = part ? parts(part[1])[part[0] - 1] : null;
  const body = eligible.filter((d) => !keep || keep.has(d.id)).map((d) => `run("${d.id}", ${num(d.te)}, ${num(d.se.map((s) => s * s))})`);
  return HEADER + body.join('\n') + '\ncat("ALMEND\\n")\n';
}
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
if (process.argv.includes('--print-r')) {
  const p = arg('part');
  // Let a piped stdout drain before exiting (process.exit right after write truncates at the pipe buffer).
  process.stdout.write(program(p ? p.split('/').map(Number) : null), () => process.exit(0));
} else {
const texts = arg('from').split(',').filter(Boolean).map((f) => fs.readFileSync(f, 'utf8'));
if (!texts.length) throw Error('Give --from=out1.txt,... (outputs of the --print-r --part=i/n programs).');
if (!texts.every((t) => /^ALMEND$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
const text = texts.join('\n');
const ver = text.match(/ALMVER (\S+) (\S+)/);
const cases = [], refusals = [];
for (const line of text.split('\n')) {
  const m = line.match(/^ALMRAD (\S+) (\S+) (\S+) (.*?)\s*$/);
  if (!m) continue;
  if (m[4].startsWith('ERR')) refusals.push({ id: m[1], model: m[2], level: Number(m[3]), error: m[4].slice(4).trim() });
  else cases.push({ id: m[1], model: m[2], level: Number(m[3]), ...JSON.parse(m[4]) });
}
const expected = eligible.length * (MODELS.length + EXTRA.length);
if (!process.argv.includes('--partial') && cases.length + refusals.length !== expected) throw Error('Expected ' + expected + ' fits, got ' + (cases.length + refusals.length) + '.');
if (process.argv.includes('--report')) {
  const { createRequire } = await import('node:module');
  const { compareCase, relDiff } = await import('./unit/_influence_radial_compare.mjs');
  const require = createRequire(import.meta.url);
  globalThis.AlmMaCore = require('../../../shared/ma-core.js');
  const D = require('../../../shared/diagnostic-plots.js'), R = require('../../../influence/radial-re.js');
  const byId = new Map(corpus.map((d) => [d.id, d]));
  const rowsOf = (d) => d.te.map((te, i) => ({ te, se: d.se[i], label: 'row' + i }));
  const stat = new Map(); let values = 0, fails = [], exactFails = [];
  for (const c of cases) {
    const { pairs, exact } = compareCase(c, R, rowsOf(byId.get(c.id)));
    for (const [group, what, a, b, tol] of pairs) {
      const key = (['REML', 'ML', 'PM', 'EB'].includes(c.model) ? 'iterative' : 'closed form') + ' | ' + group;
      const st = stat.get(key) || { n: 0, maxRel: 0, maxAbs: 0, where: '' };
      const d = relDiff(a, b), ad = b === null ? 0 : Math.abs(a - b);
      st.n++; values++; if (d > st.maxRel) { st.maxRel = d; st.where = c.id + ' ' + c.model + ' ' + c.level + ' ' + what; } if (ad > st.maxAbs) st.maxAbs = ad;
      stat.set(key, st);
      if (!(d <= tol)) fails.push(`${c.id} ${c.model} ${c.level} ${what}: page ${a} R ${b}`);
    }
    for (const [what, a, b] of exact) if (a !== b) exactFails.push(`${c.id} ${c.model} ${c.level} ${what}: page ${a} R ${b}`);
  }
  // The existing fixed-effect radial plot and REML Baujat plot (shared/diagnostic-plots.js) against the panel.
  let feSame = 0, feN = 0, bjMax = 0;
  for (const d of eligible) {
    const yi = d.te, vi = d.se.map((x) => x * x), old = D.radial(yi, vi), fe = R.radial(rowsOf(d), { model: 'FE' });
    feN++; if (fe.x.every((v, i) => v === old.x[i]) && fe.y.every((v, i) => v === old.z[i])) feSame++;
    if (d.te.length >= 3) { const ob = D.baujat(yi, vi, 'REML'), nb = R.baujat(rowsOf(d), { model: 'REML' }); ob.x.forEach((v, i) => { bjMax = Math.max(bjMax, relDiff(nb.x[i], v), relDiff(nb.y[i], ob.y[i])); }); }
  }
  console.log('R cases', cases.length, '(' + eligible.length + ' datasets), R refusals', refusals.length, 'filled Baujat refits', cases.filter((c) => c.filled).map((c) => c.id + ' ' + c.model + ' ' + c.filled.join('/')).join('; ') || 'none');
  console.log('values compared', values);
  for (const [k, st] of [...stat].sort()) console.log(k.padEnd(36), 'n', String(st.n).padStart(7), 'max rel', st.maxRel.toExponential(2), 'max abs', st.maxAbs.toExponential(2), ' at', st.where);
  console.log('tolerance failures', fails.length); fails.slice(0, 20).forEach((f) => console.log('  ', f));
  console.log('exact-match failures', exactFails.length); exactFails.slice(0, 20).forEach((f) => console.log('  ', f));
  console.log('FE radial x/y bitwise equal to the existing radial plot:', feSame, 'of', feN, '; REML Baujat vs existing plot max rel diff', bjMax);
  process.exit(fails.length || exactFails.length ? 1 : 0);   // a mismatch fails the report (Codex #885)
}
// Fixture: per-study detail only for small k (see the header).
for (const c of cases) {
  // The outer ends of the tick marks (x1, y1) are the inner ends on a slightly longer radius; --report checks them all.
  for (const k of ['ticks', 'ci_ticks']) if (c[k]) c[k] = { x0: c[k].x0, y0: c[k].y0 };
  if (byK(c.id) <= FIXTURE_KMAX) continue;
  for (const k of ['rx', 'ry', 'bx', 'by', 'line', 'band_lo', 'band_hi', 'ticks', 'ci_ticks', 'bslab_ok']) delete c[k];
  if (c.labels) c.labels = { labels: c.labels.labels };
  c.arc = { n: c.arc.n }; c.ci_arc = { n: c.ci_arc.n };
}
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const fixture = {
  provenance: { generator: 'hub/shared/tests/_influence_radial_gen.mjs', R: ver[1], metafor: ver[2],
    corpus: 'limit-ma/validate/corpus/corpus.json', corpus_md5: md5(corpusText), script_md5: md5(program(null)), kmax_R: KMAX, fixture_kmax: FIXTURE_KMAX,
    models: MODELS, extra_levels: EXTRA, control: CONTROL + '; baujat leave-one-out refits that fail under it: metafor default control' },
  cases, refusals };
// One case per line: the file stays diffable without the size of full indentation.
const out = '{"provenance":' + JSON.stringify(fixture.provenance, null, 1) + ',\n"refusals":' + JSON.stringify(refusals) + ',\n"cases":[\n' +
  cases.map((c) => JSON.stringify(c)).join(',\n') + '\n]}\n';
fs.writeFileSync(path.join(here, 'fixtures/influence-radial-reference.json'), out);
console.log('cases', cases.length, 'refusals', refusals.length, 'bytes', out.length);
}
