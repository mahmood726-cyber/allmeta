// Re-pin ONLY the net-split plot display of the pinned replay (corpus/reference.json) after an
// engine change that moves results by floating-point rounding alone (B4 pivot fix: the multi-arm
// Laplacian pseudo-inverse is computed as solve(X - s J/n) + J/(s n), s = max|X|, instead of
// netmeta's s = 1; the same matrix, different rounding). The plot writes SVG coordinates at full
// double precision, so the exact display check sees the last digits move.
//   NODE_PATH=<dir with linkedom 0.18.12> node nma-inconsistency/validate/repin-plot-roundoff.cjs [--write]
// (from the repository root). Runs the shipped page in the linkedom harness used by
// hub/shared/tests/validate-nma-inconsistency.node.cjs.
// Refuses to write unless:
//  * every failing check is a 'plot' display check;
//  * each new plot tree has the same structure, tags, attribute names and text as the pinned one,
//    and every numeric attribute differs by at most 1e-9 relative (to max(1, |pinned|));
//  * after re-pinning, the full replay passes every check.
// Writes corpus/reference.json and its sha256/bytes in MANIFEST.json, adapter.js (CONTRACT),
// MANIFEST-plus.json and manifest-plus.js.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { harness, root } = require('../../hub/shared/tests/nma-inconsistency-dom.cjs');
const WRITE = process.argv.includes('--write');
const dir = path.join(root, 'nma-inconsistency', 'validate');
const refPath = path.join(dir, 'corpus', 'reference.json');
const raw = fs.readFileSync(refPath, 'utf8'), ref = JSON.parse(raw);
if (JSON.stringify(ref) + '\n' !== raw) throw Error('reference.json does not round-trip; refusing');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'MANIFEST.json'), 'utf8'));
const files = over => Object.fromEntries(manifest.files.map(f => [f.path, over && over[f.path] || fs.readFileSync(path.join(root, 'nma-inconsistency', f.path))]));

function sameUpToRounding(a, b, where) {
  if (typeof a === 'string' && typeof b === 'string') {
    if (a === b) return;
    const x = Number(a), y = Number(b);
    if (a.trim() !== '' && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) / Math.max(1, Math.abs(y)) <= 1e-9) return;
    throw Error(`${where}: ${JSON.stringify(a)} vs pinned ${JSON.stringify(b)}`);
  }
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) throw Error(`${where}: structure differs`);
  a.forEach((v, i) => sameUpToRounding(v, b[i], where + '/' + i));
}

(async () => {
  const run = async over => { const { c } = harness(); return c.AlmIncoValidationAdapter.corpus.run(files(over)); };
  // Pins are checked before replay, so re-pinning is evaluated with the hash check bypassed in memory:
  // the adapter's CONTRACT carries the hash, so patch it for the dry run.
  const r = await run();
  console.log(`before: ${r.passed}/${r.checks}, refusals ${JSON.stringify(r.refusals)}`);
  const keys = ref.cases.map(c => c.key);
  for (const f of r.failed) {
    if (f.quantity !== 'plot') throw Error(`non-plot failure ${f.id} ${f.quantity}; refusing`);
    const i = keys.indexOf(f.id); if (i < 0) throw Error('unknown case ' + f.id);
    sameUpToRounding(f.app, ref.cases[i].display[2], f.id);
    ref.cases[i].display[2] = f.app;
    console.log(`re-pinned plot of ${f.id}`);
  }
  const out = JSON.stringify(ref) + '\n';
  const sha = crypto.createHash('sha256').update(out).digest('hex'), bytes = Buffer.byteLength(out);
  const oldSha = manifest.files.find(f => f.path === 'validate/corpus/reference.json').sha256;
  // Verify: full replay with the new reference and patched contract.
  const { c } = harness();
  const A = c.AlmIncoValidationAdapter, entry = A.contract.files.find(f => f.path === 'validate/corpus/reference.json');
  entry.sha256 = sha; entry.bytes = bytes;
  const v = await A.corpus.run(files({ 'validate/corpus/reference.json': Buffer.from(out) }));
  console.log(`after: ${v.passed}/${v.checks}, refusals ${JSON.stringify(v.refusals)}`);
  if (v.failed.length || v.passed !== v.checks || v.checks !== manifest.checks) throw Error('re-pinned replay does not pass; refusing');
  console.log(`reference.json sha256 ${oldSha} -> ${sha} (${bytes} bytes)`);
  if (!WRITE) { console.log('dry run; pass --write to write'); return; }
  fs.writeFileSync(refPath, out);
  for (const name of ['MANIFEST.json', 'adapter.js', 'MANIFEST-plus.json', 'manifest-plus.js']) {
    const p = path.join(dir, name), s = fs.readFileSync(p, 'utf8');
    const n = s.split(oldSha).length - 1;
    if (n !== 1) throw Error(`${name}: expected one occurrence of the old sha, found ${n}`);
    const re = new RegExp(oldSha + '("\\s*,\\s*"bytes"\\s*:\\s*)\\d+');
    if (!re.test(s)) throw Error(`${name}: bytes field not found next to the sha`);
    fs.writeFileSync(p, s.replace(re, sha + '$1' + bytes));
    console.log('updated', name);
  }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
