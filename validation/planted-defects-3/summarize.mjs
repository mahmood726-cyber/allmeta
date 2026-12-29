// Rebuild evidence tables from actual runs; reject stale fingerprints and unclassified survivors.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const here=new URL('./',import.meta.url), root=new URL('../../',import.meta.url);
const json=p=>JSON.parse(readFileSync(new URL(p,here),'utf8'));
const hash=s=>createHash('sha256').update(s.replace(/\r\n?/g,'\n')).digest('hex');
const manifest=json('mutants.json'), verification=json('results/final-verification.json');
const reviewed=json('classifications.json');
const comparison=json('results/comparison.json');
const python=json('python-kills.json').kills;
assert.equal(verification.commit,manifest.commit);assert.deepEqual(verification.trackedChanges,[]);
assert.equal(verification.fail,0); assert.equal(verification.skipped,0);
assert.equal(verification.pass,verification.tests);
assert.equal(createHash('sha256').update(readFileSync(new URL('results/final-tests.tap',here))).digest('hex'),verification.tapSha256);
for(const r of verification.runs) assert.equal(hash(readFileSync(new URL(r.file,root),'utf8')),r.testSha256,r.file);
const summary=[], details=[], all=[];
const esc=s=>String(s).replaceAll('|','\\|').replaceAll('\n',' ');
for (const [id,p] of Object.entries(manifest.pages)) {
  const before=json(`results/${id}-before.json`),after=json(`results/${id}-after.json`);
  assert.equal(hash(readFileSync(new URL(p.file,root),'utf8')),p.sourceSha256);
  assert.equal(before.sourceSha256,p.sourceSha256); assert.equal(after.sourceSha256,p.sourceSha256);
  assert.equal(verification.sourceSha256[p.file],p.sourceSha256);
  for(const [file,digest] of Object.entries(p.extraSourceSha256||{})) {
    assert.equal(hash(readFileSync(new URL(file,root),'utf8')),digest);
    assert.equal(before.extraSourceSha256[file],digest);assert.equal(after.extraSourceSha256[file],digest);
    assert.equal(verification.sourceSha256[file],digest);
    assert.equal(before.extraBaselines[file].killed,false);assert.equal(after.extraBaselines[file].killed,false);
  }
  assert.equal(before.baseline.killed,false); assert.equal(after.baseline.killed,false);
  assert.deepEqual(before.tests,p.tests);
  assert.deepEqual(before.testNamePatterns||{},p.testNamePatterns||{});
  assert.deepEqual(after.testNamePatterns||{},p.testNamePatterns||{});
  for(const [file,pattern] of Object.entries(p.testNamePatterns||{})) {
    for(const run of [before,after]) assert.equal(run.baseline.files.find(r=>r.file===file)?.testNamePattern,pattern);
    const direct=verification.runs.find(r=>r.file===file);
    assert.ok(direct.command.includes('--test-name-pattern'));assert.ok(direct.command.includes(pattern));
  }
  for (const [file,h] of Object.entries(after.testHashes)) {
    assert.equal(hash(readFileSync(new URL(file,root),'utf8')),h,file);
    if (before.testHashes[file]) assert.equal(before.testHashes[file],h,file);
  }
  assert.equal(before.mutants.length,p.mutants.length); assert.equal(after.mutants.length,p.mutants.length);
  assert.equal(before.killed,before.mutants.filter(m=>m.killed).length);
  assert.equal(after.killed,after.mutants.filter(m=>m.killed).length);
  let equivalent=0,cosmetic=0,gapsClosed=0;
  for (const m of p.mutants) {
    const old=before.mutants.find(r=>r.id===m.id),now=after.mutants.find(r=>r.id===m.id), key=`${id}/${m.id}`;
    for (const r of [old,now]) for (const field of ['line','context','from','to','review','file']) assert.equal(r[field],m[field],`${key}/${field}`);
    if(m.tests) {
      assert.deepEqual(old.selectedTests,m.tests);
      assert.deepEqual(now.selectedTests,[...after.tests.filter(t=>!p.tests.includes(t)),...m.tests]);
    }
    for (const r of [old,now]) if (r.testNamePattern) {
      assert.ok(p.tests.includes(r.selectedFile));
      assert.equal(r.priorityBaseline?.killed,false);
      assert.equal(r.priorityBaseline.testNamePattern,r.testNamePattern);
      assert.equal(r.skipped,0);assert.equal(r.priorityBaseline.skipped,0);
    }
    assert.ok(m.review);
    let classification,evidence;
    if (old.killed) {
      assert.ok(now.killed,`${key}: lost kill`);
      classification='killed before'; evidence=old.failures.join('; ');
    } else if (now.killed) {
      assert.ok(now.proof?.killed,`${key}: missing added-only kill`);
      assert.equal(after.addedBaseline.killed,false);
      classification=python[key]?'gap in the Node tests only':'real gap closed'; gapsClosed++;
      evidence=(python[key]?`Already caught by an older Python test, ${python[key]}. `:'')+'Original added suite passes; mutant added-only failure: '+now.proof.failures.join('; ');
    } else {
      const r=reviewed[key]; assert.ok(r,`${key}: unclassified survivor`);
      assert.ok(['equivalent','cosmetic'].includes(r.classification));
      classification=r.classification; evidence=r.reason;
      if (classification==='equivalent') equivalent++; else cosmetic++;
      const c=comparison.find(c=>c.page===id && c.id===m.id);
      assert.ok(c,`${key}: no comparison evidence`); assert.equal(c.sourceSha256,p.sourceSha256);
      assert.equal((c.differences||c.material).length,0,`${key}: material differences`);
    }
    const row=`| ${key} | ${m.file||p.file}:${m.line} | \`${esc(m.from)}\` → \`${esc(m.to)}\` | ${classification} | ${esc(evidence)} |`;
    all.push(`| ${key} | ${m.file||p.file}:${m.line} | ${esc(m.review)} | ${classification} | ${esc(evidence)} |`);
    if (!old.killed) details.push(row);
  }
  const testsAdded=after.addedBaseline?.tests||0;
  assert.equal(after.killed+equivalent+cosmetic,p.mutants.length);
  assert.equal(after.killed-before.killed,gapsClosed);
  summary.push({page:id,planted:p.mutants.length,killedBefore:before.killed,killedAfter:after.killed,equivalent,cosmetic,gapsClosed,testsAdded,
    baselineTests:before.baseline.tests,afterTests:after.baseline.tests,existingFiles:p.tests.length,sourceSha256:p.sourceSha256,extraSourceSha256:p.extraSourceSha256||{}});
}
const fields=['planted','killedBefore','killedAfter','equivalent','cosmetic','gapsClosed','testsAdded'];
for(const key of Object.keys(python)) assert.ok(details.some(d=>d.startsWith(`| ${key} |`)),`${key}: not an initial survivor`);
const caughtByPython=Object.keys(python).length;
const totals=Object.fromEntries(fields.map(k=>[k,summary.reduce((s,r)=>s+r[k],0)]));
let out='# Planted defects, batch 3: results\n\n';
out+='Twenty curated single-site edits on each of the first five pages; 25 on Copas (20 shared-core and 5 worst-case formula sites). Offline Node tests run one at a time. [Scope and mapping](README.md), [all-site review](REVIEW.md), [manifest](mutants.json). Production and existing tests are unchanged.\n\n';
out+='| Page | Planted | Killed before, recorded Node tests | Killed after | Equivalent | Cosmetic | Gaps closed in the Node tests | Tests added |\n|---|---:|---:|---:|---:|---:|---:|---:|\n';
for(const r of summary)out+=`| ${r.page} | ${fields.map(k=>r[k]).join(' | ')} |\n`;
out+=`| **Total** | ${fields.map(k=>`**${totals[k]}**`).join(' | ')} |\n\n`;
out+=`The "before" column counts only the Node tests recorded in the manifest. Older Python tests already caught ${caughtByPython} of the ${totals.gapsClosed} initial survivors, all in grade-sof ([list](python-kills.json)). So the repository as a whole caught ${totals.killedBefore+caughtByPython} of ${totals.planted} before this batch, ${summary[0].killedBefore+caughtByPython} of ${summary[0].planted} in grade-sof, and ${totals.gapsClosed-caughtByPython} gaps were new to it.\n\n`;
out+='Tests added counts Node test cases, not assertions or files. Equivalent/cosmetic cases are surviving mutants, not kills. These curated counts are not a population estimate or an aggregate with prior campaigns.\n\n';
out+='## Every initial survivor\n\n| Page / mutant | Line | Edit | Classification | Evidence / reason |\n|---|---:|---|---|---|\n'+details.join('\n')+'\n\n';
out+='## Direct verification and fingerprints\n\n';
out+=`**${verification.pass}/${verification.tests} tests pass across ${verification.files} files**, ${verification.fail} failures, ${verification.skipped} skipped. Node ${verification.node}, checkout \`${verification.commit}\`. [Verification archive](results/final-verification.json), [complete TAP](results/final-tests.tap), [measured summary](results/summary.json).\n\n`;
out+='The Copas cases file contributes only its two named common-effect arithmetic cases; every other final-verification file runs without a name filter. This existing-suite expansion was found during source review, followed by a complete Copas before rerun; see RUN_NOTES.md. Counts describe the recorded suite, not all tests anywhere in the repository.\n\n';
out+='| Page | Existing baseline tests | After baseline tests | LF-normalized source SHA-256 |\n|---|---:|---:|---|\n';
for(const r of summary)out+=`| ${r.page} | ${r.baselineTests} | ${r.afterTests} | \`${r.sourceSha256}\`${Object.entries(r.extraSourceSha256).map(([file,digest])=>`<br>${file}: \`${digest}\``).join('')} |\n`;
out+='\nShared files occur in more than one page baseline; the final verification deduplicates them. Before/after archives retain test hashes, original baselines, each edit, failure names, and added-only proofs. Scratch logs retain full diagnostics. [Differential evidence](results/comparison.json) summarizes comparisons of every output field for the equivalent case and records the material GRADE sign-reflection counterexamples.\n\n';
out+='## Limits and remaining work\n\nAll real survivors in this selected campaign are closed by new offline tests. Remaining equivalent/cosmetic cases are individually justified above. See [RUN_NOTES.md](RUN_NOTES.md) for execution limits and any corrected harness/test-development failures. No browser E2E, new R run, full-page coverage, release or Overmind certification is claimed. Copas includes its requested shared core plus five actual worst-case formula sites; the complete selection likelihood optimizer is not covered.\n\nSee [NEXT_BATCH.md](NEXT_BATCH.md) for remaining pages and panels.\n';
writeFileSync(new URL('RESULTS.md',here),out);
writeFileSync(new URL('REVIEW.md',here),'# Review of every planted site\n\nEach rationale was recorded against actual source before execution. Line numbers refer to pinned source hashes in mutants.json. Initial survivors receive a second behavioral/source review in RESULTS.md.\n\n| Mutant | Line | Source-level rationale | Final classification | Measured evidence |\n|---|---:|---|---|---|\n'+all.join('\n')+'\n');
writeFileSync(new URL('results/summary.json',here),JSON.stringify({pages:summary,totals,verification},null,2)+'\n');
console.log(JSON.stringify({pages:summary,totals},null,2));
