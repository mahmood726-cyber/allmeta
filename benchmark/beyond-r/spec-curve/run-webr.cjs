// Replays every specification of shared/multiverse-view.js enumerateFull() in real R (WebR, metafor) and writes reference.json
// (datasets + R results) that hub/shared/tests/unit/spec-curve-r.test.mjs compares with the engine at 1e-6.
// usage: node run-webr.cjs   (needs playwright, a free port 8116, and the repo root as cwd of a static server)
const { chromium } = require('playwright'), { spawn } = require('child_process'), path = require('path'), fs = require('fs');
const root = path.resolve(__dirname, '../../..'), PORT = 8116;
global.AlmMaCore = require(root + '/shared/ma-core.js'); global.AlmTrimFill = require(root + '/shared/trimfill.js');
const M = require(root + '/shared/multiverse-view.js'), DS = require('./datasets.cjs');
const R = (specs) => `suppressPackageStartupMessages(library(metafor))
ctl <- list(threshold = 1e-10, tol = 1e-14, maxiter = 2000)
for (ds in names(D)) {
  d <- D[[ds]]; yi <- d$yi; vi <- d$vi; lab <- d$label
  for (sp in d$specs) {
    use <- lab %in% unlist(sp$members); if (!is.null(sp$left) && !is.na(sp$left)) use <- use & lab != sp$left
    y <- yi[use]; v <- vi[use]
    out <- try({
      if (sp$adjust == "none") { f <- rma(y, v, method = sp$estimator, test = if (sp$ci == "hksj") "knha" else "z", control = ctl); c(f$beta[1], f$ci.lb, f$ci.ub) }
      else if (sp$adjust == "trimfill") { f <- rma(y, v, method = sp$estimator, control = ctl); t <- trimfill(f, estimator = "L0"); c(t$beta[1], t$ci.lb, t$ci.ub, t$k0) }
      else { x <- if (sp$adjust == "PET") sqrt(v) else v; f <- rma(y, v, mods = ~ x, method = "FE"); c(f$beta[1], f$ci.lb[1], f$ci.ub[1]) }
    }, silent = TRUE)
    if (inherits(out, "try-error")) cat(sprintf("R|%s|%d|ERR\\n", ds, sp$i)) else cat(sprintf("R|%s|%d|%s\\n", ds, sp$i, paste(sprintf("%.12g", out), collapse = "|")))
  }
}`;
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', root], { stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 1200));
  const b = await chromium.launch(), p = await b.newPage(); await p.goto(`http://localhost:${PORT}/analyse-my-data/index.html`);
  const payload = {}, engine = {};
  for (const [name, st] of Object.entries(DS)) {
    const f = M.enumerateFull(st, { minN: name.startsWith('Artificial') ? 100 : 5000 }), mem = Object.fromEntries(f.subsets.map((s) => [s.name, s.labels]));
    engine[name] = f;
    payload[name] = { yi: st.map((s) => s.yi), vi: st.map((s) => s.vi), label: st.map((s) => s.label),
      specs: f.specs.map((s, i) => ({ i, adjust: s.adjust, estimator: s.estimator, ci: s.ci, left: s.left, members: mem[s.inclusion] })) };
  }
  const js = 'D <- jsonlite::fromJSON(' + JSON.stringify(JSON.stringify(payload)) + ', simplifyVector = FALSE)\n';
  // fromJSON needs jsonlite; avoid it: build R lists directly
  const lit = (n, d) => `list(yi=c(${d.yi.map((x) => x.toPrecision(17)).join(',')}), vi=c(${d.vi.map((x) => x.toPrecision(17)).join(',')}), label=c(${d.label.map((x) => JSON.stringify(x)).join(',')}), specs=list(${d.specs.map((s) => `list(i=${s.i}, adjust=${JSON.stringify(s.adjust)}, estimator=${JSON.stringify(s.estimator)}, ci=${JSON.stringify(s.ci)}, left=${s.left === null ? 'NA_character_' : JSON.stringify(s.left)}, members=list(${s.members.map((x) => JSON.stringify(x)).join(',')}))`).join(',')}))`;
  const script = 'D <- list(' + Object.entries(payload).map(([n, d]) => `${JSON.stringify(n)} = ${lit(n, d)}`).join(',\n') + ')\n' + R();
  const res = await p.evaluate(async (s) => await window.AlmWebR.runR({ script: s, packages: ['metafor'] }), script);
  if (!res.ok) { console.error(res.error); process.exitCode = 1; } else {
    const out = {}, tol = 1e-6; let n = 0, ok = 0, bad = [], errs = 0;
    for (const l of res.stdout.split('\n')) { if (!l.startsWith('R|')) continue; const q = l.split('|'); const ds = q[1], i = +q[2]; (out[ds] = out[ds] || {})[i] = q[3] === 'ERR' ? null : q.slice(3).map(Number); }
    for (const [name, f] of Object.entries(engine)) f.specs.forEach((s, i) => { const r = out[name][i]; n++; if (!r) { errs++; bad.push([name, i, 'R error', s.adjust, s.estimator]); return; }
      const d = Math.max(Math.abs(r[0] - s.est), Math.abs(r[1] - s.lo), Math.abs(r[2] - s.hi), s.adjust === 'trimfill' ? Math.abs(r[3] - s.k0) : 0); if (d <= tol) ok++; else bad.push([name, i, d, s.adjust, s.estimator, s.ci, s.inclusion, s.left]); });
    fs.writeFileSync(path.join(__dirname, 'reference.json'), JSON.stringify({ versions: res.versions, tolerance: tol, datasets: DS, minN: { artificial: 100, other: 5000 }, r: out }));
    console.log(`R ${JSON.stringify(res.versions)}: ${ok}/${n} specifications equal (tolerance ${tol}); R errors ${errs}`); bad.slice(0, 25).forEach((x) => console.log('  DIFF', JSON.stringify(x)));
    fs.writeFileSync(path.join(__dirname, 'last-run.txt'), `${ok}/${n}\n`);
  }
  await b.close(); srv.kill();
})();
