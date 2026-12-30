// Explicit --smoke or --benchmark required. No benchmark is run during Part A.
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { dataset } = require('../binary/sim.cjs');
const { METHODS } = require('../binary/methods.cjs');
const MH = require('../../../shared/mh-jackknife.js');
const CONDITIONS = require('./conditions.json');
const JS_ARMS = ['mh_jk', 'mh_rbg', 'suggested'];
const PCL_ARM = 'pcl_re';
const R_ARMS = ['rma_default', 'rma_knha', 'rma_mh', 'metabin_common', 'metabin_random', 'metabin_random_hk'];
const BAR_ARMS = R_ARMS.filter(x => x !== 'rma_knha');
const sha = x => crypto.createHash('sha256').update(x).digest('hex');
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
function write(f, value) { fs.writeFileSync(f, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' }); }
function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (['--smoke', '--benchmark'].includes(a)) o[a.slice(2)] = true;
    else if (['--out', '--input', '--r-reps'].includes(a) && argv[i + 1] && !argv[i + 1].startsWith('--')) o[a.slice(2)] = argv[++i];
    else throw new Error('Unknown or incomplete argument: ' + a);
  }
  return o;
}
function normalise(f) {
  if (f && f.ok !== false && [f.est, f.lo, f.hi].every(Number.isFinite) && f.lo <= f.hi)
    return { ...f, ok: true };
  return { ok: false, reason: f?.reason || 'nonfinite_or_missing_interval' };
}
function provenance() {
  const root = path.resolve(__dirname, '../../..');
  const files = fs.readdirSync(path.join(root, 'shared')).filter(f => f.endsWith('.js')).map(f => 'shared/' + f)
    .concat(['benchmark/known-truth/binary/sim.cjs', 'benchmark/known-truth/binary/methods.cjs'],
      fs.readdirSync(__dirname).filter(f => /\.(cjs|R|json|md)$/.test(f)).map(f => 'benchmark/known-truth/sparse-round3/' + f));
  const baseline = '262ccdc';
  const suggestedFiles = ['shared/analysis-plan.js', 'shared/analysis-plan-pairwise.js', 'shared/analyse-my-data.js'];
  for (const f of suggestedFiles) {
    const original = execFileSync('git', ['show', baseline + ':' + f], { cwd: root });
    const canonical = b => b.toString('utf8').replace(/\r\n/g, '\n');
    if (canonical(original) !== canonical(fs.readFileSync(path.join(root, f)))) throw new Error('Suggested-analysis baseline changed: ' + f);
  }
  return { suggestedBaseline: baseline, commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    node: process.version, files: Object.fromEntries(files.map(f => [f, sha(fs.readFileSync(path.join(root, f)))])) };
}
function run(o) {
  if (!!o.smoke === !!o.benchmark) throw new Error('Choose exactly one of --smoke and --benchmark');
  if (!o.out) throw new Error('--out is required (new directory)');
  const mode = o.smoke ? 'smoke' : 'benchmark', seedBase = o.smoke ? 20260101 : 20261230;
  const conditions = o.smoke ? CONDITIONS.filter(c => [6001, 6002, 6201, 6202].includes(c.id)) : CONDITIONS;
  const reps = o.smoke ? [1, 2, 501, 502] : Array.from({ length: 1000 }, (_, i) => i + 1);
  if (fs.existsSync(o.out)) throw new Error('Output directory already exists; refusing stale/mixed data');
  const source = provenance(); // verify descriptive-arm baseline before generating any dataset
  fs.mkdirSync(o.out, { recursive: true });
  const records = [], results = [], csv = ['id,rep,study,e1,n1,e0,n0'];
  const methods = { mh_jk: MH.fit, mh_rbg: METHODS.mh, suggested: METHODS.suggested };
  for (const c of conditions) for (const rep of reps) {
    const rows = dataset(c, rep, seedBase);
    records.push({ id: c.id, rep, rows });
    rows.forEach((r, i) => csv.push([c.id, rep, i + 1, r.e1, r.n1, r.e0, r.n0].join(',')));
    for (const arm of JS_ARMS) {
      let fit;
      try { fit = rows.every(r => r.e1 === 0 && r.e0 === 0) ? { ok: false, reason: 'no_events_in_any_study' } : normalise(methods[arm](rows)); } catch (e) { fit = { ok: false, reason: String(e.message) }; }
      results.push({ id: c.id, rep, arm, ...fit });
    }
  }
  const csvText = csv.join('\n') + '\n';
  const manifest = { schema: 1, mode, seedBase, conditions, reps, source,
    datasetsHash: sha(JSON.stringify(records)), csvHash: sha(csvText), jsArms: JS_ARMS, pclArm: PCL_ARM, rArms: R_ARMS };
  fs.writeFileSync(path.join(o.out, 'datasets.csv'), csvText, { flag: 'wx' });
  write(path.join(o.out, 'datasets.json'), records);
  write(path.join(o.out, 'manifest.json'), manifest);
  write(path.join(o.out, 'js-results.json'), { manifestHash: sha(JSON.stringify(manifest)), records: results });
  console.log(`${mode}: ${records.length} datasets, seedBase ${seedBase}; JS descriptive arms complete; PCL-RE and native R still required`);
}
if (require.main === module) run(args(process.argv.slice(2)));
module.exports = { run, args, sha, read, write, normalise, CONDITIONS, JS_ARMS, PCL_ARM, R_ARMS, BAR_ARMS };
