// nma-survival-nph, "Check these numbers in R": with random effects and an interval that has no residual degrees of
// freedom (one study per comparison, no loop) the exported script reported MISMATCH although the page was right.
// netmeta returns tau^2 = NA there, and rma.mv stops when an interval holds a single contrast, so R had no value for
// the interval and the pooled values were compared with a different set of intervals.
//  (1) structure, no R needed: the script fits such an interval as common effect with tau^2 = 0, before either branch;
//  (2) native R (opt-in, RSCRIPT=<path to Rscript>): the script ends in MATCH n/n for DL, REML and ML.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
const { page } = createRequire(import.meta.url)('../../../../nma-survival-nph/tests/page-harness.cjs');

// interval early: a loop and two studies of one comparison; interval late: one study, one contrast (df = 0)
const DATA = 's1, Pl, early, 0, 100\ns1, B, early, 5, 110\ns1, C, early, 7, 90\ns2, B, early, 12, 300\ns2, Pl, early, 15, 280\n'
  + 's3, C, early, 9, 200\ns3, B, early, 4, 210\ns2, B, late, 3, 100\ns2, Pl, late, 9, 90';
function script(method, model = 're') {
  const p = page();
  vm.runInContext(readFileSync(new URL('../../../../nma-survival-nph/r-verify.js', import.meta.url), 'utf8'), p.ctx);
  Object.assign(p.nodes.data, { value: DATA }); p.nodes.model.value = model; p.nodes['tau-method'].value = method;
  p.nodes.run.click();
  return p.ctx.AlmNphRVerify.buildScript();
}

test('the script gives tau^2 = 0 and the common-effect fit to an interval with df = 0', () => {
  for (const method of ['DL', 'REML', 'ML']) {
    const s = script(method), fit = s.slice(s.indexOf('fitInterval <- function'), s.indexOf('R <- list()'));
    const df = fit.indexOf('df0 <- nrow(x1) - length(unique(x1$study)) == length(nonref)');
    assert.ok(df > 0, method + ': residual df are counted');
    assert.ok(df < fit.indexOf('if (model == "fe" ||'), method + ': before the choice of netmeta or rma.mv');
    assert.match(fit, /if \(model == "fe" \|\| df0 \|\| method == "DL"\)/);
    assert.match(fit, /common <- model == "fe" \|\| df0/);
    assert.match(fit, /tau2 = if \(model == "fe"\) NA_real_ else if \(df0\) 0 else n\$tau2/);
  }
});

test('native R: the script of a page with a df = 0 interval ends in MATCH', { skip: process.env.RSCRIPT ? false : 'set RSCRIPT to run' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'nph-'));
  for (const [method, model] of [['DL', 're'], ['REML', 're'], ['ML', 're'], ['DL', 'fe']]) {
    const f = join(dir, `${method}-${model}.R`); writeFileSync(f, script(method, model));
    const r = spawnSync(process.env.RSCRIPT, [f], { encoding: 'utf8' });
    assert.match(r.stdout, /\nMATCH (\d+)\/\1\s*$/, `${method} ${model}\n${r.stdout}${r.stderr}`);
  }
});
