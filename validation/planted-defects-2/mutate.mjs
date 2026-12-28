// Offline, curated single-edit mutation campaign. Run from any working directory:
// node validation/planted-defects-2/mutate.mjs [page|all] [before|after]
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../../', import.meta.url));
const here = fileURLToPath(new URL('./', import.meta.url));
const scratch = path.join(root, '.codex-scratch/fxR/runs');
const unit = 'hub/shared/tests/unit/';
const manifest = JSON.parse(readFileSync(path.join(here, 'mutants.json'), 'utf8'));
const page = process.argv[2] || 'all', phase = process.argv[3] || 'before';
if (!['before', 'after'].includes(phase)) throw new Error('phase must be before or after');
if (page !== 'all' && !manifest.pages[page]) throw new Error(`Unknown page: ${page}`);
const hash = s => createHash('sha256').update(s).digest('hex');
const canonical = s => s.replace(/\r\n?/g, '\n');
mkdirSync(scratch, { recursive: true });
mkdirSync(path.join(here, 'results'), { recursive: true });

for (const [id, spec] of Object.entries(manifest.pages)) {
  if (page !== 'all' && page !== id) continue;
  const source = readFileSync(path.join(root, spec.file));
  const src = canonical(source.toString('utf8'));
  if (hash(src) !== spec.sourceSha256) throw new Error(`${id}: source changed; re-review manifest`);
  const beforeTests = spec.tests.map(t => unit + t);
  const added = [...new Set([...readdirSync(path.join(root, unit)).filter(t => t === `planted-defects-2-${id}.test.mjs`),
    ...(spec.addedTests || [])])].map(t => unit + t);
  const tests = phase === 'before' ? beforeTests : [...beforeTests, ...added];
  for (const t of tests) if (!existsSync(path.join(root, t))) throw new Error(`Missing test: ${t}`);
  const runDir = path.join(scratch, `${id}-${phase}-${process.pid}`);
  mkdirSync(runDir, { recursive: true });
  const replacement = path.join(runDir, 'engine.cjs');
  function run(label, text, selected = tests) {
    // A single failing test file proves a kill. Keep the baseline exhaustive,
    // but stop mutant execution at its first failed file (as the historical runner does).
    if (selected.length > 1) {
      const files = [];
      for (let i = 0; i < selected.length; i++) {
        const r = run(`${label}-file${i + 1}`, text, [selected[i]]);
        files.push({ file: selected[i], ...r });
        if (r.killed) return { killed: true, failures: r.failures, files };
      }
      return { killed: false, failures: [], tests: files.reduce((n, r) => n + r.tests, 0), skipped: files.reduce((n, r) => n + r.skipped, 0), files };
    }
    new vm.Script(text, { filename: spec.file }); // syntax failures are never kills
    writeFileSync(replacement, text);
    const trace = path.join(runDir, `${label}.trace`);
    writeFileSync(trace, '');
    const args = ['--require', path.join(here, 'redirect.cjs'), '--test', '--test-reporter=tap', '--test-concurrency=1', ...selected];
    const r = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 120000,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, PD2_TARGET: path.join(root, spec.file), PD2_SOURCE: replacement, PD2_TRACE: trace } });
    writeFileSync(path.join(runDir, `${label}.tap`), (r.stdout || '') + (r.stderr || ''));
    if (r.error || r.signal || ![0, 1].includes(r.status)) throw new Error(`${id}/${label}: execution failure ${r.error || r.signal || r.status}`);
    if (!readFileSync(trace, 'utf8').trim()) throw new Error(`${id}/${label}: substituted source was never loaded`);
    if (!/^# tests \d+/m.test(r.stdout) || !/^# fail \d+/m.test(r.stdout)) throw new Error(`${id}/${label}: incomplete TAP`);
    return { killed: r.status === 1, failures: [...r.stdout.matchAll(/^not ok .*$/gm)].map(m => m[0]),
      tests: Number(r.stdout.match(/^# tests (\d+)/m)[1]), skipped: Number(r.stdout.match(/^# skipped (\d+)/m)?.[1] || 0),
      tapSha256: hash((r.stdout || '') + (r.stderr || '')) };
  }
  console.log(`${id}: ${phase} baseline (${tests.length} files)`);
  const baseline = run('baseline', src);
  if (baseline.killed) throw new Error(`${id}: baseline failed; inspect scratch TAP; no results published`);
  const addedBaseline = added.length && phase === 'after' ? run('added-baseline', src, added) : null;
  if (addedBaseline?.killed) throw new Error(`${id}: added tests fail on original`);
  const records = [];
  for (const m of spec.mutants) {
    const lines = src.split('\n');
    const line = lines[m.line - 1];
    if (line !== m.context || line.indexOf(m.from) !== line.lastIndexOf(m.from) || !line.includes(m.from)) throw new Error(`${id}/${m.id}: ambiguous site`);
    lines[m.line - 1] = line.replace(m.from, m.to);
    const mutant = lines.join('\n');
    const r = run(m.id, mutant);
    let proof = null;
    if (phase === 'after' && added.length) {
      const old = JSON.parse(readFileSync(path.join(here, 'results', `${id}-before.json`), 'utf8'));
      if (!old.mutants.find(x => x.id === m.id).killed) proof = run(`${m.id}-added-only`, mutant, added);
    }
    records.push({ ...m, ...r, proof });
    console.log(`${id} ${m.id}: ${r.killed ? 'killed' : 'survived'}`);
  }
  if (!source.equals(readFileSync(path.join(root, spec.file)))) throw new Error(`${id}: production bytes changed`);
  const result = { id, phase, node: process.version, sourceSha256: hash(src), tests,
    testHashes: Object.fromEntries(tests.map(t => [t, hash(canonical(readFileSync(path.join(root, t), 'utf8')))])),
    baseline, addedBaseline, planted: records.length, killed: records.filter(r => r.killed).length, mutants: records };
  writeFileSync(path.join(here, 'results', `${id}-${phase}.json`), JSON.stringify(result, null, 2) + '\n');
}
