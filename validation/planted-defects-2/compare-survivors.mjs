// Deterministic differential evidence for numerical equivalence / diagnostics-only changes.
// This is supporting evidence, not an independent accuracy oracle or a universal equivalence proof.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { run as emBattery } from '../series-b10-b12/rerun-2026-12-26/battery-em.mjs';
const root = new URL('../../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const manifest = JSON.parse(read('validation/planted-defects-2/mutants.json'));
function engine(file, source) {
  const module = { exports: {} };
  const ctx = vm.createContext({ module, exports: module.exports,
    require: createRequire(new URL(file, root)), console });
  vm.runInContext(source, ctx, { filename: fileURLToPath(new URL(file, root)), timeout: 10000 });
  return module.exports;
}
function moBattery(M) {
  const F = JSON.parse(read('hub/shared/tests/unit/multi-outcome-nma-r-validation.json'));
  const fits = F.cases.map(c => {
    const by = new Map();
    for (const r of c.rows) {
      if (!by.has(r.study)) by.set(r.study, { id: r.study, contrasts: [] });
      by.get(r.study).contrasts.push({ trtA: r.tA, trtB: r.tB,
        outcomes: r.y.map((y, k) => y === null ? null : { yi: y, sei: r.se[k] }) });
    }
    return M.fit([...by.values()], c.treatments, { K: c.K });
  });
  let seed = 20261228;
  const rand = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32);
  const correlations = [];
  for (let n = 2; n <= 8; n++) for (let rep = 0; rep < 10; rep++) {
    const a = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      a[i][i] = 1;
      for (let j = 0; j < i; j++) a[i][j] = a[j][i] = (rand() - 0.5) * 2.2;
    }
    correlations.push(M._nearCorr(a));
  }
  return { fits, correlations };
}
function compare(a, b, out, p = '') {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Object.is(a, b)) return;
    if (!Number.isFinite(a) || !Number.isFinite(b)) { out.material.push(p); return; }
    const delta = Math.abs(a - b) / Math.max(1, Math.abs(a));
    if (/\.(n_iter|converged)$/.test(p)) { out.diagnostics.push({ path: p, original: a, mutant: b }); return; }
    if (delta > out.maxScaledDifference) { out.maxScaledDifference = delta; out.maxPath = p; }
    if (delta > 1e-6) out.material.push(p);
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ak = Object.keys(a), bk = Object.keys(b);
    if (JSON.stringify(ak) !== JSON.stringify(bk)) out.material.push(p + ': keys');
    for (const k of new Set([...ak, ...bk])) compare(a[k], b[k], out, p + '.' + k);
  } else if (a !== b) {
    if (/\.(n_iter|converged)$/.test(p)) out.diagnostics.push({ path: p, original: a, mutant: b });
    else out.material.push(p);
  }
}
const result = {};
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : ['multi-outcome-nma', 'everything-model']) {
  const spec = manifest.pages[id], source = read(spec.file).replace(/\r\n?/g, '\n');
  const digest = createHash('sha256').update(source).digest('hex');
  if (digest !== spec.sourceSha256) throw new Error('Source fingerprint mismatch');
  const archived = JSON.parse(read(`validation/planted-defects-2/results/${id}-before.json`));
  if (archived.sourceSha256 !== digest) throw new Error('Archive fingerprint mismatch');
  const battery = id === 'multi-outcome-nma' ? moBattery : emBattery;
  const original = battery(engine(spec.file, source));
  result[id] = [];
  for (const m of archived.mutants.filter(m => !m.killed)) {
    const lines = source.split('\n');
    if (lines[m.line - 1] !== m.context) throw new Error('Source changed');
    lines[m.line - 1] = m.context.replace(m.from, m.to);
    const out = { id: m.id, sourceSha256: digest, maxScaledDifference: 0, maxPath: null, material: [], diagnostics: [] };
    compare(original, battery(engine(spec.file, lines.join('\n'))), out);
    result[id].push(out);
    console.log(id, m.id, 'material', out.material.length, 'diagnostics', out.diagnostics.length, 'max', out.maxScaledDifference);
  }
}
writeFileSync(new URL(`./results/comparison-${Object.keys(result).join('_')}.json`, import.meta.url), JSON.stringify(result, null, 2) + '\n');
