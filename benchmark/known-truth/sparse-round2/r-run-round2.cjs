// Real native R reads the exact CSV exported by run-round2.cjs; never regenerates data.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const { runR } = require('./native-r.cjs');
const { args, sha, read, write, R_ARMS, normalise } = require('./run-round2.cjs');
function run(o) {
  if (!o.input) throw new Error('--input is required');
  const dir = path.resolve(o.input), manifest = read(path.join(dir, 'manifest.json'));
  if (!['smoke', 'benchmark'].includes(manifest.mode) || manifest.seedBase !== (manifest.mode === 'smoke' ? 20260101 : 20261229)) throw new Error('Invalid mode/seed');
  const limit = Number(o['r-reps'] || 1000);
  if (![300, 1000].includes(limit)) throw new Error('--r-reps must be 300 or 1000');
  const csv = path.join(dir, 'datasets.csv');
  if (sha(fs.readFileSync(csv)) !== manifest.csvHash) throw new Error('Exported CSV hash mismatch');
  if (sha(JSON.stringify(read(path.join(dir, 'datasets.json')))) !== manifest.datasetsHash) throw new Error('Dataset hash mismatch');
  const dest = path.join(dir, 'r-results.json'), raw = path.join(dir, 'r-raw.json');
  if (fs.existsSync(dest) || fs.existsSync(raw)) throw new Error('R output already exists');
  const r = runR('r-run-round2.R', [csv, raw, String(limit)]);
  const data = read(raw);
  const expected = new Set(manifest.conditions.flatMap(c => manifest.reps.filter(rep => rep <= limit).flatMap(rep => R_ARMS.map(a => `${c.id}/${rep}/${a}`))));
  for (const f of data.records) {
    const key = `${f.id}/${f.rep}/${f.arm}`;
    if (!expected.delete(key)) throw new Error('Unexpected or duplicate R result: ' + key);
    Object.assign(f, normalise(f));
  }
  if (expected.size) throw new Error('Missing R results: ' + expected.size);
  if (!data.versions.R || !data.versions.meta || !data.versions.metafor) throw new Error('Missing R versions');
  write(dest, { manifestHash: sha(JSON.stringify(manifest)), csvHash: manifest.csvHash,
    rReps: limit, versions: data.versions, startup: r.stderr, records: data.records });
  console.log(`Native R: ${data.records.length} fits; ${JSON.stringify(data.versions)}`);
}
if (require.main === module) run(args(process.argv.slice(2)));
module.exports = { run };
