// B2 multilevel-ma: tests of each level by likelihood ratio, ML and REML fits, information
// criteria, level-specific I^2 and t inference with dfs = "contain", checked against
// metafor::rma.mv / anova / fitstats (fixture: multilevel-ma/tests/fixtures/b2_levels_reference.*).
// Run: node --test hub/shared/tests/unit/b2-multilevel-levels.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const APP = join(ROOT, 'multilevel-ma');
const ENGINE = join(APP, 'levels-engine.js');
const fixture = JSON.parse(readFileSync(join(APP, 'tests/fixtures/b2_levels_reference.json'), 'utf8'));

function engine() {
  assert.ok(existsSync(ENGINE), 'multilevel-ma/levels-engine.js is missing: the page has no level tests');
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(ENGINE, 'utf8'), ctx);
  return ctx.AlmMultilevelLevels;
}

// Tolerances (absolute): variance components, mu, SE and every CI bound 1e-5 (as requested);
// log-likelihoods, information criteria and LRT statistics 1e-6; p-values 1e-6;
// z and t statistics 1e-5 relative to max(1,|R|); I^2 (percent) 1e-4; counts exact.
const TOL = { sigma2_between: 1e-5, sigma2_within: 1e-5, mu: 1e-5, se: 1e-5, ci_lb: 1e-5, ci_ub: 1e-5,
  logLik: 1e-6, deviance: 1e-6, AIC: 1e-6, BIC: 1e-6, AICc: 1e-6, LRT: 1e-6, pval: 1e-6, parms: 0, df: 0,
  zval: 1e-5, tval: 1e-5, Q: 1e-8, between: 1e-4, within: 1e-4, total: 1e-4 };
function close(label, app, r) {
  if (r === null) return 0;
  const tol = TOL[label.split('.').pop()];
  assert.ok(tol !== undefined, 'no tolerance for ' + label);
  const scale = /zval|tval/.test(label) ? Math.max(1, Math.abs(r)) : 1;
  const diff = Math.abs(app - r);
  assert.ok(Number.isFinite(app) && diff <= tol * scale, `${label}: app ${app} vs R ${r} (|diff| ${diff})`);
  return diff;
}

test('level tests, ML/REML fits, fit statistics, t(dfs="contain") and level I^2 match metafor on 5 designs', () => {
  const E = engine();
  let checks = 0, maxVar = 0, maxCI = 0;
  for (const c of fixture.cases) {
    const a = E.analyse(c.rows);
    assert.equal(a.k, c.k); assert.equal(a.clusters, c.clusters);
    for (const m of ['REML', 'ML']) {
      const R = c[m], A = a[m];
      for (const mod of ['full', 'no_between', 'no_within']) {
        for (const [k, v] of Object.entries(R[mod])) {
          const d = close(`${c.id}.${m}.${mod}.${k}`, A[mod][k], v); checks++;
          if (/sigma2/.test(k)) maxVar = Math.max(maxVar, d);
          if (/ci_/.test(k)) maxCI = Math.max(maxCI, d);
        }
        // The engine's optimum is never worse than metafor's (relative 1e-12).
        assert.ok(A[mod].logLik >= R[mod].logLik - 1e-12 * Math.max(1, Math.abs(R[mod].logLik)), `${c.id} ${m} ${mod} logLik below R`);
      }
      for (const sec of ['t', 'lrt_between', 'lrt_within', 'I2']) {
        for (const [k, v] of Object.entries(R[sec])) { const d = close(`${c.id}.${m}.${sec}.${k}`, A[sec][k], v); checks++; if (/ci_/.test(k)) maxCI = Math.max(maxCI, d); }
      }
      for (const [k, v] of Object.entries(R.QE)) { close(`${c.id}.${m}.QE.${k === 'Q' ? 'Q' : k === 'df' ? 'df' : 'pval'}`, a.QE[k], v); checks++; }
      // 50:50 boundary mixture p is half the chi-square(1) p for a positive statistic.
      for (const s of ['lrt_between', 'lrt_within']) assert.equal(A[s].pval_mixture, A[s].LRT > 0 ? A[s].pval / 2 : 1);
    }
  }
  console.log(`# ${checks} checks; max |diff| variance components ${maxVar.toExponential(2)}, CI bounds ${maxCI.toExponential(2)}`);
});

test('boundary fits: a component estimated at zero gives LRT 0 and p 1 (as anova.rma)', () => {
  const E = engine();
  const zeroBetween = fixture.cases.find(c => c.id === 'synthetic_zero_between');
  const a = E.analyse(zeroBetween.rows);
  assert.equal(a.REML.full.sigma2_between, 0);
  assert.equal(a.REML.lrt_between.pval, 1);
  const zeroWithin = fixture.cases.find(c => c.id === 'page_example');
  assert.equal(E.analyse(zeroWithin.rows).ML.full.sigma2_within, 0);
});

test('refusals: too few rows, one cluster, no repeated effects, non-positive variance', () => {
  const E = engine();
  assert.throws(() => E.analyse([{ cluster: 1, y: 0, v: 1 }, { cluster: 2, y: 1, v: 1 }]), /three/);
  assert.throws(() => E.analyse([1, 2, 3].map(i => ({ cluster: 'a', y: i, v: 0.1 }))), /two clusters/);
  assert.throws(() => E.analyse([1, 2, 3].map(i => ({ cluster: i, y: i, v: 0.1 }))), /not identifiable/);
  assert.throws(() => E.analyse([{ cluster: 1, y: 0, v: 0 }, { cluster: 1, y: 1, v: 1 }, { cluster: 2, y: 1, v: 1 }]), /positive/);
});

test('page wiring: the level-test panel is mounted and adds no autosaved form field', () => {
  const html = readFileSync(join(APP, 'index.html'), 'utf8');
  assert.match(html, /<section id="alm-levels"[^>]*><\/section>/);
  assert.match(html, /<script src="levels-engine\.js"><\/script>\s*<script src="levels-ui\.js"><\/script>/);
  const ui = readFileSync(join(APP, 'levels-ui.js'), 'utf8');
  assert.doesNotMatch(ui, /createElement\(['"](input|select|textarea)/);
});

// Through the page: built-in example rows, click "Test each level", compare displayed values with R.
test('browser: the panel shows the REML and ML level tests for the page example', async t => {
  let chromium;
  try { chromium = createRequire(import.meta.url)('playwright').chromium; }
  catch { try { chromium = createRequire('/opt/node-tools/node_modules/')('playwright').chromium; } catch { t.skip('playwright not installed'); return; } }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
  const server = createServer((req, res) => {
    const p = normalize(join(ROOT, decodeURIComponent(req.url.split('?')[0])));
    if (!p.startsWith(ROOT) || !existsSync(p)) { res.writeHead(404); res.end(); return; }
    try { res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p)); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const exe = ['/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium/chrome-linux/chrome'].find(existsSync);
  let browser;
  try { browser = await chromium.launch(exe ? { executablePath: exe } : {}); }
  catch (e) {
    // The unit CI job installs the playwright package but no browser; close the server so the file ends, and say why.
    server.close();
    t.skip('no Chromium binary for playwright here: ' + String(e.message).split('\n')[0]);
    return;
  }
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/multilevel-ma/index.html`);
    await page.click('#alm-levels-run');
    await page.waitForFunction(() => document.getElementById('alm-levels-status').textContent === 'Level tests calculated.');
    const shown = await page.$$eval('#alm-levels-output [data-quantity]', els => Object.fromEntries(els.map(e => [e.dataset.quantity, Number(e.dataset.value)])));
    const R = fixture.cases.find(c => c.id === 'page_example');
    for (const m of ['REML', 'ML']) {
      close('page.' + m + '.sigma2_between', shown[m + '.sigma2_between'], R[m].full.sigma2_between);
      close('page.' + m + '.sigma2_within', shown[m + '.sigma2_within'], R[m].full.sigma2_within);
      close('page.' + m + '.LRT', shown[m + '.lrt_between.LRT'], R[m].lrt_between.LRT);
      close('page.' + m + '.pval', shown[m + '.lrt_between.pval'], R[m].lrt_between.pval);
      close('page.' + m + '.AICc', shown[m + '.full.AICc'], R[m].full.AICc);
      close('page.' + m + '.ci_lb', shown[m + '.ci_lb_t'], R[m].t.ci_lb);
      close('page.' + m + '.between', shown[m + '.I2_between'], R[m].I2.between);
    }
    // Editing the input clears the panel instead of leaving stale results.
    await page.fill('#src', '1, 0.3, 0.1\n1, 0.2, 0.1\n2, 0.4, 0.1');
    await page.waitForFunction(() => document.getElementById('alm-levels-output').childElementCount === 0);
    // A malformed row is refused with its line number.
    await page.fill('#src', '1, 0.3, 0.1\n1, 0.2abc, 0.1\n2, 0.4, 0.1');
    await page.click('#alm-levels-run');
    await page.waitForFunction(() => /Row 2/.test(document.getElementById('alm-levels-status').textContent));
  } finally { await browser.close(); server.close(); }
});
