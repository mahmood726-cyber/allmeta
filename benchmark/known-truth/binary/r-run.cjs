// Real R (the repository's WebAssembly R bundle: metafor 4.8-0, meta 8.3-0) on the first repetitions of each cell.
// Serve the repository root first:  python3 -m http.server 8141   then
// NODE_PATH=<dir with playwright> node r-run.cjs --from 1 --to 500 --out DIR [--cells 1,2] [--worker 0 --of 1] [--glmm 1]
'use strict';
const fs = require('fs'), path = require('path'), { chromium } = require('playwright'), { GRID, dataset } = require('./sim.cjs');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const from = +arg('from', 1), to = +arg('to', 500), out = arg('out', '/home/user/kt-out-r'), port = arg('port', '8141'), glmm = arg('glmm', null), w = +arg('worker', 0), of = +arg('of', 1);
const conds = arg('conditions', null) ? JSON.parse(fs.readFileSync(arg('conditions'), 'utf8')) : GRID, pick = arg('cells', null) ? arg('cells').split(',').map(Number) : null;
const CALLS = glmm ? `
  list(glmm_umfs = g(rma.glmm(measure="OR", ai=e1, n1i=n1, ci=e0, n2i=n0, data=x, model="UM.FS")),
       glmm_cmal = g(rma.glmm(measure="OR", ai=e1, n1i=n1, ci=e0, n2i=n0, data=x, model="CM.AL")))` : `
  mb <- tryCatch(metabin(e1, n1, e0, n0, data=x, sm="OR"), error=function(e) NULL)
  mh <- tryCatch(metabin(e1, n1, e0, n0, data=x, sm="OR", method.random.ci="HK"), error=function(e) NULL)
  na <- c(NA, NA, NA)
  list(rma_default = g(rma(measure="OR", ai=e1, n1i=n1, ci=e0, n2i=n0, data=x)),
       rma_knha = g(rma(measure="OR", ai=e1, n1i=n1, ci=e0, n2i=n0, data=x, test="knha")),
       rma_mh = g(rma.mh(measure="OR", ai=e1, n1i=n1, ci=e0, n2i=n0, data=x)),
       rma_peto = g(rma.peto(ai=e1, n1i=n1, ci=e0, n2i=n0, data=x)),
       metabin_common = if (is.null(mb)) na else c(mb$TE.common, mb$lower.common, mb$upper.common),
       metabin_random = if (is.null(mb)) na else c(mb$TE.random, mb$lower.random, mb$upper.random),
       metabin_random_hk = if (is.null(mh)) na else c(mh$TE.random, mh$lower.random, mh$upper.random))`;
const script = (csv) => `suppressMessages({library(metafor); library(meta)})
d <- read.csv(text="${csv}")
g <- function(expr) tryCatch({ r <- suppressWarnings(expr); c(as.numeric(r$beta)[1], r$ci.lb[1], r$ci.ub[1]) }, error=function(e) c(NA, NA, NA))
one <- function(x) { suppressWarnings({${CALLS}
}) }
res <- lapply(split(d, d$rep), function(x) tryCatch(one(x), error=function(e) { cat("ERRREP", x$rep[1], conditionMessage(e), "\\n"); list() }))
for (r in names(res)) for (m in names(res[[r]])) { v <- suppressWarnings(as.numeric(res[[r]][[m]])); if (length(v) != 3) v <- c(NA, NA, NA); cat(r, m, formatC(v, digits=8, format="g"), "\\n") }
cat("VERSIONS", as.character(packageVersion("metafor")), as.character(packageVersion("meta")), R.version.string, "\\n")`;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(), p = await b.newPage();
  await p.goto('http://localhost:' + port + '/analyse-my-data/index.html');
  for (const c of (arg('reverse', null) ? conds.slice().reverse() : conds)) {
    if ((c.id - 1) % of !== w || (pick && !pick.includes(c.id))) continue;
    const file = path.join(out, `rcell-${c.id}-${from}-${to}${glmm ? '-glmm' : ''}.json`); if (fs.existsSync(file)) continue;
    let csv = 'rep,e1,n1,e0,n0\\n';
    for (let rep = from; rep <= to; rep++) for (const r of dataset(c, rep)) csv += `${rep},${r.e1},${r.n1},${r.e0},${r.n0}\\n`;
    const t = Date.now(), r = await p.evaluate(async (s) => await window.AlmWebR.runR({ script: s, packages: ['metafor', 'meta'] }), script(csv));
    if (!r.ok) { console.error('cell', c.id, 'R ERROR', String(r.error).slice(0, 300)); continue; }
    const res = { cell: c, from, to, methods: {}, versions: null };
    for (const line of r.stdout.split('\n')) { const f = line.trim().split(/\s+/); if (f[0] === 'VERSIONS') { res.versions = f.slice(1).join(' '); continue; } if (f[0] === 'ERRREP') { (res.errors = res.errors || []).push(f.slice(1).join(' ')); continue; } if (f.length < 5) continue;
      const M = res.methods[f[1]] = res.methods[f[1]] || { est: [], lo: [], hi: [] }, i = +f[0] - from, num = (x) => x === 'NA' || x === 'NaN' ? null : x === 'Inf' ? 'Inf' : x === '-Inf' ? '-Inf' : +x; M.est[i] = num(f[2]); M.lo[i] = num(f[3]); M.hi[i] = num(f[4]); }
    if (!res.versions) { console.error('cell', c.id, 'output incomplete'); continue; }
    fs.writeFileSync(file, JSON.stringify(res)); console.log('cell', c.id, ((Date.now() - t) / 1000).toFixed(1) + 's', res.versions);
  }
  await b.close();
})();
