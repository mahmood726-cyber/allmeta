'use strict';
// "Download R script" / "Verify in R (WebR)" for the Model Summary (r-model-check.js).
// The page is loaded with tests/p61_page.cjs (its own scripts in a Node vm); the script the page generates is run in
// a fresh Rscript, which must print MATCH n/n for the analysis the page shows.  node --test tests/r_model_check.test.cjs
// R: RSCRIPT env var, default "C:/Program Files/R/R-4.6.0/bin/Rscript.exe" (base R only; no package is loaded).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadPage } = require('./p61_page.cjs');
const PAGE = path.resolve(__dirname, '..');
const RSCRIPT = process.env.RSCRIPT || 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe';

const PASTED = `study,treatment,dose,effect,se
T1,Placebo,0,0.05,0.10
T1,Alpha,10,0.41,0.12
T1,Alpha,25,0.66,0.12
T2,Placebo,0,-0.02,0.09
T2,Alpha,50,0.93,0.13
T2,Beta,20,0.38,0.11
T3,Placebo,0,0.01,0.11
T3,Beta,40,0.61,0.12
T3,Beta,80,0.79,0.14
T4,Placebo,0,0.03,0.10
T4,Alpha,100,1.05,0.15
T4,Beta,160,0.88,0.13
T5,Placebo,0,0.00,0.12
T5,Alpha,25,0.60,0.14
T5,Beta,80,0.74,0.12
T6,Placebo,0,-0.04,0.10
T6,Alpha,50,0.88,0.12
T6,Beta,20,0.33,0.13`;

async function pageScript(csv, set = {}) {
  const p = await loadPage(PAGE);
  const d = p.document;
  if (csv != null || Object.keys(set).length) {
    if (csv != null) d.getElementById('csvInput').value = csv;
    for (const [k, v] of Object.entries(set)) { const e = d.getElementById(k); if (typeof v === 'boolean') e.checked = v; else e.value = v; }
    // the harness's innerHTML = "" does not clear children (a browser does): clear the old rows as the browser would
    d.getElementById('summaryBody').children.length = 0;
    d.getElementById('parseCsv').click();
  }
  const b = p.ctx.NmaRModelCheck.buildScript();
  assert.ok(!b.refusal, 'buildScript refused: ' + b.refusal);
  return { script: b.script, state: p.ctx._nmaState };
}

function runR(script) {
  const f = path.join(fs.mkdtempSync(path.join(__dirname, '.r-model-check-')), 'nma-dose-model-check.R');
  const output = f + '.out';
  fs.writeFileSync(f, 'sink(' + JSON.stringify(output.replace(/\\/g, '/')) + ')\n' + script + '\nsink()\n');
  let out;
  try {
    // Inherited handles also work in sandboxes that cannot create child-process pipes.
    execFileSync(RSCRIPT, ['--vanilla', f], { stdio: 'inherit', timeout: 300000, env: { ...process.env, LC_ALL: 'C' } });
    out = fs.readFileSync(output, 'utf8');
  }
  finally { fs.rmSync(path.dirname(f), { recursive: true, force: true }); }
  const verdict = out.split(/\r?\n/).filter(l => /^(MATCH \d+\/\d+|MISMATCH )/.test(l)).pop() || '';
  return { out, verdict };
}

test('the script carries the data and settings the page is analysing now, not the example', async () => {
  const { script, state } = await pageScript(PASTED, { modelSelect: 'emax', baselineToggle: true, randomEffectsToggle: true, tau2Method: 'pm' });
  assert.strictEqual(state.rawData.length, 18);
  assert.match(script, /model = "emax", freeBaseline = TRUE, randomEffects = TRUE, tau2Method = "pm"/);
  assert.match(script, /study = c\("T1", "T1", "T1", "T2"/);
  assert.match(script, /effect = c\(0\.05, 0\.41, 0\.66, -0\.02, 0\.93/);
  assert.ok(!/DrugA/.test(script), 'the sample data must not be in the script');
  assert.match(script, /selection.*NOT CHECKED/);
  const specs = script.match(/^specs <- .*$/m)[0];
  assert.ok(!/betas|emax =|e0 =|slope =|tau2 =/.test(specs), 'R must estimate its own coefficients and tau2');
  // every Model Summary row is in the comparison table, with the text the page shows
  for (const s of state.lastStats) assert.ok(script.includes('"' + s.treatment + '"'), s.treatment);
});

test('pasted data, fractional polynomial, random effects (Sidik-Jonkman): Rscript prints MATCH', async () => {
  const { script } = await pageScript(PASTED, { modelSelect: 'fp', randomEffectsToggle: true, tau2Method: 'sj' });
  const r = runR(script);
  assert.match(r.verdict, /^MATCH (\d+)\/\1$/, r.out);
});

test('pasted data, restricted cubic spline, free baseline, random effects (REML): Rscript prints MATCH', async () => {
  const { script } = await pageScript(PASTED, { modelSelect: 'rcs', baselineToggle: true, randomEffectsToggle: true, tau2Method: 'reml' });
  const r = runR(script);
  assert.match(r.verdict, /^MATCH (\d+)\/\1$/, r.out);
});

test('the R verdict can fail: one page Target moved by 0.001 is a MISMATCH', async () => {
  const { script, state } = await pageScript(PASTED, { modelSelect: 'fp', randomEffectsToggle: true, tau2Method: 'sj' });
  const t = state.lastStats.find(s => s.treatment === 'Alpha').target;
  const planted = script.replace('\nres <- model_summary(dat, cfg)',
    '\npage$value[page$treatment == "Alpha" & page$quantity == "target"] <- ' + String(t + 1e-3) + '\nres <- model_summary(dat, cfg)');
  assert.notStrictEqual(planted, script);
  const r = runR(planted);
  assert.match(r.verdict, /^MISMATCH 1 of \d+ quantities differ$/, r.out);
});

// agy review of #633 (MAJOR): the sigmoid Emax prediction must not overflow. 2000^100 is Inf in double precision, so
// e0 + emax d^h / (ed50^h + d^h) fell back to e0 (0) where the curve is e0 + emax (1); fit_hill's own search uses the
// overflow-safe form, so the fitted and the reported SSE disagreed. The values are the curve's, not a page number.
test('R engine: sigmoid Emax prediction at d^h beyond double range equals e0 + emax / (1 + (ed50 / d)^h)', async () => {
  const { script } = await pageScript(null);
  const engine = script.slice(script.indexOf('fmt_page <- function'), script.indexOf('\ncat("R:"'));
  const r = runR(engine + '\nf <- list(model = "hill", e0 = 0, emax = 1, ed50 = 750, hill = 100)\n' +
    'v <- predict_fit(f, c(0, 500, 1000, 2000))\nref <- c(0, 1 / (1 + (750 / c(500, 1000, 2000))^100))\n' +
    'cat(if (isTRUE(all.equal(v, ref, tolerance = 1e-12))) "MATCH 1/1" else paste("MISMATCH", paste(v, collapse = " ")), "\\n")\n');
  assert.match(r.verdict, /^MATCH 1\/1/, r.out);
});

// Current Auto: refit its selected joint model; selection itself is explicitly not checked.
test('default example, Auto (AICc): Rscript prints MATCH', async () => {
  const { script } = await pageScript(null);
  const r = runR(script);
  assert.match(r.verdict, /^MATCH (\d+)\/\1$/, r.out);
});
test('pasted data, Auto (AICc): Rscript prints MATCH', async () => {
  const { script } = await pageScript(PASTED);
  const r = runR(script);
  assert.match(r.verdict, /^MATCH (\d+)\/\1$/, r.out);
});

test('joint log-linear heterogeneity: DL, REML, PM, EB and SJ agree with R', async () => {
  // Deliberately heterogeneous, simulated outcomes; no external study data.
  const csv = PASTED.split('\n').map((line, i) => {
    if (!i) return line;
    const row = line.split(',');
    row[3] = String(Number(row[3]) + (i % 3 === 0 ? 0.8 : -0.2));
    return row.join(',');
  }).join('\n');
  for (const method of ['dl', 'reml', 'pm', 'eb', 'sj']) {
    const { script, state } = await pageScript(csv, { modelSelect: 'log_linear', randomEffectsToggle: true, tau2Method: method });
    assert.ok(state.globalTau2 > 0, method + ' exercises positive heterogeneity');
    const r = runR(script);
    assert.match(r.verdict, /^MATCH (\d+)\/\1$/, method + '\n' + r.out);
  }
});

for (const model of ['emax', 'hill']) test('selected ' + model + ' joint fit agrees with R', async () => {
  const { script } = await pageScript(PASTED, { modelSelect: model, multiArmToggle: true });
  const r = runR(script);
  assert.match(r.verdict, /^MATCH (\d+)\/\1$/, r.out);
});

test('covariate, free baseline and multi-arm weights agree with R', async () => {
  const csv = PASTED.split('\n').map((line, i) => line + (i ? ',' + (i % 5) : ',covariate')).join('\n');
  const { script, state } = await pageScript(csv, {
    modelSelect: 'log_linear', baselineToggle: true, multiArmToggle: true, covariateToggle: true,
    randomEffectsToggle: true, tau2Method: 'reml'
  });
  assert.equal(state.useCovariate, true);
  const r = runR(script);
  assert.match(r.verdict, /^MATCH (\d+)\/\1$/, r.out);
});

test('relative Emax with free baseline and random effects (SJ) agrees with R', async () => {
  const { script, state } = await pageScript(PASTED, {
    modelSelect: 'emax', baselineToggle: true, referenceSelect: 'Placebo',
    randomEffectsToggle: true, tau2Method: 'sj'
  });
  assert.equal(state.relativeMode, true);
  assert.ok(state.globalTau2 > 0);
  const r = runR(script);
  assert.match(r.verdict, /^MATCH (\d+)\/\1$/, r.out);
});

test('download and generated page variants include the checker', async () => {
  for (const name of ['index.html', 'index.prod.html', 'nma-studio-standalone.html']) {
    const html = fs.readFileSync(path.join(PAGE, name), 'utf8');
    assert.equal((html.match(/id="rModelCheckPanel"/g) || []).length, 1);
    assert.equal((html.match(/src="r-model-check.js" defer/g) || []).length, 1);
  }
  const p = await loadPage(PAGE);
  let contents;
  p.ctx.Blob = function (parts) { contents = parts.join(''); };
  p.document.getElementById('rModelCheckDownload').click();
  assert.match(contents, /dat <- data.frame/);
  assert.match(contents, /compare_summary\(res, page\)/);
  assert.match(p.document.getElementById('rModelCheckStatus').textContent, /Script downloaded/);
});

test('WebR wiring uses the current script and discards a result after the analysis changes', async () => {
  const p = await loadPage(PAGE);
  const el = id => p.document.getElementById(id);
  let release;
  p.ctx.AlmWebR = { runR: options => {
    assert.match(options.script, /joint_solve <- function/);
    assert.equal(options.packages.length, 0);
    return new Promise(resolve => { release = resolve; });
  } };
  const run = el('rModelCheckRun')._listeners.click[0];
  const response = { ok: true, stdout: 'MATCH 20/20\n', versions: { R: '4.6.0', webR: 'test' } };
  const pending = run();
  await new Promise(setImmediate);
  assert.equal(el('rModelCheckRun').disabled, true);
  p.ctx._nmaState.rawData[0].effect += 0.3;
  release(response);
  await pending;
  assert.match(el('rModelCheckStatus').textContent, /analysis changed/);
  assert.equal(p.ctx.__nmaRModelCheckLast, null);
  assert.equal(el('rModelCheckRun').disabled, false);
  const next = run();
  await new Promise(setImmediate);
  release(response);
  await next;
  assert.equal(p.ctx.__nmaRModelCheckLast.verdict, 'MATCH 20/20');
  assert.equal(el('rModelCheckOutput').textContent, response.stdout);
  p.ctx.AlmWebR.runR = async () => ({ ok: false, error: 'offline test' });
  await run();
  assert.match(el('rModelCheckStatus').textContent, /offline test.*downloadable script/);
  assert.equal(el('rModelCheckRun').disabled, false);
});

test('empty or out-of-date Model Summary refuses export', async () => {
  const p = await loadPage(PAGE);
  p.document.getElementById('summaryBody').children.length = 0;
  assert.match(p.ctx.NmaRModelCheck.buildScript().refusal, /empty or out of date/);
  p.ctx._nmaState.rawData = [];
  assert.match(p.ctx.NmaRModelCheck.buildScript().refusal, /No data loaded/);
});
