// Real native R reads the exact CSV exported by run-round3.cjs; never regenerates data.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const { runR } = require('./native-r.cjs');
const { args, sha, read, write, R_ARMS, normalise } = require('./run-round3.cjs');
function cli(argv) {
  const rest = [], extra = {};
  for (let i = 0; i < argv.length; i++) {
    if (['--slice', '--merge'].includes(argv[i])) {
      const key = argv[i].slice(2);
      if (extra[key] !== undefined || !argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('Invalid ' + key);
      extra[key] = argv[++i];
    } else rest.push(argv[i]);
  }
  return { ...args(rest), ...extra };
}
function positive(s) {
  if (!/^[1-9][0-9]*$/.test(String(s)) || !Number.isSafeInteger(Number(s))) throw new Error('Invalid slice count');
  return Number(s);
}
function selection(o) {
  if (o.slice !== undefined && o.merge !== undefined) throw new Error('Choose slice or merge');
  if (o.merge !== undefined) return { n: positive(o.merge) };
  if (o.slice === undefined) return null;
  const m = /^(0|[1-9][0-9]*)\/([1-9][0-9]*)$/.exec(o.slice);
  if (!m) throw new Error('Invalid slice K/N');
  const k = Number(m[1]), n = positive(m[2]);
  if (!Number.isSafeInteger(k) || k >= n) throw new Error('Invalid slice index');
  return { k, n };
}
const sliceName = (k, n) => `r-raw.slice-${k}-of-${n}.json`;
const idsFor = (m, k, n) => m.conditions.filter((c, i) => i % n === k).map(c => c.id);
// R split(interaction(id, rep)) sorts numeric factor levels, with id varying fastest.
function orderedKeys(m, limit, ids) {
  if (new Set(ids).size !== ids.length || ids.some(id => !Number.isSafeInteger(id)) ||
      new Set(m.reps).size !== m.reps.length || m.reps.some(rep => !Number.isSafeInteger(rep))) throw new Error('Invalid numeric IDs/repetitions');
  return [...m.reps].filter(rep => rep <= limit).sort((a,b) => a-b)
    .flatMap(rep => [...ids].sort((a,b) => a-b).flatMap(id => R_ARMS.map(arm => `${id}/${rep}/${arm}`)));
}
const keyOf = f => `${f.id}/${f.rep}/${f.arm}`;
function checkOrder(records, keys) {
  if (!Array.isArray(records) || records.length !== keys.length || records.some((f, i) => keyOf(f) !== keys[i]))
    throw new Error('Missing, duplicate, unexpected or wrong order slice records');
}
function sliced(o, dir, manifest, csv, limit, sel) {
  const manifestHash = sha(JSON.stringify(manifest));
  if (sel.k !== undefined) {
    const { k, n } = sel, target = path.join(dir, sliceName(k, n)), ids = idsFor(manifest, k, n);
    if (fs.existsSync(target)) throw new Error('Slice output already exists');
    // Keep original CSV rows byte-for-byte, including order; never call the generator.
    const lines = fs.readFileSync(csv, 'utf8').trimEnd().split('\n'), selected = new Set(ids);
    const text = [lines[0], ...lines.slice(1).filter(line => selected.has(Number(line.split(',')[0])))].join('\n') + '\n';
    const temp = fs.mkdtempSync(path.join(dir, `.r-slice-${k}-`));
    try {
      const subset = path.join(temp, 'datasets.csv'), raw = path.join(temp, 'raw.json');
      fs.writeFileSync(subset, text, { flag: 'wx' });
      // Even an empty slice executes the same R entry point and records its real versions/startup.
      const r = runR('r-run-round3.R', [subset, raw, String(limit)]), data = read(raw);
      checkOrder(data.records, orderedKeys(manifest, limit, ids));
      write(target, { manifestHash, csvHash: manifest.csvHash, rReps: limit,
        slice: { k, n, ids }, versions: data.versions, startup: r.stderr, records: data.records });
      console.log(`Native R slice ${k}/${n}: ${ids.length} settings, ${data.records.length} fits${ids.length ? '' : ' (empty slice)'}`);
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
    return null;
  }
  const names = Array.from({ length: sel.n }, (_, k) => sliceName(k, sel.n));
  const found = fs.readdirSync(dir).filter(f => /^r-raw\.slice-.*\.json$/.test(f));
  if (JSON.stringify(found.sort()) !== JSON.stringify([...names].sort())) throw new Error('Missing, duplicate or unexpected slice files');
  let first;
  const records = [];
  for (let k = 0; k < sel.n; k++) {
    const data = read(path.join(dir, names[k])), ids = idsFor(manifest, k, sel.n);
    if (data.manifestHash !== manifestHash || data.csvHash !== manifest.csvHash || data.rReps !== limit) throw new Error('Slice hash/repetition mismatch');
    if (JSON.stringify(data.slice) !== JSON.stringify({ k, n: sel.n, ids })) throw new Error('Duplicate or mismatched slice identity');
    if (!first) first = data;
    if (JSON.stringify(data.versions) !== JSON.stringify(first.versions) || data.startup !== first.startup) throw new Error('Slice versions/startup mismatch');
    checkOrder(data.records, orderedKeys(manifest, limit, ids));
    for (const record of data.records) records.push(record);
  }
  const order = new Map(orderedKeys(manifest, limit, manifest.conditions.map(c => c.id)).map((key, i) => [key, i]));
  records.sort((a,b) => order.get(keyOf(a)) - order.get(keyOf(b)));
  return { data: { versions: first.versions, records }, r: { stderr: first.startup } };
}
function run(o) {
  const sel = selection(o);
  if (!o.input) throw new Error('--input is required');
  const dir = path.resolve(o.input), manifest = read(path.join(dir, 'manifest.json'));
  if (!['smoke', 'benchmark'].includes(manifest.mode) || manifest.seedBase !== (manifest.mode === 'smoke' ? 20260101 : 20261230)) throw new Error('Invalid mode/seed');
  const limit = Number(o['r-reps'] || 1000);
  if (![300, 1000].includes(limit)) throw new Error('--r-reps must be 300 or 1000');
  const csv = path.join(dir, 'datasets.csv');
  if (sha(fs.readFileSync(csv)) !== manifest.csvHash) throw new Error('Exported CSV hash mismatch');
  if (sha(JSON.stringify(read(path.join(dir, 'datasets.json')))) !== manifest.datasetsHash) throw new Error('Dataset hash mismatch');
  const dest = path.join(dir, 'r-results.json'), raw = path.join(dir, 'r-raw.json');
  if (fs.existsSync(dest) || fs.existsSync(raw)) throw new Error('R output already exists');
  let r, data;
  if (sel) {
    const result = sliced(o, dir, manifest, csv, limit, sel);
    if (!result) return;
    ({ r, data } = result);
    write(raw, data);
  } else {
    r = runR('r-run-round3.R', [csv, raw, String(limit)]);
    data = read(raw);
  }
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
if (require.main === module) run(cli(process.argv.slice(2)));
module.exports = { run, cli, selection, idsFor, orderedKeys, checkOrder };
