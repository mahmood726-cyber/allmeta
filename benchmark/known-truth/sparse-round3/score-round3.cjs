// Frozen-protocol scoring. Smoke data and incomplete real-R runs cannot pass the bar.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const { args, read, write, sha, CONDITIONS, JS_ARMS, PCL_ARM, R_ARMS, BAR_ARMS } = require('./run-round3.cjs');
const ARMS = [...JS_ARMS, PCL_ARM, ...R_ARMS];
const WINDOWS = { first: [1, 500], second: [501, 1000], all: [1, 1000] };
const median = a => { a = a.slice().sort((x, y) => x-y); return a.length ? (a[Math.floor((a.length-1)/2)] + a[Math.floor(a.length/2)]) / 2 : null; };
const seRate = (p, n) => n ? Math.sqrt(p*(1-p)/n) : null;
function score(records, truth) {
  const n = records.length, good = records.filter(f => f.ok), ok = good.length;
  const errors = good.map(f => f.est-truth), squares = errors.map(x => x*x);
  const covered = good.filter(f => f.lo <= truth && truth <= f.hi).length;
  const mean = a => a.length ? a.reduce((s, x) => s+x, 0)/a.length : null;
  const seMean = a => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((s,x) => s+(x-m)**2,0)/(a.length*(a.length-1))) : null; };
  const coverage = ok ? covered/ok : null, fail = n ? (n-ok)/n : null, coverageOfAll = n ? covered/n : null;
  const rmse = ok ? Math.sqrt(mean(squares)) : null;
  return { n, ok, failures: n-ok, fail, bias: mean(errors), rmse, coverage,
    width: median(good.map(f => f.hi-f.lo)), coverageOfAll,
    mcse: { fail: n ? seRate(fail,n) : null, bias: seMean(errors),
      rmse: ok > 1 && rmse > 0 ? seMean(squares)/(2*rmse) : null,
      coverage: seRate(coverage,ok), coverageOfAll: n ? seRate(coverageOfAll,n) : null } };
}
const inBand = s => s.n > 0 && s.coverage !== null && s.coverage >= .93 && s.coverage <= .97 && s.fail <= .01;
function aggregate(scores) {
  const eligible = scores.filter(s => s.n && s.fail <= .01 && s.coverage !== null);
  return { settings: scores.length, nMin: Math.min(...scores.map(s => s.n)), nMax: Math.max(...scores.map(s => s.n)),
    inBand: scores.filter(inBand).length, below90: scores.filter(s => s.coverage !== null && s.coverage < .90).length,
    eligible: eligible.length, minCoverage: eligible.length ? Math.min(...eligible.map(s => s.coverage)) : null,
    maxFail: scores.some(s => s.n) ? Math.max(...scores.filter(s => s.n).map(s => s.fail)) : null, medianWidth: median(scores.map(s => s.width).filter(x => x !== null)) };
}
function compare(candidate, comparator, margin, complete) {
  if (!complete) return { rule1: null, rule2: null, rule3: null, pass: null, reason: 'incomplete repetitions or settings' };
  const rule1 = candidate.inBand-comparator.inBand >= margin;
  const rule2 = candidate.minCoverage !== null && comparator.minCoverage !== null && candidate.minCoverage > comparator.minCoverage;
  const rule3 = candidate.below90 <= comparator.below90;
  return { rule1, rule2, rule3, pass: rule1 && rule2 && rule3 };
}
function validateRecords(records, conditions, reps, arms) {
  const expected = new Set(conditions.flatMap(c => reps.flatMap(r => arms.map(a => `${c.id}/${r}/${a}`))));
  const map = new Map();
  for (const f of records) {
    const key = `${f.id}/${f.rep}/${f.arm}`;
    if (!expected.delete(key)) throw new Error('Unexpected/duplicate result ' + key);
    if (typeof f.ok !== 'boolean' || (f.ok && (![f.est,f.lo,f.hi].every(Number.isFinite) || f.lo > f.hi)) || (!f.ok && !f.reason))
      throw new Error('Malformed result ' + key);
    map.set(key, f);
  }
  if (expected.size) throw new Error('Missing results: ' + expected.size);
  return map;
}
function load(dir) {
  const m = read(path.join(dir,'manifest.json'));
  if (m.schema !== 1 || !['smoke','benchmark'].includes(m.mode) || m.seedBase !== (m.mode === 'smoke' ? 20260101 : 20261230)) throw new Error('Invalid manifest mode/seed');
  const expectedConditions = m.mode === 'smoke' ? CONDITIONS.filter(c => [6001,6002,6201,6202].includes(c.id)) : CONDITIONS;
  const expectedReps = m.mode === 'smoke' ? [1,2,501,502] : Array.from({length:1000},(_,i)=>i+1);
  if (JSON.stringify(m.conditions) !== JSON.stringify(expectedConditions) || JSON.stringify(m.reps) !== JSON.stringify(expectedReps)) throw new Error('Grid/repetition mismatch');
  if (JSON.stringify(m.jsArms) !== JSON.stringify(JS_ARMS) || m.pclArm !== PCL_ARM || JSON.stringify(m.rArms) !== JSON.stringify(R_ARMS)) throw new Error('Arm mismatch');
  const data = read(path.join(dir,'datasets.json'));
  if (sha(JSON.stringify(data)) !== m.datasetsHash || sha(fs.readFileSync(path.join(dir,'datasets.csv'))) !== m.csvHash) throw new Error('Dataset hash mismatch');
  const expectedData = new Set(m.conditions.flatMap(c => m.reps.map(rep => `${c.id}/${rep}`)));
  const csv = ['id,rep,study,e1,n1,e0,n0'];
  for (const d of data) {
    const c = m.conditions.find(c => c.id === d.id);
    if (!c || !expectedData.delete(`${d.id}/${d.rep}`) || d.rows.length !== c.k) throw new Error('Dataset shape mismatch');
    d.rows.forEach((r,i) => {
      if (![r.e1,r.n1,r.e0,r.n0].every(Number.isSafeInteger) || r.n1 <= 0 || r.n0 <= 0 || r.e1 < 0 || r.e0 < 0 || r.e1 > r.n1 || r.e0 > r.n0) throw new Error('Invalid exported count');
      csv.push([d.id,d.rep,i+1,r.e1,r.n1,r.e0,r.n0].join(','));
    });
  }
  if (expectedData.size || sha(csv.join('\n')+'\n') !== m.csvHash) throw new Error('JS/R dataset exports differ');
  const j = read(path.join(dir,'js-results.json')), r = read(path.join(dir,'r-results.json')), p = read(path.join(dir,'pcl-results.json'));
  if (j.manifestHash !== sha(JSON.stringify(m)) || r.manifestHash !== j.manifestHash || r.csvHash !== m.csvHash || p.manifestHash !== j.manifestHash || p.csvHash !== m.csvHash) throw new Error('Results provenance mismatch');
  if (![300,1000].includes(r.rReps) || !r.versions?.R || !r.versions?.metafor || !r.versions?.meta) throw new Error('Invalid R metadata');
  const jr = validateRecords(j.records,m.conditions,m.reps,JS_ARMS);
  const rr = validateRecords(r.records,m.conditions,m.reps.filter(rep=>rep<=r.rReps),R_ARMS);
  const pr = validateRecords(p.records,m.conditions,m.reps,[PCL_ARM]);
  return { m, r, map: new Map([...jr,...pr,...rr]) };
}
// Part 0 of the bar: PCL-RE answers on every dataset on which at least one bar R arm gives a finite estimate and limits.
function part0(m, map, rReps) {
  let datasets = 0, rAnswered = 0, pclFailures = 0; const exceptions = [];
  for (const c of m.conditions) for (const rep of m.reps.filter(x => x <= rReps)) {
    datasets++;
    const pcl = map.get(`${c.id}/${rep}/${PCL_ARM}`);
    if (!pcl.ok) pclFailures++;
    if (BAR_ARMS.some(a => map.get(`${c.id}/${rep}/${a}`).ok)) {
      rAnswered++;
      if (!pcl.ok) exceptions.push({ id: c.id, rep, reason: pcl.reason });
    }
  }
  return { datasets, rAnswered, pclFailures, exceptionCount: exceptions.length, exceptions: exceptions.slice(0, 50),
    pass: m.mode === 'benchmark' && rReps === 1000 && m.conditions.length === 192 && datasets === 192 * 1000 && exceptions.length === 0 && pclFailures === 0 };
}
function report(bundle) {
  const { m, r, map } = bundle;
  const out = { mode:m.mode, seedBase:m.seedBase, versions:r.versions, source:m.source,
    datasetsHash:m.datasetsHash, rReps:r.rReps, part0:part0(m, map, r.rReps), cells:[], summaries:[], checks:[], advantages:[] };
  for (const grid of ['A','B']) for (const [window,[start,end]] of Object.entries(WINDOWS)) {
    const conditions = m.conditions.filter(c => c.grid === grid), summaries = {};
    for (const arm of ARMS) {
      const cells = conditions.map(c => {
        const records = m.reps.filter(rep=>rep>=start && rep<=end).map(rep=>map.get(`${c.id}/${rep}/${arm}`)).filter(Boolean);
        const s = score(records,c.theta);
        const cell = { grid, window, id:c.id, arm, ...s, inBand:inBand(s) }; out.cells.push(cell); return cell;
      });
      summaries[arm] = aggregate(cells);
      out.summaries.push({ grid, window, arm, ...summaries[arm] });
    }
    const complete = m.mode === 'benchmark' && conditions.length === (grid === 'A' ? 144 : 48) &&
      ARMS.every(a => summaries[a].nMin === end-start+1 && summaries[a].nMax === end-start+1);
    for (const arm of BAR_ARMS) out.checks.push({ grid, window, arm,
      ...compare(summaries[PCL_ARM],summaries[arm],grid === 'A' ? 10 : 4,complete) });
    for (const c of conditions) {
      const get = arm => out.cells.find(s=>s.grid===grid && s.window===window && s.id===c.id && s.arm===arm);
      const candidate = get(PCL_ARM);
      for (const arm of BAR_ARMS) {
        const other = get(arm);
        // Symmetric descriptive comparisons; these do not replace any bar rule.
        for (const [winner,a,b] of [['PCL-RE',candidate,other],['R',other,candidate]]) {
          const reasons = [];
          if (a.inBand && !b.inBand) reasons.push('in band only');
          if (a.n && b.n && a.fail < b.fail) reasons.push('lower failure rate');
          if (a.coverage !== null && b.coverage !== null && Math.abs(a.coverage-.95) < Math.abs(b.coverage-.95)) reasons.push('coverage closer to .95');
          if (reasons.length) out.advantages.push({grid,window,id:c.id,arm,winner,reasons,candidate,other});
        }
      }
    }
  }
  // Require every comparison: both grids, both independent halves, and all repetitions.
  const binding = out.checks;
  out.pass = binding.some(c=>c.pass === null) ? null : (binding.every(c=>c.pass) && out.part0.pass);
  out.verdict = m.mode === 'smoke' ? 'DEVELOPMENT SMOKE ONLY - no benchmark verdict' : out.pass === null ?
    'INCOMPLETE - no benchmark verdict; both independent halves require real R' : out.pass ?
    'Beats R on sparse 1:4 counts (the whole pre-declared bar passed)' : 'did not beat R on sparse 1:4 counts';
  return out;
}
const fmt = x => x === null || !Number.isFinite(x) ? 'NA' : Number.isInteger(x) ? String(x) : x.toFixed(5);
function markdown(o) {
  const lines = ['# Sparse 1:4 counts: round 3 (PCL-RE)','',o.verdict,'',
    `Mode: ${o.mode}; seedBase: ${o.seedBase}; R repetition limit: ${o.rReps}.`,
    `Native versions: ${JSON.stringify(o.versions)}. Dataset SHA-256: ${o.datasetsHash}.`,
    '', 'Coverage is conditional on a finite answer. Coverage of all counts failures as misses. In band: coverage 0.93?0.97 inclusive and failure rate at most 1%. Lowest coverage excludes settings with more than 1% failures. Empty eligible sets cannot satisfy rule 2.',
    'The bar requires both grids, both halves and all repetitions against each of five R arms. rma_knha and the descriptive JS arms (mh_jk, mh_rbg, suggested) do not enter the bar. Part 0 (PCL-RE answers whenever a bar R arm does, zero exceptions, its own failure rate 0) is reported below and is part of the bar.',
    'MCSEs: binomial for rates; sample standard error for bias; delta method for RMSE. Median width is descriptive. Missing R repetitions are not imputed or counted as fit failures.',
    '', '## Part 0: answers whenever R does','', `Datasets: ${o.part0.datasets}; with an answer from at least one bar R arm: ${o.part0.rAnswered}; PCL-RE failures: ${o.part0.pclFailures}; exceptions (R answers, PCL-RE does not): ${o.part0.exceptionCount}; part 0 passed: ${o.part0.pass}.`, '', '## Grid and half summaries','',
    '| Grid | Repetitions | Arm | Settings | n range | In band | Coverage <.90 | Eligible | Lowest coverage | Maximum failure | Median width |',
    '|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const s of o.summaries) lines.push(`| ${s.grid} | ${s.window} | ${s.arm} | ${s.settings} | ${s.nMin}?${s.nMax} | ${s.inBand} | ${s.below90} | ${s.eligible} | ${fmt(s.minCoverage)} | ${fmt(s.maxFail)} | ${fmt(s.medianWidth)} |`);
  lines.push('', '## Rules 1?3, each R comparator','', '| Grid | Repetitions | R arm | Rule 1 | Rule 2 | Rule 3 | Pass |','|---|---|---|---|---|---|---|');
  for (const s of o.checks) lines.push(`| ${s.grid} | ${s.window} | ${s.arm} | ${s.rule1 ?? 'not scored'} | ${s.rule2 ?? 'not scored'} | ${s.rule3 ?? 'not scored'} | ${s.pass ?? 'not scored'} |`);
  for (const winner of ['R','PCL-RE']) {
    lines.push('', `## Settings with a descriptive advantage for ${winner}`, '',
      'Same criteria and columns in both directions; comparisons are descriptive, especially if repetition counts differ. Higher coverage alone is not treated as better when it moves farther from .95.', '',
      '| Grid | Repetitions | Setting | R arm | Advantage | PCL-RE n | R n | PCL-RE coverage | R coverage | PCL-RE fail | R fail |', '|---|---|---|---|---|---|---|---|---|---|---|');
    const advantages = o.advantages.filter(a=>a.winner===winner);
    for (const a of advantages) lines.push(`| ${a.grid} | ${a.window} | ${a.id} | ${a.arm} | ${a.reasons.join('; ')} | ${a.candidate.n} | ${a.other.n} | ${fmt(a.candidate.coverage)} | ${fmt(a.other.coverage)} | ${fmt(a.candidate.fail)} | ${fmt(a.other.fail)} |`);
    if (!advantages.length) lines.push('| ? | ? | ? | ? | None | ? | ? | ? | ? | ? | ? |');
  }
  lines.push('', '## All setting-level measures', '', '| Grid | Repetitions | Setting | Arm | n | Fail (MCSE) | Bias (MCSE) | RMSE (MCSE) | Coverage (MCSE) | Coverage of all (MCSE) | Median width |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const s of o.cells) lines.push(`| ${s.grid} | ${s.window} | ${s.id} | ${s.arm} | ${s.n} | ${fmt(s.fail)} (${fmt(s.mcse.fail)}) | ${fmt(s.bias)} (${fmt(s.mcse.bias)}) | ${fmt(s.rmse)} (${fmt(s.mcse.rmse)}) | ${fmt(s.coverage)} (${fmt(s.mcse.coverage)}) | ${fmt(s.coverageOfAll)} (${fmt(s.mcse.coverageOfAll)}) | ${fmt(s.width)} |`);
  return lines.join('\n')+'\n';
}
function main(o) {
  if (!o.input || !o.out) throw new Error('--input and --out required');
  const out = report(load(o.input));
  fs.mkdirSync(o.out,{recursive:true});
  const md = path.join(o.out,'RESULTS-round3.md'), json = path.join(o.out,'results-round3.json');
  if (fs.existsSync(md) || fs.existsSync(json)) throw new Error('Score output exists; refusing overwrite');
  write(json,out); fs.writeFileSync(md,markdown(out),{flag:'wx'});
  console.log(out.verdict);
}
if (require.main === module) main(args(process.argv.slice(2)));
module.exports = { score, inBand, aggregate, compare, validateRecords, part0, load, report, markdown, main };
