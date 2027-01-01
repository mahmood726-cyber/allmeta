// Offline, curated single-edit mutation campaign. Run from any working directory:
// node validation/planted-defects-3/mutate.mjs [page|all] [before|after]
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../../', import.meta.url));
const here = fileURLToPath(new URL('./', import.meta.url));
const scratch = path.join(root, '.codex-scratch/fxD3/runs');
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
  const extraSources = Object.fromEntries(Object.entries(spec.extraSourceSha256 || {}).map(([file, digest]) => {
    const bytes = readFileSync(path.join(root, file)), text = canonical(bytes.toString('utf8'));
    if (hash(text) !== digest) throw new Error(`${file}: source changed; re-review manifest`);
    return [file, { bytes, text }];
  }));
  const beforeTests = spec.tests;
  const added = [...new Set([...readdirSync(path.join(root, unit)).filter(t => t === `planted-defects-3-${id}.test.mjs`),
    ...(spec.addedTests || [])])].map(t => unit + t);
  // After review, try added regressions first; preserve the entire old-test scope.
  const quick = id === 'gsdesign' ? ['gsdesign-early-first-look.test.mjs', 'gsdesign-settled-grid.test.mjs', 'rbug-td-design-classes.test.mjs'] : [];
  const afterOld = [...beforeTests].sort((a, b) => {
    const rank = t => { const i = quick.indexOf(path.basename(t)); return i < 0 ? quick.length : i; };
    return rank(a) - rank(b);
  });
  const tests = phase === 'before' ? beforeTests : [...added, ...afterOld];
  for (const t of tests) if (!existsSync(path.join(root, t))) throw new Error(`Missing test: ${t}`);
  const runDir = path.join(scratch, `${id}-${phase}-${process.pid}`);
  mkdirSync(runDir, { recursive: true });
  const testHashes = Object.fromEntries(tests.map(t => [t, hash(canonical(readFileSync(path.join(root, t), 'utf8')))]));
  const scopeHash = hash(JSON.stringify({ source: spec.sourceSha256, ...(spec.extraSourceSha256 ? { extraSources: spec.extraSourceSha256 } : {}), ...(spec.testNamePatterns ? { testNamePatterns: spec.testNamePatterns } : {}), tests: Object.entries(testHashes).sort(),
    mutants: spec.mutants.map(({ id, line, context, from, to, file, tests }) => ({ id, line, context, from, to, ...(file ? { file, tests } : {}) })) }));
  const checkpointFile = path.join(scratch, `${id}-${phase}-checkpoint.json`);
  const saved = existsSync(checkpointFile) ? JSON.parse(readFileSync(checkpointFile, 'utf8')) : null;
  if (saved && saved.scopeHash !== scopeHash) throw new Error(`${id}: checkpoint scope changed; review before resuming`);
  const replacement = path.join(runDir, 'engine.cjs');
  function run(label, text, selected = tests, namePattern = null, target = spec.file) {
    // A single failing test file proves a kill. Keep the baseline exhaustive,
    // but stop mutant execution at its first failed file (as the historical runner does).
    if (selected.length > 1) {
      const files = [];
      for (let i = 0; i < selected.length; i++) {
        const r = run(`${label}-file${i + 1}`, text, [selected[i]], namePattern, target);
        files.push({ file: selected[i], ...r });
        if (r.killed) return { killed: true, failures: r.failures, files };
      }
      return { killed: false, failures: [], tests: files.reduce((n, r) => n + r.tests, 0), skipped: files.reduce((n, r) => n + r.skipped, 0), files };
    }
    if (target.endsWith('.html')) { for (const m of text.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(m[1], { filename: target }); } else new vm.Script(text, { filename: target }); // syntax failures are never kills
    namePattern ||= spec.testNamePatterns?.[selected[0]] || null;
    writeFileSync(replacement, text);
    const trace = path.join(runDir, `${label}.trace`);
    writeFileSync(trace, '');
    const args = ['--require', path.join(here, 'redirect.cjs'), '--test', '--test-reporter=tap', '--test-concurrency=1',
      ...(namePattern ? ['--test-name-pattern', namePattern] : []), ...selected];
    const timeout = selected[0].endsWith('/tsa-r-validation.test.mjs') ? 600000 : 120000;
    const r = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, PD3_TARGET: path.join(root, target), PD3_SOURCE: replacement, PD3_TRACE: trace } });
    writeFileSync(path.join(runDir, `${label}.tap`), (r.stdout || '') + (r.stderr || ''));
    if (r.error || r.signal || ![0, 1].includes(r.status)) throw new Error(`${id}/${label}: execution failure ${r.error || r.signal || r.status}`);
    if (!readFileSync(trace, 'utf8').trim()) throw new Error(`${id}/${label}: substituted source was never loaded`);
    if (!/^# tests \d+/m.test(r.stdout) || !/^# fail \d+/m.test(r.stdout)) throw new Error(`${id}/${label}: incomplete TAP`);
    const totals = Object.fromEntries(['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'].map(k => {
      const matches = [...r.stdout.matchAll(new RegExp(`^# ${k} (\\d+)$`, 'gm'))];
      if (matches.length !== 1) throw new Error(`${id}/${label}: missing or ambiguous ${k} total`);
      return [k, Number(matches[0][1])];
    }));
    if (!totals.tests || totals.cancelled || totals.skipped || totals.todo || totals.tests !== totals.pass + totals.fail ||
        (r.status === 1) !== (totals.fail > 0) || (totals.fail && !/^not ok /m.test(r.stdout)))
      throw new Error(`${id}/${label}: incomplete, skipped or inconsistent test execution`);
    return { killed: r.status === 1, failures: [...r.stdout.matchAll(/^not ok .*$/gm)].map(m => m[0]),
      ...(namePattern ? { selectedFile: selected[0], testNamePattern: namePattern } : {}),
      tests: Number(r.stdout.match(/^# tests (\d+)/m)[1]), skipped: Number(r.stdout.match(/^# skipped (\d+)/m)?.[1] || 0),
      tapSha256: hash((r.stdout || '') + (r.stderr || '')) };
  }
  console.log(`${id}: ${phase} baseline (${tests.length} files)`);
  const baseline = saved?.baseline || run('baseline', src);
  if (baseline.killed) throw new Error(`${id}: baseline failed; inspect scratch TAP; no results published`);
  const addedBaseline = saved?.addedBaseline || (added.length && phase === 'after' ? run('added-baseline', src, added) : null);
  if (addedBaseline?.killed) throw new Error(`${id}: added tests fail on original`);
  const extraBaselines = saved?.extraBaselines || {};
  for (const [file, original] of Object.entries(extraSources)) {
    const old = [...new Set(spec.mutants.filter(m => m.file === file).flatMap(m => m.tests))];
    const selected = phase === 'after' ? [...added, ...old] : old;
    extraBaselines[file] ||= run('extra-baseline-' + path.basename(file), original.text, selected, null, file);
    if (extraBaselines[file].killed) throw new Error(`${file}: extra original baseline failed`);
  }
  const records = saved?.records || [];
  const checkpoint = () => writeFileSync(checkpointFile, JSON.stringify({ scopeHash, baseline, addedBaseline, extraBaselines, records, recovery: saved?.recovery || null }, null, 2) + '\n');
  checkpoint();
  for (const m of spec.mutants) {
    if (records.some(r => r.id === m.id)) { console.log(`${id} ${m.id}: validated checkpoint`); continue; }
    const target = m.file || spec.file;
    const original = m.file ? extraSources[m.file].text : src;
    const selected = m.tests ? (phase === 'after' ? [...added, ...m.tests] : m.tests) : tests;
    const lines = original.split('\n');
    const line = lines[m.line - 1];
    if (line !== m.context || line.indexOf(m.from) !== line.lastIndexOf(m.from) || !line.includes(m.from)) throw new Error(`${id}/${m.id}: ambiguous site`);
    lines[m.line - 1] = line.replace(m.from, m.to);
    const mutant = lines.join('\n');
    let r, priorityBaseline = null;
    if (id === 'tsa' && m.id === 'M10') {
      // The erroneous drift makes later large futility scenarios very slow.
      // Run an EXISTING two-look RTSA test first, with complete TAP, not a timeout kill.
      const first = [unit + 'sequential-ma-r-validation.test.mjs'];
      const pattern = 'per-side convention equals RTSA';
      priorityBaseline = run(`${m.id}-priority-baseline`, src, first, pattern);
      if (priorityBaseline.killed) throw new Error('Priority original baseline failed');
      r = run(`${m.id}-priority`, mutant, first, pattern);
      if (!r.killed) r = run(m.id, mutant);
    } else r = run(m.id, mutant, selected, null, target);
    let proof = null;
    if (phase === 'after' && added.length) {
      const old = JSON.parse(readFileSync(path.join(here, 'results', `${id}-before.json`), 'utf8'));
      if (!old.mutants.find(x => x.id === m.id).killed) proof = run(`${m.id}-added-only`, mutant, added, null, target);
    }
    records.push({ ...m, ...r, ...(m.tests ? { selectedTests: selected } : {}), proof, ...(priorityBaseline ? { priorityBaseline } : {}) });
    checkpoint();
    console.log(`${id} ${m.id}: ${r.killed ? 'killed' : 'survived'}`);
  }
  if (!source.equals(readFileSync(path.join(root, spec.file)))) throw new Error(`${id}: production bytes changed`);
  for (const [file, original] of Object.entries(extraSources)) if (!original.bytes.equals(readFileSync(path.join(root, file)))) throw new Error(`${file}: production bytes changed`);
  const result = { id, phase, node: process.version, sourceSha256: hash(src), tests,
    testNamePatterns: spec.testNamePatterns || {},
    testHashes,
    extraSourceSha256: spec.extraSourceSha256 || {}, extraBaselines,
    recovery: saved?.recovery || null,
    baseline, addedBaseline, planted: records.length, killed: records.filter(r => r.killed).length, mutants: records };
  writeFileSync(path.join(here, 'results', `${id}-${phase}.json`), JSON.stringify(result, null, 2) + '\n');
  unlinkSync(checkpointFile); // completed reruns start fresh; only interrupted experiments resume
}
