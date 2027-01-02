// [B6] robma: the downloaded R script (robma/r-check.js) allows each Bayes factor half a unit of the last digit the
// page shows. The page (robma/format.js fmtBF) shows 2 decimals below 1e5 and 4 significant digits from 1e5 up, but
// the script took 2 decimals up to 1e21. For the nine trials of dat.normand1999 (BF for heterogeneity 8.624e+19) it
// allowed 6e-23 on the log scale, less than double precision holds, and printed MISMATCH 12/13 for a page that
// agrees with R to 4e-14.
//  (1) the script's allowance is half a displayed unit at every size of Bayes factor (no R; runs in CI);
//  (2) native R (opt-in, RSCRIPT=<path to Rscript>): the script says MATCH 13/13 for the nine trials, and
//      MISMATCH when the page's log Bayes factor is wrong by 1e-4.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const RSCRIPT = process.env.RSCRIPT;
const RSKIP = RSCRIPT ? false : 'set RSCRIPT=<path to Rscript> to run the generated script in R';

// metadat dat.normand1999, mean differences and standard errors
const yi = [-0.355169640940107, -0.347940022739099, -2.31756916016373, -1.88798225293685, -0.383964141169701,
  0.172148669069591, 0.272052073852932, -0.424596271894261, 0.289556230080755];
const sei = [0.11430081163985539, 0.25390721946974387, 0.21403763753177335, 0.40077142604753274, 0.4532474802932985,
  0.19212123776501625, 0.2454936370589525, 0.12191406161445324, 0.19045139578919998];

const ctx = { console, document: { readyState: 'loading', addEventListener() {} } };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['shared/robma.js', 'robma/format.js', 'robma/r-check.js']) vm.runInContext(read(f), ctx, { filename: f });
const page = ctx.AlmRoBMA.analysis(yi, sei);
function script(change = {}) {
  ctx.__almRCheckInputs = () => ({ yi, sei, page: { ...page, ...change } });
  return ctx.__almRoBMARScript();
}

// The two allowance functions of the script are one-line R that is also JavaScript once R's assignment, power and
// "if ... else" are respelt, so the text the user downloads is what is evaluated here.
function allowance(code) {
  const js = name => {
    const m = code.match(new RegExp(`^${name} <- function\\(L\\) (.*)$`, 'm'));
    assert.ok(m, `${name} not found in the script`);
    return m[1].replace(/<-/g, '=').replace(/\^/g, '**').replace(/ else /g, '; else ');
  };
  const env = vm.createContext({ log: Math.log, exp: Math.exp, floor: Math.floor, is: { finite: Number.isFinite },
    sprintf: (f, x) => { assert.equal(f, '%.2f'); return x.toFixed(2); } });
  const sig4 = js('half_sig4'), bf = js('half_bf');
  env.half_sig4 = L => { env.L = L; return vm.runInContext(sig4, env); };
  return L => { env.L = L; return vm.runInContext(bf, env); };
}
// half a unit of the last digit in the text the page shows, on the log scale
function halfShown(L) {
  const s = ctx.RobmaFormat.fmtBF(Math.exp(L), L), m = /^(\d\.\d{3})e/.exec(s);
  if (m) return 5e-4 / Number(m[1]);
  assert.match(s, /^\d+\.\d\d$/);
  return 0.005 / Math.exp(L);
}

test('the nine trials give the Bayes factor that exposed the fault', () => {
  assert.equal(ctx.RobmaFormat.fmtBF(page.bfHetero, page.logBfHetero), '8.624e+19');
});

test('the allowance for a Bayes factor is half a unit of the digits the page shows', () => {
  const half = allowance(script());
  for (const bf of [0.0012, 0.02, 0.53, 1.14, 6.74, 99999, 100001, 1.9e7, 3.3e12, 8.624e19, 9.99e20, 1.01e21, 9.7e24, 2.5e300]) {
    const L = Math.log(bf), want = halfShown(L);
    assert.ok(Math.abs(half(L) / want - 1) < 1e-3, `BF ${bf}: script allows ${half(L)}, half a displayed unit is ${want}`);
  }
});

function runR(code) {
  const dir = mkdtempSync(join(tmpdir(), 'robma-rcheck-'));
  try {
    const f = join(dir, 'check.R'); writeFileSync(f, code);
    const r = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 300000 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
test('native R: MATCH 13/13 for the nine trials', { skip: RSKIP }, () => {
  assert.match(runR(script()), /^MATCH 13\/13$/m);
});
test('native R: a log Bayes factor wrong by 1e-4 is still a MISMATCH', { skip: RSKIP }, () => {
  const out = runR(script({ logBfHetero: page.logBfHetero + 1e-4 }));
  assert.match(out, /^log BF \(heterogeneity\).*DIFFERS$/m);
  assert.match(out, /^MISMATCH 12\/13 agree$/m);
});
