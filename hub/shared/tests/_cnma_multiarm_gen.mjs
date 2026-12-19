// Generates hub/shared/tests/fixtures/cnma-multiarm-reference.json: netmeta::discomb (additive component NMA with
// study labels, so multi-arm studies get netmeta's reduced weights) for
//   - netmeta's own CNMA example data: Linde2016 (all 93 studies, 13 three-arm and one four-arm), the disconnected
//     "face" subset of the discomb help page, five leave-every-fifth-study-out subsets of Linde2016, and Linde2015
//     turned into contrasts by meta::pairwise() for each of its five binary outcomes (complete studies only);
//   - the component-nma page fixtures (hub/shared/tests/unit/p19-batch2-reference.json inputs, each row its own study)
//     and the panel's multi-arm example (with and without an inactive component).
// Each input runs under S1 (level 0.95) and S2 (level 0.9, tau.preset 0.15). Connected networks are also fitted
// with netcomb(netmeta(...)) to confirm it gives the same components as discomb.
//   node _cnma_multiarm_gen.mjs --print-r        prints the R program (run it with Rscript or webR)
//   node _cnma_multiarm_gen.mjs --from=out.txt   builds the fixture from that program's output
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const p19Path = path.join(here, 'unit/p19-batch2-reference.json'), p19Text = fs.readFileSync(p19Path, 'utf8');
const pageHtml = fs.readFileSync(path.join(root, 'component-nma/index.html'), 'utf8');
const tgz = path.join(root, 'r-shiny/shinylive/webr/repo/bin/emscripten/contrib/4.5/netmeta_3.4-0.tgz');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const rstr = (s) => JSON.stringify(s);
const vec = (a, f) => 'c(' + a.map(f).join(',') + ')';

// Typed inputs (page fixtures and the panel example), as rows [study, treat1, treat2, TE, seTE].
function typedInputs() {
  const seen = new Map();
  for (const c of JSON.parse(p19Text).cases) if (!seen.has(c.input)) {
    seen.set(c.input, c.text.trim().split('\n').map((l, i) => { const f = l.split('|').map((s) => s.trim()); return ['s' + (i + 1), f[0], f[1], Number(f[2]), Number(f[3])]; }));
  }
  const out = [...seen].map(([id, rows]) => ({ id: 'page-' + id, rows, inactive: 'control' }));
  const ex = pageHtml.match(/<textarea id="cma-src"[^>]*>([\s\S]*?)<\/textarea>/)[1].trim().split('\n').slice(1)
    .map((l) => { const f = l.split('|').map((s) => s.trim()); return [f[0], f[1], f[2], Number(f[3]), Number(f[4])]; });
  // A disconnected network with a multi-arm study: the example plus an island (diet, music) that shares no treatment.
  const island = [['Iris 2021', 'diet+drug', 'diet', -0.35, Math.sqrt(0.045)], ['Iris 2021', 'music', 'diet', -0.1, Math.sqrt(0.05)],
    ['Iris 2021', 'music', 'diet+drug', 0.25, Math.sqrt(0.055)], ['Jones 2022', 'diet+music', 'diet', -0.15, Math.sqrt(0.045)]];
  out.push({ id: 'panel-example', rows: ex, inactive: 'placebo' }, { id: 'panel-example-noinactive', rows: ex, inactive: null },
    { id: 'panel-example-island', rows: [...ex, ...island], inactive: 'placebo' });
  return out;
}

function program(full) {
  const out = [`suppressMessages(library(netmeta))
f <- function(v) if (length(v) == 0) "null" else paste0(if (length(v) > 1) "[" else "", paste(ifelse(is.na(v) | !is.finite(v), "null", sprintf("%.17g", v)), collapse = ","), if (length(v) > 1) "]" else "")
fa <- function(v) paste0("[", paste(ifelse(is.na(v), "null", sprintf("%.17g", v)), collapse = ","), "]")
s <- function(v) paste0("[", paste(paste0('"', gsub('["\\\\]', "'", v), '"'), collapse = ","), "]")
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("netmeta")), as.character(packageVersion("meta")), "\\n")
one <- function(id, studlab, treat1, treat2, TE, seTE, inactive) for (st in c("S1", "S2")) {
  level <- if (st == "S1") 0.95 else 0.9
  tp <- if (st == "S1") NULL else 0.15
  inp <- paste0('"input":{"studlab":', s(studlab), ',"treat1":', s(treat1), ',"treat2":', s(treat2), ',"TE":', fa(TE), ',"seTE":', fa(seTE), '}')
  r <- try({
    setTimeLimit(elapsed = 300, transient = TRUE)
    on.exit(setTimeLimit(elapsed = Inf))
    x <- suppressWarnings(discomb(TE, seTE, treat1, treat2, studlab, inactive = inactive, level.ma = level, tau.preset = tp, warn = FALSE))
    blk <- function(m) {
      cm <- function(p) x[[paste0(p, m)]]
      paste0('"', m, '":{"components":{"est":', fa(cm("Comp.")), ',"se":', fa(cm("seComp.")), ',"lower":', fa(cm("lower.Comp.")), ',"upper":', fa(cm("upper.Comp.")),
        ',"z":', fa(cm("statistic.Comp.")), ',"p":', fa(cm("pval.Comp.")), '},"combinations":{"est":', fa(cm("Comb.")), ',"se":', fa(cm("seComb.")),
        ',"lower":', fa(cm("lower.Comb.")), ',"upper":', fa(cm("upper.Comb.")), ',"p":', fa(cm("pval.Comb.")), '}}')
    }
    nc <- "null"
    if (x$s == 1) {
      net <- suppressWarnings(netmeta(TE, seTE, treat1, treat2, studlab, level.ma = level, warn = FALSE))
      y <- suppressWarnings(netcomb(net, inactive = inactive, tau.preset = tp))
      nc <- f(max(abs(c(y$Comp.common - x$Comp.common, y$Comp.random - x$Comp.random, y$seComp.random - x$seComp.random)), na.rm = TRUE))
    }
    paste0('"comps":', s(x$comps), ',"trts":', s(x$trts), ',"comps_unident":', if (is.null(x$comps.unident)) "[]" else s(x$comps.unident), ',',
      blk("common"), ',', blk("random"),
      ',"Q_additive":', f(x$Q.additive), ',"df_Q_additive":', f(x$df.Q.additive), ',"pval_Q_additive":', f(x$pval.Q.additive),
      ',"tau":', f(x$tau), ',"I2":', f(x$I2), ',"lower_I2":', f(x$lower.I2), ',"upper_I2":', f(x$upper.I2),
      ',"Q_standard":', f(x$Q.standard), ',"df_Q_standard":', f(x$df.Q.standard), ',"pval_Q_standard":', f(x$pval.Q.standard),
      ',"Q_diff":', f(x$Q.diff), ',"df_Q_diff":', f(x$df.Q.diff), ',"pval_Q_diff":', f(x$pval.Q.diff),
      ',"network":{"k":', x$k, ',"m":', x$m, ',"n":', x$n, ',"d":', x$d, ',"c":', x$c, ',"s":', x$s, '}',
      ',"netcomb_maxdiff":', nc)
  }, silent = TRUE)
  head <- paste0('{"id":"', id, '","setting":"', st, '","level":', level, ',"tau_preset":', if (is.null(tp)) "null" else tp, ',"inactive":', if (is.null(inactive)) "null" else paste0('"', inactive, '"'), ',', inp)
  if (inherits(r, "try-error")) cat("ALMCNMA", paste0(head, ',"error":', s(gsub("[\\r\\n]+", " ", as.character(r))), '}'), "\\n")
  else cat("ALMCNMA", paste0(head, ',', r, '}'), "\\n")
}
data(Linde2016); data(Linde2015)
L <- Linde2016
#--CHUNK--
one("Linde2016", as.character(L$id), L$treat1, L$treat2, L$lnOR, L$selnOR, "placebo")
face <- subset(Linde2016, id %in% c(16, 24, 49, 118))
#--CHUNK--
one("Linde2016-face", as.character(face$id), face$treat1, face$treat2, face$lnOR, face$selnOR, "placebo")
ids <- sort(unique(L$id))
#--CHUNK--
for (j in 0:4) { keep <- L$id %in% ids[seq_along(ids) %% 5 != j]; one(paste0("Linde2016-drop", j), as.character(L$id[keep]), L$treat1[keep], L$treat2[keep], L$lnOR[keep], L$selnOR[keep], "placebo") }
#--CHUNK--
for (o in c("resp", "remi", "loss", "loss.ae", "ae")) {
  p <- suppressWarnings(pairwise(list(treatment1, treatment2, treatment3), event = list(get(paste0(o, "1")), get(paste0(o, "2")), get(paste0(o, "3"))),
    n = list(n1, n2, n3), studlab = id, data = Linde2015, sm = "OR"))
  ok <- tapply(!is.na(p$TE) & !is.na(p$seTE) & p$seTE > 0, p$studlab, all)
  p <- p[p$studlab %in% names(ok)[ok], ]
  one(paste0("Linde2015-", o), as.character(p$studlab), p$treat1, p$treat2, p$TE, p$seTE, "Placebo")
}`];
  for (const t of typedInputs()) {
    const col = (k, fn) => vec(t.rows.map((r) => r[k]), fn);
    out.push(`#--CHUNK--\none(${rstr(t.id)}, ${col(0, rstr)}, ${col(1, rstr)}, ${col(2, rstr)}, ${col(3, (v) => v.toPrecision(17))}, ${col(4, (v) => v.toPrecision(17))}, ${t.inactive ? rstr(t.inactive) : 'NULL'})`);
  }
  out.push('#--CHUNK--\ncat("ALMEND\\n")');
  const text = out.join('\n') + '\n';
  // --only=id,...: just those inputs (a re-run of single cases; the fixture keeps the full program's md5).
  const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  if (!full && only.length) {
    const parts = text.split('\n#--CHUNK--\n');
    return [parts[0], ...parts.slice(1).filter((c) => only.some((id) => c.startsWith(`one(${rstr(id)},`))), 'cat("ALMEND\\n")'].join('\n#--CHUNK--\n') + '\n';
  }
  return text;
}
if (process.argv.includes('--print-r')) { process.stdout.write(program()); process.exit(0); }
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
// --from=a.txt,b.txt: outputs of the full program and of --only re-runs; a later file adds or replaces cases.
const texts = arg('from') ? arg('from').split(',').map((f) => fs.readFileSync(f, 'utf8')) : [execFileSync('Rscript', ['-e', program(true)], { encoding: 'utf8', maxBuffer: 1 << 28 })];
if (!texts.every((t) => /^ALMEND\s*$/m.test(t))) throw Error('An R output is incomplete (no ALMEND line).');
const ver = texts[0].match(/ALMVER (\S+) (\S+) (\S+)/);
if (!texts.every((t) => t.match(/ALMVER (\S+) (\S+) (\S+)/)[0] === ver[0])) throw Error('R outputs come from different versions.');
const byKey = new Map();
for (const t of texts) for (const l of t.split('\n')) if (l.startsWith('ALMCNMA ')) { const c = JSON.parse(l.slice(8)); byKey.set(c.id + ' ' + c.setting, c); }
const cases = [...byKey.values()];
const expected = (typedInputs().length + 12) * 2; // + Linde2016, its face subset, 5 drop subsets, 5 Linde2015 outcomes
if (cases.length !== expected) throw Error(`Expected ${expected} fits, got ${cases.length}.`);
const fixture = {
  provenance: { generator: 'hub/shared/tests/_cnma_multiarm_gen.mjs', R: ver[1], netmeta: ver[2], meta: ver[3],
    data: 'netmeta 3.4 Linde2016 and Linde2015 (netmeta_3.4-0.tgz); page fixtures from hub/shared/tests/unit/p19-batch2-reference.json; panel example from component-nma/index.html',
    netmeta_tgz_md5: md5(fs.readFileSync(tgz)), p19_batch2_md5: md5(p19Text), script_md5: md5(program(true)),
    call: 'discomb(TE, seTE, treat1, treat2, studlab, inactive, level.ma, tau.preset); S1: level.ma 0.95; S2: level.ma 0.9, tau.preset 0.15' },
  cases };
fs.mkdirSync(path.join(here, 'fixtures'), { recursive: true });
fs.writeFileSync(path.join(here, 'fixtures/cnma-multiarm-reference.json'), JSON.stringify(fixture, null, 1) + '\n');
console.log('cases', cases.length, 'errors', cases.filter((c) => c.error).length);
