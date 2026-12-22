// Dump, per RoBBR record, the canonical domain, binary label, rule-engine vote vector and the
// top evidence passages (windows around cue matches for that domain, plus generic keyword windows).
// Uses shared/rob-core.js unchanged. Output: rob_records_{train,test}.json
const fs=require("fs"); const R=require("F:/allmeta-b9pc2/shared/rob-core.js");
const D="F:/allmeta/benchmark/data/rob/";
function load(n){const p=JSON.parse(fs.readFileSync(D+n,"utf8"));return Array.isArray(p)?p:Object.values(p);}
const KW={ // generic passage keywords per domain (Cochrane Handbook vocabulary), not fitted to labels
 sequence:/random(?:i[sz]|ly|ness)|sequence|computer[- ]generated|table of random|coin|dice|shuffl|minimi[sz]ation|stratif|block/i,
 allocation:/conceal|opaque|sealed|envelope|central(?:ized|ised)?|telephone|web[- ]based|pharmacy|sequentially numbered|allocation|assign/i,
 performance:/blind|mask|double[- ]blind|single[- ]blind|open[- ]label|placebo|unblind|identical|participants? (?:and|or) (?:personnel|investigators)|knew|aware/i,
 detection:/blind|mask|assessor|outcome assess|adjudicat|investigator|rater|self[- ]report|objective|subjective|open[- ]label/i,
 attrition:/drop[- ]?out|withdr[ae]w|lost to follow|loss to follow|attrition|missing data|intention[- ]to[- ]treat|itt|per[- ]protocol|completers?|imputation|last observation|locf|follow[- ]up rate|discontinu|excluded from (?:the )?analys/i,
 reporting:/protocol|registered|registry|prespecified|pre-specified|primary outcome|secondary outcome|all outcomes|outcomes? (?:were|was) (?:not )?report|trial registration|clinicaltrials|isrctn|statistical analysis plan|post[- ]hoc|selective/i};
function sents(t){return t.replace(/\s+/g," ").split(/(?<=[.!?])\s+(?=[A-Z(\[])/).filter(s=>s.length>20&&s.length<900);}
function out(name,file){
 const recs=load(name),res=[];
 recs.forEach((r,i)=>{const k=R.canonicalDomain(r.bias); if(!k) return;
  const pred=R.predict(r.full_paper,r.bias); const dom=R.DOMAINS[k];
  const S=sents(r.full_paper); const hits=[];
  S.forEach((s,j)=>{ if(KW[k].test(s)) hits.push(j);});
  // keep up to 14 hit sentences (first 14 in document order, plus up to 6 with cue matches)
  const keep=new Set(hits.slice(0,10)); for(const v of pred.votes.slice(0,6)){ const s=R.sentenceAround(r.full_paper,v.idx,(v.match||"").length); }
  const ev=[...keep].map(j=>S[j]);
  const votes={}; for(const v of pred.votes){const key=v.side+":"+v.note; votes[key]=Math.max(votes[key]||0,v.w);}
  res.push({i,doi:r.paper_doi,dom:k,label:r.label,low:r.label==="low"?1:0,rule:pred.judgment,ruleConf:pred.confidence,votes,evidence:ev,nchar:r.full_paper.length,sentence:pred.sentence});
 });
 fs.writeFileSync(file,JSON.stringify(res)); console.log(name,res.length);
}
out("Main_task_Cochrane_train.json","rob_records_train.json");
out("Main_task_Cochrane_test.json","rob_records_test.json");
