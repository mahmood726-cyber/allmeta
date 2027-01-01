import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage, text } from './helpers/page-vm.mjs';

const F = JSON.parse(readFileSync(new URL('./b4-missed-reference.json', import.meta.url))).global;
const source = rows => rows.map(r => `${r.A},${r.B},${r.te},${r.se}`).join('\n');
const page = () => loadPage(process.env.B4_MISSED_PAGE || 'nma-global-inconsistency/index.html', {
  pick: s => s.includes('function pchi(')
});
const close = (a, b, label) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-6, `${label}: ${a} vs R ${b}`);

test('global predictions: each design displays the independent weighted least-squares fitted contrast', () => {
  const p = page(); p.ctx.__almNgiLoad(source(F.rows));
  const actual = p.ctx._almLastNgi(); assert.ok(actual);
  const rows = [...p.el('per-body').innerHTML.matchAll(/<tr>([\s\S]*?)<\/tr>/g)]
    .map(m => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c => text(c[1])));
  for (const e of F.predictions) {
    const result = actual.designResiduals.find(r => r.shown === e.design);
    assert.ok(result, e.design);
    close(result.pred, e.prediction, e.design);
    assert.equal(rows.find(r => r[0] === e.design)?.[2], e.prediction.toFixed(3));
  }
});

test('global verdict: significance is strictly below alpha 0.05 in both wording and chip class', () => {
  for (const c of F.thresholds) {
    const p = page(), input = source(c.rows);
    p.ctx.__almNgiLoad(input);
    close(p.ctx._almLastNgi().dQ, c.Q, 'triangle closure Q');
    close(p.ctx._almLastNgi().p, c.p, 'chi-square upper tail');
    if (c.target_p === .05) {
      // Quantile -> tail round trips may land one ULP on either side of alpha.
      // Exercise the exact decision boundary by stubbing ONLY the tail provider,
      // after checking the real provider against R. The production run/render path
      // and both decision expressions remain intact, including in mutant copies.
      p.ctx.pchiSF = () => c.target_p;
      p.ctx.__almNgiLoad(input);
      assert.equal(p.ctx._almLastNgi().p, c.target_p);
    }
    const html = p.el('lr-result').innerHTML;
    const chip = html.match(/<span class="chip (cons|incon)">([^<]+)<\/span>/);
    assert.ok(chip, html);
    assert.equal(chip[1], c.inconsistent ? 'incon' : 'cons', `p=${c.target_p} class`);
    assert.equal(chip[2], c.inconsistent ? 'evidence of inconsistency' : 'no evidence of inconsistency', `p=${c.target_p} verdict`);
  }
});
