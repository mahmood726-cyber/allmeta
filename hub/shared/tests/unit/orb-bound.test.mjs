// H020: expected values come from gen_bound_reference.R, never from the engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const S = createRequire(import.meta.url)(path.join(root, 'shared/orb-selection.js'));
const ref = JSON.parse(readFileSync(path.join(root, 'validation/b12-orb-missing/bound-reference.json'), 'utf8'));
const input = { y: ref.input.y, s: ref.input.s, su: Array(ref.input.missingCount).fill(ref.input.missingSE), selection: ref.input.selection };
const near = (a, b, field) => assert.ok(Math.abs(a-b) <= 1e-4, `${field}: ${a} vs ${b}`);
test('H020: maximum and both profile endpoints escape the initial search bounds', () => {
  const fit = S.fit(input);
  for (const key of Object.keys(ref.expected)) near(fit[key], ref.expected[key], key);
});
test('H020: changing effect units preserves the fitted likelihood and interval', () => {
  const scale = 10;
  const fit = S.fit({ ...input, y: input.y.map(x=>x*scale), s: input.s.map(x=>x*scale), su: input.su.map(x=>x*scale) });
  for (const key of ['mu','tau','lo','hi']) near(fit[key]/scale, ref.expected[key], key);
  near(fit.logLik + input.y.length*Math.log(scale), ref.expected.logLik, 'logLik');
});
test('H020: exported base-R check also escapes the bounds', { skip: !process.env.RSCRIPT }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'orb-bound-'));
  try {
    const script = S.rScript({ reported: input.y.map((y,i)=>({y,se:input.s[i],n:1})), unreported: input.su.map(()=>1), benefit:'positive' });
    const file = path.join(dir,'check.R');
    writeFileSync(file, script + '\ncat("H020", est$maximum, uniroot(h, c(est$maximum-b, est$maximum), tol=1e-9)$root, uniroot(h, c(est$maximum, est$maximum+b), tol=1e-9)$root, "\\n")\n');
    const out = execFileSync(process.env.RSCRIPT, [file], {encoding:'utf8'});
    const values = out.match(/H020\s+([^\n]+)/)[1].trim().split(/\s+/).map(Number);
    ['mu','lo','hi'].forEach((key,i)=>near(values[i],ref.expected[key],key));
  } finally { rmSync(path.join(dir, 'check.R'), {force:true}); rmdirSync(dir); }
});
