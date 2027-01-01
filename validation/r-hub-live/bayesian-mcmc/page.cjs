// (1) The real page hook window.__almMCMC (Playwright): summaries and R-hat of a seeded multi-chain run.
// (2) The page's own gibbs()/summary()/rhat() source, cut out of index.html and evaluated in Node, re-run with the same seeds so that the
//     draws are available to R (for the Monte Carlo standard errors). The two must agree exactly (checked, key sameRun).
const fs = require('fs'), path = require('path');
const { withPage } = require('../lib/pw.cjs');
const C = require('./cases.json');
const html = fs.readFileSync(path.resolve(__dirname, '../../../bayesian-mcmc/index.html'), 'utf8');
const a = html.indexOf('function mulberry32'), b = html.indexOf('// Convergence gate');
if (a < 0 || b < a) throw new Error('page layout changed: cannot cut out gibbs()');
const CODE = html.slice(a, b) + '; return { gibbs, summary, rhat };';
(async () => {
  const out = {}, draws = {};
  await withPage('bayesian-mcmc/index.html', async (page) => {
    await page.waitForFunction(() => typeof window.__almMCMC === 'function');
    for (const d of C.data) for (const p of C.priors) {
      const key = d.name + '|' + p.name;
      const rows = d.te.map((t, i) => ({ te: t, se: d.se[i] }));
      const o = { chains: C.chains, iter: C.iter, burn: C.burn, tauPrior: p.scale, priorType: p.type, seed: C.seed };
      const r = await page.evaluate(([rows, o]) => window.__almMCMC(rows, o), [rows, o]);
      // same browser engine (Math.cos/log can differ in the last bit between Node and Chromium, and a Gibbs run amplifies that)
      const { ch, sm, st } = await page.evaluate(([code, rows, C, p]) => {
        const E = new Function(code)();
        const ch = []; for (let c = 0; c < C.chains; c++) ch.push(E.gibbs(rows, C.iter, C.burn, p.scale, (C.seed + c * 0x9E3779B1) >>> 0, p.type));
        const muAll = ch.flatMap(c => c.mu), tauAll = ch.flatMap(c => c.tau);
        return { ch: ch.map(c => ({ mu: c.mu, tau: c.tau })), sm: E.summary(muAll), st: E.summary(tauAll) };
      }, [CODE, rows, C, p]);
      out[key] = { mu_mean: r.mu.mean, mu_sd: r.mu.sd, tau_mean: r.tau.mean, tau_sd: r.tau.sd, rhat_mu: r.rhatMu, rhat_tau: r.rhatTau,
                   sameRun: sm.mean === r.mu.mean && st.mean === r.tau.mean && st.sd === r.tau.sd };
      draws[key] = { mu: ch.map(c => c.mu), tau: ch.map(c => c.tau) };
    }
  });
  fs.writeFileSync(path.join(process.env.FRESH, 'draws.json'), JSON.stringify(draws));
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
