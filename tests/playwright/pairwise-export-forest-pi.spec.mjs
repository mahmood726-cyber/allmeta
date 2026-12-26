import { test, expect } from '@playwright/test';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Requirement (review of #906, round 7): the forest plots of the exported R script draw the prediction interval the page
// reports: theta +/- t(k-1) * sqrt(tau2 + SE^2), SE the conventional SE (pred, section 2.2).
// Defect guarded: the plots used forest(res, addpred = TRUE) and, for Freeman-Tukey, segments() of predict(res).
// predict() gives the interval of the fit: qnorm under test = "z" (with tau2 = 0 it equals the CI) and the Knapp-Hartung
// SE under test = "adhoc". Codex's case: PFT 1/10, 100/1000, 30/300, DL, no HKSJ: the plot showed 7.15-10.50% while
// the page shows 5.39-12.73%.
// How it is checked: the exported script is run in R (sections 1 to 3) with graphics::segments traced before metafor is
// loaded; every horizontal line drawn below the studies (y < 0) is a prediction interval, on the axis of the plot
// (yi for forest(), the back-transformed scale for the PFT study-level forest). Each must equal pred or bt(pred), and
// pred must equal the page's interval.
const CASES = [
  { what: 'PFT 1/10, 100/1000, 30/300, DL, no HKSJ', demo: 'MORTALITY_RATE', measure: 'PFT', hksj: false,
    rows: [{ name: 'A', events: 1, n: 10 }, { name: 'B', events: 100, n: 1000 }, { name: 'C', events: 30, n: 300 }] },
  // tau2 = 0: the z-based interval of predict() would equal the CI
  { what: 'OR, DL, HKSJ', demo: 'SGLT2_ACM', measure: 'OR', hksj: true,
    rows: [[30, 100, 32, 100], [28, 100, 30, 100], [35, 100, 33, 100], [25, 100, 30, 100]].map(([a, b, c, d], i) =>
      ({ name: `S${i + 1}`, events_t: a, n_t: b, events_c: c, n_c: d })) },
];
const PRELUDE = `.pi_segs <- list()
invisible(trace(graphics::segments, quote(if (length(y0) == 1 && length(y1) == 1 && length(x0) == 1 && length(x1) == 1 &&
  isTRUE(y0 == y1) && isTRUE(y0 < 0) && isTRUE(x0 != x1)) .GlobalEnv$.pi_segs[[length(.GlobalEnv$.pi_segs) + 1]] <- c(x0, x1)),
  print = FALSE, where = asNamespace("graphics")))
`;
const EPILOGUE = `
cat("PI_PRED", format(c(pred$pi.lb, pred$pi.ub), digits = 15), "\\n")
cat("PI_BT", format(c(bt(pred$pi.lb), bt(pred$pi.ub)), digits = 15), "\\n")
for (s in .pi_segs) cat("PI_SEG", format(s, digits = 15), "\\n")
`;

function rscript() {
  for (const c of [process.env.RSCRIPT, 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe', 'Rscript']) {
    if (!c) continue;
    if (spawnSync(c, ['-e', 'library(metafor)'], { encoding: 'utf8' }).status === 0) return c;
  }
  return null;
}
function runR(R, code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-pi-'));
  try {
    const f = path.join(dir, 's.R');
    fs.writeFileSync(f, code, 'utf8');
    return spawnSync(R, ['--vanilla', f], { cwd: dir, encoding: 'utf8', timeout: 300000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function exportFor(page, c) {
  await page.evaluate(d => loadDemoDataset(d), c.demo);
  await page.waitForTimeout(300);
  return page.evaluate(async c => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    document.getElementById('studyTableBody').innerHTML = '';
    c.rows.forEach(r => addStudyRow(r));
    updateDataSummary();
    AppState.settings.effectMeasure = c.measure; AppState.settings.tau2Method = 'DL'; AppState.settings.hksj = c.hksj;
    const sel = document.getElementById('effectMeasureSelect') || document.getElementById('measureSelect'); if (sel) sel.value = c.measure;
    const t = document.getElementById('tau2MethodSelect'); if (t) t.value = 'DL';
    const h = document.getElementById('hksjCheckbox'); if (h) h.checked = c.hksj;
    const prev = AppState.results; runAnalysis();
    for (let i = 0; i < 300 && (!AppState.results || AppState.results === prev || !AppState.results.pooled); i++) await w(100);
    await w(800);
    const e = AppState.results;
    // the main R script (some copies show a short script in the Code tab; the full one is generateRCode's)
    const code = generateRCode(e, { method: AppState.settings.tau2Method, hksj: AppState.settings.hksj });
    return { measure: e.measure, k: e.studies.length, hksj: !!e.hksj, pi: [e.pi.standard.lower, e.pi.standard.upper], code };
  }, c);
}

const P = '/Pairwiseai/', B = 'TruthCert-PairwisePro-v1.0-', E = 'e156-submission/assets/';
// (the e156-submission copy of fast.html loads app.js from its own folder, which has none, so it does not run)
const BUILDS = [`${B}bundle.html`, `${B}fast.html`, `${B}dist.html`, `${B}min.html`, `${B}optimized.html`, 'pairwise-pro-v2_2_evalue (5).html',
  `${E}Main screen.html`, `${E}${B}bundle.html`, `${E}${B}dist.html`, `${E}${B}min.html`, `${E}${B}optimized.html`,
  `${E}pairwise-pro-v2_2_evalue (5).html`];
for (const b of BUILDS) {
  test(`${b}: the exported forest plots draw the page's prediction interval`, async ({ page }) => {
    test.setTimeout(900000);
    const R = rscript();
    test.skip(!R, 'R with metafor was not found: the exported R was NOT run');
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('dialog', d => d.dismiss());
    await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
    await page.goto(P + encodeURI(b), { waitUntil: 'load' });
    await page.waitForFunction(() => typeof loadDemoDataset === 'function' && typeof runAnalysis === 'function');
    for (const c of CASES) {
      const g = await exportFor(page, c);
      expect([g.measure, g.k, g.hksj], c.what).toEqual([c.measure, c.rows.length, c.hksj]);
      expect(g.code, `${c.what}: R code`).toContain('# SECTION 4: HETEROGENEITY');
      // sections 1-3 (data, model, pred, forest plots)
      const out = runR(R, PRELUDE + g.code.split('# SECTION 4: HETEROGENEITY')[0] + EPILOGUE);
      expect(out.status, `${c.what}: R exit\n${(out.stderr || '').slice(-1500)}`).toBe(0);
      const nums = tag => [...out.stdout.matchAll(new RegExp(`^${tag}\\s+(\\S+)\\s+(\\S+)`, 'gm'))].map(m => [Number(m[1]), Number(m[2])]);
      const [pred] = nums('PI_PRED'), [bt] = nums('PI_BT'), segs = nums('PI_SEG');
      // pred is the page's interval (the e156-submission copies gave the page's on t with k - 2 df)
      expect(Math.abs(pred[0] - g.pi[0]) + Math.abs(pred[1] - g.pi[1]), `${c.what}: R pred ${pred} vs page ${g.pi}`).toBeLessThan(1e-8);
      // 3.1, 3.2, 3.5 and 3.6 each draw it, and nothing draws another interval
      expect(segs.length, `${c.what}: prediction intervals drawn ${JSON.stringify(segs)}`).toBe(4);
      for (const s of segs) {
        const on = want => Math.abs(s[0] - want[0]) + Math.abs(s[1] - want[1]) < 1e-8;
        expect(on(pred) || on(bt), `${c.what}: drew ${s}; pred ${pred}, bt(pred) ${bt}`).toBe(true);
      }
    }
    expect(errors, 'page errors').toEqual([]);
  });
}
