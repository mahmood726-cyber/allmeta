// A confidence level stated in a table header ("Mean difference (90% CI)", "lower 90% CI", "CI 90%",
// "CI (0.90)") sets the level used for SE-from-CI. Before this fix the header was ignored and every
// such interval was read as 95% with no flag (Codex verdicts on #218, #224, #227, #229).
// Reference SEs from R 4.6.0: (hi-lo)/(2*qnorm(1-(1-level)/2)), equal to metafor 5.2.1
// conv.wald(out, ci.lb, ci.ub, level=...) to 15 significant digits.
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url),A=require("../../../../shared/alm-entry.js");

// R: qnorm(0.9), qnorm(0.95), qnorm(0.975), qnorm(0.995) printed with %.17g.
const R_Z={0.8:1.2815515655446008,0.9:1.6448536269514715,0.95:1.9599639845400536,0.99:2.5758293035488999};
// R: (3-1)/(2*qnorm(p)) for the CI 1 to 3; metafor conv.wald gives the same sqrt(vi).
const R_SE={0.8:0.780304146072379,0.9:0.607956831911769,0.95:0.510213456924654,0.99:0.388224483129464};
// R: conv.wald(out=log(1.5), ci.lb=log(1.2), ci.ub=log(2), level=90) -> sqrt(vi).
const R_LOG_SE_90=0.155279963942062;
const close=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-12,`${msg}: ${a} vs ${b}`);
const run=(tsv,answers={},schema="generic")=>{const t=A.parseTable(tsv);return A.convert(t,A.detect(t,schema),schema,answers);};
const warnings=out=>out.flags.filter(f=>/^ci-level/.test(f.code));

test("qnorm matches R for the 80/90/95/99% levels",()=>{
  for(const [level,z] of Object.entries(R_Z))assert.equal(A.qnorm(1-(1-level)/2),z,`level ${level}`);
});

test("Codex #224: 'Mean difference (90% CI)' header gives SE (3-1)/(2*qnorm(.95)), level logged",()=>{
  const out=run("Study\tMean difference (90% CI)\nA\t2 (1 to 3)\nB\t2 (1 to 3)");
  assert.deepEqual(out.flags.filter(f=>f.blocking),[]);
  for(const r of out.records){close(r.sei,R_SE[0.9],r.study);assert.equal(r.level,0.9);}
  assert.ok(out.steps.some(s=>s.method==="level from header"&&/90%/.test(s.text)&&/Mean difference \(90% CI\)/.test(s.text)),"header level is logged with its column");
  assert.ok(out.steps.some(s=>s.method==="SE from CI"&&/90% CI/.test(s.text)),"SE step names the level used");
  assert.deepEqual(warnings(out),[]);
});

test("level forms: 'CI 90%', 'CI (0.90)', '80% CI', '99% CI'",()=>{
  close(run("Study\tMean difference (CI 90%)\nA\t2 (1 to 3)").records[0].sei,R_SE[0.9],"CI 90%");
  close(run("Study\tMean difference (CI 0.90)\nA\t2 (1 to 3)").records[0].sei,R_SE[0.9],"CI 0.90");
  close(run("Study\tMean difference (80% CI)\nA\t2 (1 to 3)").records[0].sei,R_SE[0.8],"80%");
  close(run("Study\tMean difference (99% CI)\nA\t2 (1 to 3)").records[0].sei,R_SE[0.99],"99%");
  close(run("Study\tMean difference (95% CI)\nA\t2 (1 to 3)").records[0].sei,R_SE[0.95],"95% unchanged");
  close(run("Study\tMean difference (99.9% CI)\nA\t2 (1 to 3)").records[0].sei,2/(2*A.qnorm(0.9995)),"99.9%");
  close(run("Study\tMean difference (50% CI)\nA\t2 (1 to 3)").records[0].sei,2/(2*A.qnorm(0.75)),"50%");
  close(run("Study\tMD (90% CI)\nA\t2 (1 to 3)",{"column:1":"yi"}).records[0].sei,R_SE[0.9],"user-mapped MD (90% CI) column");
});

test("separate 'lower 90% CI' / 'upper 90% CI' columns are mapped and read at 90%",()=>{
  const out=run("Study\tMD\tlower 90% CI\tupper 90% CI\nA\t2\t1\t3");
  assert.deepEqual(out.questions,[]);
  close(out.records[0].sei,R_SE[0.9],"lower/upper 90%");
  const out2=run("Study\tMD\t90% CI lower\t90% CI upper\nA\t2\t1\t3");
  close(out2.records[0].sei,R_SE[0.9],"90% CI lower/upper");
  const out3=run("Study\tMD\tlower 90%\tupper 90%\nA\t2\t1\t3");
  close(out3.records[0].sei,R_SE[0.9],"lower 90%/upper 90%");
});

test("ratio measure: 'OR (90% CI)' converts on the log scale at 90%",()=>{
  const out=run("Study\tOdds ratio (90% CI)\nA\t1.5 (1.2 to 2.0)",{"scale:0":"natural"});
  close(out.records[0].sei,R_LOG_SE_90,"log OR SE");
  close(out.records[0].yi,Math.log(1.5),"log OR");
});

test("header and cell disagree: main's (cell) reading kept, non-blocking warning names the column",()=>{
  const out=run("Study\tMean difference (90% CI)\nA\t2 (95% CI 1 to 3)");
  close(out.records[0].sei,R_SE[0.95],"cell level kept");
  const w=warnings(out);
  assert.equal(w.length,1);assert.equal(w[0].blocking,false);
  assert.match(w[0].text,/Mean difference \(90% CI\)/);assert.match(w[0].text,/95%/);assert.match(w[0].text,/90%/);
});

test("unreadable header level: keeps 95% and warns naming the column",()=>{
  const out=run("Study\tMean difference (120% CI)\nA\t2 (1 to 3)");
  close(out.records[0].sei,R_SE[0.95],"95% kept");
  const w=warnings(out);
  assert.equal(w.length,1);assert.equal(w[0].blocking,false);assert.match(w[0].text,/Mean difference \(120% CI\)/);
});

test("lower and upper columns state different levels: keeps 95% and warns naming both columns",()=>{
  const out=run("Study\tMD\tlower 90% CI\tupper 95% CI\nA\t2\t1\t3");
  close(out.records[0].sei,R_SE[0.95],"95% kept");
  const w=warnings(out);
  assert.equal(w.length,1);assert.match(w[0].text,/lower 90% CI/);assert.match(w[0].text,/upper 95% CI/);
});

test("no level in the header: unchanged 95% reading, no level warning",()=>{
  for(const h of ["Mean difference","Mean difference (CI)","Mean difference (95% CI)","Weight %"]){
    const out=run(`Study\t${h}\nA\t2 (1 to 3)`);
    if(h!=="Weight %"){close(out.records[0].sei,R_SE[0.95],h);}
    assert.deepEqual(warnings(out),[],h);
  }
});

// Codex verdict on #980 (d9c775e4), blocker 1: a level stated in one arm's cell must not change the other
// arm's interval. R 4.6.0: sqrt(30)*(3-1)/(2*qt(.95,29)) and sqrt(30)*(5-3)/(2*qt(.975,29)).
test("Codex #980: each arm keeps its own level (header 90% vs a cell stating 95%)",()=>{
  const out=run("Study\tIntervention (90% CI)\tn1i\tControl (90% CI)\tn2i\nA\t2 (1 to 3)\t30\t4 (95% CI 3 to 5)\t30",
    {"column:1":"summary1","column:2":"n1i","column:3":"summary2","column:4":"n2i"},"continuous");
  const r=out.records[0];
  close(r.sd1i,3.2235527359164635,"intervention SD at 90%");
  close(r.sd2i,2.6780491844134318,"control SD at the cell's 95%");
  assert.ok(warnings(out).some(f=>f.code==="ci-level-conflict"&&/^A: .*column 4/.test(f.text)),"cell/header conflict still warned");
});

// Blocker 2: an unreadable header level must give the 95% reading its warning promises, even when another
// column states a readable level. R: (3-1)/(2*qnorm(.975)).
test("Codex #980: an unreadable header level keeps 95% as its warning says",()=>{
  const out=run("Study\tMD\tlower 90% CI\tupper 95% CI (12.5% events)\nA\t2\t1\t3",{"column:1":"yi","column:2":"lo","column:3":"hi"});
  assert.ok(warnings(out).some(f=>f.code==="ci-level-unread"&&/95%/.test(f.text)),"unreadable level warned");
  close(out.records[0].sei,0.51021345692465403,"SE at 95%");
});
