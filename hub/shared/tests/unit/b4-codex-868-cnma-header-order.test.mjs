// Codex review of PR #868 (component-nma multi-arm panel): the header's treatment columns were read by position,
// so "study | treat2 | treat1 | TE | seTE" silently reversed every effect. netmeta reads columns by name:
//   d <- read.table(text = "study|treat2|treat1|TE|seTE
//   S1|drug|placebo|0.2|0.1
//   S2|drug|placebo|0.4|0.1", sep = "|", header = TRUE, strip.white = TRUE)
//   discomb(TE, seTE, treat1, treat2, study, data = d, inactive = "placebo")
//   R 4.6.0, netmeta 3.7.0: Comp.random -0.3, seComp.random 0.1, CI -0.4959964 to -0.1040036
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('component-nma/index.html', root), 'utf8');
const ctx = vm.createContext({ document: { getElementById: () => null } });
vm.runInContext(html.slice(html.indexOf('    // Cycle 7.1'), html.indexOf('    function run()')), ctx);
const stats = { isquared: ctx.isquared, chisqUpper: ctx.chisqUpper, normQuantile: ctx.normQuantile, pTwoSided: ctx.pTwoSided };
const M = require('../../../../component-nma/cnma-multiarm.js');
const body = 'S1 | drug | placebo | 0.2 | 0.1\nS2 | drug | placebo | 0.4 | 0.1';

test('header "study | treat2 | treat1 | TE | seTE": treatments are read by column name, as netmeta', () => {
  const rows = M.parse('study | treat2 | treat1 | TE | seTE\n' + body);
  assert.deepEqual(rows.map((r) => [r.t1, r.t2, r.te]), [['placebo', 'drug', 0.2], ['placebo', 'drug', 0.4]]);
  const r = M.fit('study | treat2 | treat1 | TE | seTE\n' + body, { inactive: 'placebo', stats });
  const g = r.random.components.find((x) => x.name === 'drug');
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /read by column name/);
  assert.ok(Math.abs(g.est - -0.3) < 1e-12, 'est ' + g.est);
  assert.ok(Math.abs(g.se - 0.1) < 1e-12, 'se ' + g.se);
  assert.ok(Math.abs(g.lower - -0.4959964) < 1e-6 && Math.abs(g.upper - -0.1040036) < 1e-6, 'CI ' + g.lower + ' ' + g.upper);
  // The usual order is unchanged: drug first under treat1 gives +0.3.
  const u = M.fit('study | treat1 | treat2 | TE | seTE\n' + body, { inactive: 'placebo', stats });
  assert.ok(Math.abs(u.random.components.find((x) => x.name === 'drug').est - 0.3) < 1e-12);
});

test('a header naming the same treatment column twice is refused', () => {
  assert.throws(() => M.parse('study | treat1 | t1 | TE | seTE\n' + body), /treat1 and treat2/);
});
