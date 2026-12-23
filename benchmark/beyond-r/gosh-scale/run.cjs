// GOSH at scale: page (Chromium) vs metafor::gosh (real WebR), same k and number of subsets, plus parity on identical subsets.
// Usage (from repo root, page server on $PORT serving the repo root):
//   PORT=8114 NODE_PATH=/opt/node-tools/node_modules node benchmark/beyond-r/gosh-scale/run.cjs   [EXACT_MAX_FE=26 EXACT_MAX_DL=24 R_BIG=1]
// Not a CI spec. Timings are wall-clock on a shared 4-core cloud container (other jobs running): read them as orders of magnitude.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const D = require('./data.cjs'), E = require('../../../gosh/exact-enum.js');
const PORT = process.env.PORT || 8114, BASE = `http://localhost:${PORT}`;
const REPS = 5, KS = [15, 20, 30], NS = [1000, 10000, 100000];
const med = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
const out = { when: new Date().toISOString(), env: { node: process.version, cores: require('os').cpus().length, note: 'shared container; native Rscript not installed, R side is WebR (R compiled to WebAssembly), slower than native R' }, page: [], pageExact: [], engine: [], r: [], parity: [], enumCheck: null };

async function pageTimings(b) {
  const p = await b.newPage(); await p.goto(`${BASE}/gosh/index.html`);
  for (const model of ['FE', 'DL']) for (const k of KS) {
    const txt = D.text(D.make(k));
    for (const n of (k === 15 ? [0] : NS)) {
      const times = [];
      for (let r = 0; r < REPS + 1; r++) {
        const t = await p.evaluate(({ txt, n, model }) => {
          document.getElementById('src').value = txt; document.getElementById('model').value = model;
          if (n) { document.getElementById('n-sample').value = n; document.getElementById('enum-mode').value = 'sample'; }
          const t0 = performance.now(); document.getElementById('btn-run').click(); return performance.now() - t0;
        }, { txt, n, model });
        if (r > 0) times.push(t); // first run is warm-up
      }
      const info = await p.evaluate(() => { const l = window._almLastGosh(); return { n: l.n_subsets, sampled: l.sampled }; });
      out.page.push({ model, k, requested: n || null, subsets: info.n, sampled: info.sampled, median_ms: Math.round(med(times)), min_ms: Math.round(Math.min(...times)), max_ms: Math.round(Math.max(...times)), reps: REPS });
      console.log('page', model, k, n, Math.round(med(times)), 'ms', info.n);
    }
  }
  // page exact streaming through the UI (worker), k = 20, 22
  for (const model of ['FE', 'DL']) for (const k of [20, 22]) {
    await p.evaluate(({ txt, model }) => { document.getElementById('src').value = txt; document.getElementById('model').value = model; document.getElementById('enum-mode').value = 'exact'; }, { txt: D.text(D.make(k)), model });
    const t0 = Date.now();
    await p.evaluate(() => document.getElementById('btn-run').click());
    await p.waitForFunction(() => { const l = window._almLastGosh(); return l && l.enumeration === 'exact-streamed'; }, null, { timeout: 600000 });
    const ms = Date.now() - t0, n = await p.evaluate(() => window._almLastGosh().n_subsets);
    out.pageExact.push({ model, k, subsets: n, wall_ms: ms }); console.log('page exact', model, k, n, ms);
  }
  await p.close();
}
function engineTimings() {
  const maxFE = +(process.env.EXACT_MAX_FE || 26), maxDL = +(process.env.EXACT_MAX_DL || 24);
  for (const model of ['FE', 'DL']) for (const k of [20, 22, 24, 26, 28, 30]) {
    if (k > (model === 'FE' ? maxFE : maxDL)) continue;
    const rows = D.make(k), t = Date.now(), r = E.run(rows.map(x => x.te), rows.map(x => x.se), model, {});
    out.engine.push({ model, k, subsets: r.n_subsets, wall_ms: Date.now() - t, main_ms: r.timing.main_ms, quantile_ms: r.timing.quantile_ms }); console.log('engine', model, k, Date.now() - t);
  }
}
const num = x => (x === null || x === undefined || !isFinite(x)) ? 'NA' : Number(x).toPrecision(17);
async function rSide(b) {
  const p = await b.newPage(); await p.goto(`${BASE}/analyse-my-data/index.html`);
  const run = async script => { const r = await p.evaluate(async s => await window.AlmWebR.runR({ script: s, packages: ['metafor'] }), script); if (!r.ok) throw new Error(r.error); return r; };
  const ver = (await run('cat("metafor", as.character(packageVersion("metafor")), "\\n")')).stdout.trim(); out.env.metafor = ver;
  const ns = process.env.R_BIG ? [...NS, 1000000] : NS;
  for (const model of ['FE', 'DL']) for (const k of KS) {
    const rows = D.make(k), setup = `suppressPackageStartupMessages(library(metafor))\nyi <- c(${rows.map(r => r.te).join(',')}); sei <- c(${rows.map(r => r.se).join(',')})\nres <- rma(yi, sei=sei, method="${model}")\n`;
    for (const n of (k === 15 ? [32767] : ns)) {
      const w0 = Date.now();
      const r = await run(setup + `t <- system.time(g <- gosh(res, subsets=${n}, progbar=FALSE)); cat("R_ELAPSED", t[["elapsed"]], nrow(g$res), "\\n")`);
      const m = /R_ELAPSED ([\d.]+) (\d+)/.exec(r.stdout);
      out.r.push({ model, k, requested: n, subsets: +m[2], gosh_elapsed_s: +m[1], wall_s: (Date.now() - w0) / 1000 }); console.log('R', model, k, n, m[1], 's');
    }
  }
  // R enumerates every subset when 2^k - 1 <= 1e6: compare its full k = 15 enumeration with the exact engine (independent of any sampling)
  for (const model of ['FE', 'DL']) {
    const rows = D.make(15), r = await run(`suppressPackageStartupMessages(library(metafor))\nyi <- c(${rows.map(r => r.te).join(',')}); sei <- c(${rows.map(r => r.se).join(',')})\nres <- rma(yi, sei=sei, method="${model}")\ng <- gosh(res, subsets=32767, progbar=FALSE)$res\ncat("ENUM", nrow(g), format(mean(g$estimate), digits=17), format(min(g$estimate), digits=17), format(max(g$estimate), digits=17), format(mean(g$I2), digits=17), "\\n")`);
    const m = /ENUM (\d+) (\S+) (\S+) (\S+) (\S+)/.exec(r.stdout), e = E.run(rows.map(x => x.te), rows.map(x => x.se), model, {});
    const R = { n: +m[1], mean: +m[2], min: +m[3], max: +m[4], i2: +m[5] };
    out.enumCheck = out.enumCheck || {}; out.enumCheck[model] = { r: R, engine: { n: e.n_subsets, mean: e.mean_est, min: e.min_est, max: e.max_est, i2: e.mean_i2 },
      max_abs_diff: Math.max(Math.abs(R.mean - e.mean_est), Math.abs(R.min - e.min_est), Math.abs(R.max - e.max_est), Math.abs(R.i2 - e.mean_i2)) };
    console.log('enum', model, out.enumCheck[model].max_abs_diff);
  }
  await p.close(); return;
}
async function parity(b) {
  const p = await b.newPage(); await p.goto(`${BASE}/gosh/index.html`); let q;
  for (const model of ['FE', 'DL']) for (const k of KS) {
    if (q) await q.close(); q = await b.newPage(); await q.goto(`${BASE}/analyse-my-data/index.html`);
    const rows = D.make(k), txt = D.text(rows);
    let pts = await p.evaluate(({ txt, model }) => { const r = window.__almGoshValidationRun(txt, model, 2000); return r.points.map(x => ({ m: x.members, mu: x.mu, I2: x.I2, tau2: x.tau2 === undefined ? null : x.tau2 })); }, { txt, model });
    if (pts.length > 2000) { const step = Math.ceil(pts.length / 2000); pts = pts.filter((_, i) => i % step === 0); } // k = 15 enumerates 32,767 subsets; every 17th goes to R
    const subs = pts.map(x => `c(${x.m.join(',')})`).join(',');
    const script = `suppressPackageStartupMessages(library(metafor))
yi <- c(${rows.map(r => r.te).join(',')}); sei <- c(${rows.map(r => r.se).join(',')})
S <- list(${subs}); MU <- c(${pts.map(x => num(x.mu)).join(',')}); I2 <- c(${pts.map(x => num(x.I2)).join(',')}); T2 <- c(${pts.map(x => num(x.tau2)).join(',')})
d <- matrix(0, length(S), 3)
for (i in seq_along(S)) { s <- S[[i]]; f <- rma(yi[s], sei=sei[s], method="${model}", control=list(threshold=1e-10))
  i2 <- if (is.null(f$I2) || is.na(f$I2)) 0 else f$I2
  d[i,] <- c(abs(f$beta[1] - MU[i]), abs(i2 - I2[i]), if (is.na(T2[i])) 0 else abs(f$tau2 - T2[i])) }
cat("PARITY", length(S), format(max(d[,1]), digits=6), format(max(d[,2]), digits=6), format(max(d[,3]), digits=6), "\\n")`;
    const r = await q.evaluate(async s => await window.AlmWebR.runR({ script: s, packages: ['metafor'] }), script);
    if (!r.ok) throw new Error(r.error);
    const m = /PARITY (\d+) (\S+) (\S+) (\S+)/.exec(r.stdout);
    out.parity.push({ model, k, subsets: +m[1], max_abs_diff_mu: +m[2], max_abs_diff_I2_percent: +m[3], max_abs_diff_tau2: +m[4], pass_1e8: Math.max(+m[2], +m[3], +m[4]) <= 1e-8 }); console.log('parity', model, k, m.slice(1).join(' '));
  }
  await p.close(); await q.close();
}
const save = () => fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(out, null, 2));
(async () => {
  const b = await chromium.launch();
  if (process.env.ONLY === 'parity') { Object.assign(out, JSON.parse(fs.readFileSync(path.join(__dirname, 'results.json')))); out.parity = []; await parity(b); save(); await b.close(); return; }
  await pageTimings(b); engineTimings(); save();
  await rSide(b); save();
  await parity(b); save();
  await b.close(); console.log('written');
})();
