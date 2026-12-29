import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const source = join(root, 'validation/r-coverage');
const builder = join(source, 'build_public_page.py');
const html = readFileSync(join(root,'checked-against-r/index.html'),'utf8');
const blob = html.match(/<script id="coverage-data" type="application\/json">(.*?)<\/script>/s)[1];
const data = JSON.parse(blob);
const summary = JSON.parse(readFileSync(join(source,'summary.json'),'utf8'));
const ledger = readFileSync(join(source,'round2-ledger.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse);
const python = process.env.PYTHON || 'python';
function run(args) { return spawnSync(python,[builder,...args],{encoding:'utf8',cwd:root,maxBuffer:2*1024*1024}); }
function isolated(change) {
  const dir=mkdtempSync(join(tmpdir(),'r-coverage-'));
  try {
    for(const name of data.sources) writeFileSync(join(dir,name),readFileSync(join(source,name)));
    change(dir);
    return run(['--source-dir',dir,'--json']);
  } finally { rmSync(dir,{recursive:true,force:true}); }
}

test('builder is deterministic from only the five small files and the island is current',()=> {
  const check=run(['--check']); assert.equal(check.status,0,check.stderr);
  const built=isolated(()=>{}); assert.equal(built.status,0,built.stderr);
  assert.equal(built.stdout.trim(),blob);
  assert.equal(run(['--json']).stdout.trim(),blob);
  assert.equal((html.match(/type="application\/json"/g)||[]).length,1);
  assert.ok(Buffer.byteLength(blob)<200_000,'keep the public projection compact');
});

test('inventory membership, totals and per-page round-two counts match source records',()=> {
  const inventory=JSON.parse(readFileSync(join(source,'inventory.json'),'utf8'));
  const at=inventory.columns.indexOf('page');
  assert.deepEqual(data.tools.map(t=>t.page).sort(),inventory.rows.map(r=>r[at]).sort());
  for(const [k,v] of Object.entries(data.totals)) assert.deepEqual(v,summary[k]);
  assert.equal(data.tools.reduce((n,t)=>n+t.configurations,0),summary.all_generic_comparison_records);
  assert.equal(data.tools.reduce((n,t)=>n+t.classes.length,0),summary.after_total);
  assert.equal(data.tools.reduce((n,t)=>n+t.defects.length,0),summary.candidate_defects);
  for(const t of data.tools.filter(t=>t.agreement_scope==='round 2')) {
    const records=ledger.filter(r=>r.page===t.page);
    assert.equal(t.configurations,records.length);
    assert.equal(t.agreements,records.filter(r=>r.decision==='agreement').length);
  }
  assert.equal(data.tools.reduce((n,t)=>n+(t.agreements||0),0),summary.round2.decisions.agreement);
});

test('unknown agreement counts, absent oracles and never-run tools do not become passes',()=> {
  const tool=name=>data.tools.find(t=>t.page===name);
  assert.equal(tool('HTA').agreements,null);
  assert.equal(tool('webr-validator').status,'not covered');
  assert.deepEqual(tool('webr-validator').compared_with,[]);
  assert.equal(tool('courses').status,'no R comparison available');
  assert.equal(tool('courses').configurations,0);
  assert.equal(data.last_regenerated,null,'R release date is not the regeneration date');
  assert.equal(tool('exact-rare-events').agreements,0);
  assert.equal(tool('exact-rare-events').decisions['oracle unavailable'],
    ledger.filter(r=>r.page==='exact-rare-events' && r.decision==='oracle unavailable').length);
});

test('candidates retain source precision, input hashes, refusals and the recorded fixing PR',()=> {
  const candidate=name=>data.tools.find(t=>t.page===name).defects[0];
  assert.equal(candidate('HTA').status,'fixed in PR #2297');
  assert.match(candidate('HTA').input,/effect:0,se:1e-10/);
  assert.match(candidate('nma-inconsistency').input,/B,A,-3,1.4142135623730951,s2/);
  assert.match(candidate('multi-outcome-ma').value_table,/4.96145727844/);
  assert.match(candidate('rare-events-glmm').value_table,/-1.0936/);
  for(const record of ledger.filter(r=>r.decision==='page defect')) {
    const c=candidate(record.page), r=c.cases.find(x=>x.case===record.case && x.method===record.method);
    assert.equal(c.status,'open');
    for(const key of Object.keys(r)) assert.deepEqual(r[key],record[key]);
  }
  assert.equal(candidate('dose-response-ma').input,null,'do not invent vectors from a case name');
});

test('builder rejects source drift instead of emitting plausible totals',()=> {
  const result=isolated(dir=> {
    const changed=structuredClone(summary); changed.all_generic_comparison_records++;
    writeFileSync(join(dir,'summary.json'),JSON.stringify(changed));
  });
  assert.notEqual(result.status,0); assert.match(result.stderr,/Configuration total drift/);
});

test('builder rejects ledger disposition drift',()=> {
  const result=isolated(dir=> {
    const changed=structuredClone(ledger); changed[0].decision='page defect';
    writeFileSync(join(dir,'round2-ledger.jsonl'),changed.map(x=>JSON.stringify(x)).join('\n'));
  });
  assert.notEqual(result.status,0); assert.match(result.stderr,/disposition drift/);
});

test('freshness check fails for a stale island without rewriting the page',()=> {
  const dir=mkdtempSync(join(tmpdir(),'r-coverage-stale-'));
  try {
    const page=join(dir,'index.html'), stale=html.replace(blob,'{}');
    writeFileSync(page,stale);
    const result=run(['--page',page,'--check']);
    assert.notEqual(result.status,0); assert.match(result.stderr,/Public blob is stale/);
    assert.equal(readFileSync(page,'utf8'),stale);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('data strings cannot terminate the JSON island and explicit source dates propagate',()=> {
  const result=isolated(dir=> {
    const changed=structuredClone(summary); changed.last_regenerated='2026-12-28';
    changed.head='</script><script>alert(1)</script>';
    writeFileSync(join(dir,'summary.json'),JSON.stringify(changed));
  });
  assert.equal(result.status,0,result.stderr); assert.ok(!result.stdout.includes('</script>'));
  assert.equal(JSON.parse(result.stdout).last_regenerated,'2026-12-28');
  assert.equal(JSON.parse(result.stdout).audited_commits[0],'</script><script>alert(1)</script>');
});

test('hub catalog and README total/hosted counts agree',()=> {
  const result=spawnSync(process.execPath,['-e',`global.window={};require('./hub/projects.js');console.log(JSON.stringify(window.HTML_APPS_PROJECTS))`],{cwd:root,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const catalog=JSON.parse(result.stdout), readme=readFileSync(join(root,'README.md'),'utf8');
  const entry=catalog.find(p=>p.folder==='allmeta/checked-against-r');
  assert.equal(entry.path,'./checked-against-r/index.html');
  const external=catalog.filter(p=>/^https?:/.test(p.path)).length;
  assert.ok(readme.includes(`${catalog.length} catalog entries`));
  assert.ok(readme.includes(`${catalog.length-external} repository-hosted browser apps`));
  assert.ok(readme.includes(`${external} externally hosted apps`));
});
