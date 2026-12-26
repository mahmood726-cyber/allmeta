import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const ROOT = path.join(REPO, 'Pairwiseai');
const P = 'TruthCert-PairwisePro-v1.0-', E = 'e156-submission/assets/';
const BUILDS = ['app.js', 'app.min.js', `${P}bundle.html`, `${P}dist.html`, `${P}min.html`,
  `${E}Main screen.html`, `${E}${P}bundle.html`, `${E}${P}dist.html`, `${E}${P}min.html`,
  'pairwise-pro-v2_2_evalue (5).html', `${P}optimized.html`,
  `${E}pairwise-pro-v2_2_evalue (5).html`, `${E}${P}optimized.html`];

// Same named-function extraction as b12-pairwiseai-review.test.mjs.
function fn(source, name) {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) return '';
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`Unclosed function ${name}`);
}

function page(build) {
  const source = fs.readFileSync(path.join(ROOT, build), 'utf8');
  const ctx = vm.createContext({ Math, isFinite, AppState: { settings: { dataType: 'binary' } },
    sum: xs => xs.reduce((a, b) => a + b, 0) });
  vm.runInContext(fs.readFileSync(path.join(REPO, 'shared/upper-tail.js'), 'utf8'), ctx);
  vm.runInContext(['lgamma', 'betainc', 'regularizedBeta', 'pt', 'petersTest', 'pwPeters',
    'generateRCodeForestOptions', 'rExportBackTransform', 'isRatioBasedMeasure'].map(n => fn(source, n)).join('\n'), ctx);
  return ctx;
}

// Synthetic reproducer from the review: equal arm risks, varying N, exactly zero log ORs.
const NULL_OR = [100, 200, 300].map(n => ({ events_t: n / 2, n_t: n, events_c: n / 2, n_c: n,
  yi: 0, vi: 8 / n, sei: Math.sqrt(8 / n) }));

for (const build of BUILDS) test(`undefined Peters regression refuses: ${build}`, () => {
  const c = page(build);
  const raw = c.petersTest(NULL_OR);
  const shown = c.pwPeters ? c.pwPeters(NULL_OR) : raw;
  assert.equal(shown.p_value ?? raw.p, undefined, 'An unavailable test must not expose a p-value');
  assert.notEqual(raw.ok, true, 'The engine must refuse, not mark nonfinite inference successful');
  assert.match(shown.interpretation ?? raw.reason, /Not computed:.*(variance|nonfinite)/i);
  assert.doesNotMatch(shown.interpretation ?? raw.reason, /No significant/);
  // Also refuse arithmetic overflow, rather than mistaking NaN for a negative finding.
  const overflow = c.petersTest(NULL_OR.map((s, i) => ({ ...s, yi: i * 1e308 })));
  assert.equal(overflow.p_value ?? overflow.p, undefined);
  assert.notEqual(overflow.ok, true);
});

test('R forest Option B refuses unsupported PMM and preserves supported fits', () => {
  const scratch = path.join(REPO, '.codex-scratch');
  fs.mkdirSync(scratch, { recursive: true });
  const script = path.join(scratch, '906-forest-options.R');
  const chunks = ['suppressPackageStartupMessages(library(metafor))',
    'suppressPackageStartupMessages(library(meta))', 'pdf(NULL)',
    'yi <- c(-.4, -.2, .1, .5); vi <- c(.02, .04, .03, .02); sei <- sqrt(vi); study <- LETTERS[1:4]'];
  for (const build of BUILDS) {
    const code = page(build).generateRCodeForestOptions({ measure: 'MD', yi: [-.4, -.2, .1, .5] });
    const option = code.slice(code.indexOf('# --- Option B:'), code.indexOf('# --- Option C:'));
    assert.match(option, /metagen\(/);
    // Execute the actual generated plot section, including forest() and drapery().
    for (const method of ['PMM', 'REML']) for (const inference of ['z', 'adhoc']) {
      chunks.push(`local({
        res <- metafor::rma(yi, vi, method = "${method}", test = "${inference}")
        stopifnot(is.finite(res$tau2))
        messages <- character()
        withCallingHandlers({ ${option} }, message = function(e) {
          messages <<- c(messages, conditionMessage(e)); invokeRestart("muffleMessage")
        })
        ${method === 'PMM' ? `stopifnot(!exists("m", inherits = FALSE), any(grepl("Option B.*not available.*PMM", messages)))` :
          `stopifnot(exists("m", inherits = FALSE), abs(m$tau2 - res$tau2) < 1e-6,
          abs(m$TE.random - as.numeric(coef(res))) < 1e-6,
          abs(m$lower.random - res$ci.lb) < 1e-6, abs(m$upper.random - res$ci.ub) < 1e-6)`}
      })`);
    }
  }
  chunks.push('dev.off(); cat("FOREST_OPTIONS_OK\\n")');
  fs.writeFileSync(script, chunks.join('\n'));
  const out = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', script], {
    cwd: scratch, encoding: 'utf8', timeout: 180000 });
  assert.equal(out.status, 0, out.stderr || String(out.error));
  assert.match(out.stdout, /FOREST_OPTIONS_OK/);
});
