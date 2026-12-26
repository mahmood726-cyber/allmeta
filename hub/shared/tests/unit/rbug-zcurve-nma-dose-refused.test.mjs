// NMA dose-response: ZCurveAnalysis gives power at the observed z as "ERR" and a multiple of the observed rate as "EDR". Neither is a
// z-curve estimate, so the button must stay refused in every shipped page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../../../nma-dose-response-app/', import.meta.url);
test('app.js keeps the z-curve button on the refused list and guards the click', () => {
  const s = readFileSync(new URL('app.js', root), 'utf8');
  const i = s.indexOf('const UNVALIDATED_CONTROLS = {');
  assert.ok(i > 0);
  assert.match(s.slice(i, s.indexOf('};', i)), /\brunZCurve:/);
  assert.match(s, /refuseUnvalidated\(dom\.zcurveResult, "runZCurve"\)\) return/);
});
for (const f of ['app.min.js', 'nma-studio-standalone.html']) test(`${f} refuses it as well`, () => {
  assert.match(readFileSync(new URL(f, root), 'utf8'), /runZCurve:"the z-curve returns N\/A/);
});
