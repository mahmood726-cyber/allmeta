// How far do one-at-a-time differences miss the real move? Each published dataset: earlier version = the first studies
// listed, current version = all of them (the last min(8, half) studies are the update). node one-at-a-time.mjs
import fs from 'node:fs'; import {createRequire} from 'node:module'; const require=createRequire(import.meta.url);
const W=require('../../shared/what-changed.js'), HEAD={binary:'study\tevents1\tn1\tevents0\tn0',continuous:'study\tm1\tsd1\tn1\tm0\tsd0\tn0'};
const sets=[]; for(const l of fs.readFileSync(new URL('./datasets.tsv',import.meta.url),'utf8').split('\n')){if(!l)continue; if(l[0]==='#'){const [id,type]=l.slice(1).split('\t');sets.push({id,type,rows:[]});}else{const s=sets.at(-1);s.rows.push(l.replace(/^/,`${s.rows.length+1} `));}}
const rows=[]; for(const s of sets){const add=Math.min(8,Math.floor(s.rows.length/2)), t=r=>[HEAD[s.type],...r].join('\n');
  const r=W.compare(t(s.rows.slice(0,-add)),t(s.rows),{}), total=r.after.mu-r.before.mu, sum=r.changes.reduce((a,c)=>a+c.alone.mu,0), sh=r.changes.reduce((a,c)=>a+c.share.mu,0);
  rows.push({id:s.id,added:r.changes.length,total:+total.toFixed(4),sumOneAtATime:+sum.toFixed(4),sumShares:+sh.toFixed(4),flipped:r.flipped,needed:r.minimal?r.minimal.changes.length:null,signDiffers:r.changes.filter(c=>Math.sign(c.alone.mu)!==Math.sign(c.share.mu)).length});}
const miss=rows.map(r=>Math.abs(r.sumOneAtATime-r.total)/Math.abs(r.total)).sort((a,b)=>a-b), med=miss[miss.length>>1];
const out={datasets:rows.length,medianRelativeMiss:+med.toFixed(3),missOver25pc:miss.filter(x=>x>0.25).length,conclusionChanged:rows.filter(r=>r.flipped).length,largestMissOfShares:Math.max(...rows.map(r=>Math.abs(r.sumShares-r.total))),rows};
fs.writeFileSync(new URL('./one-at-a-time.json',import.meta.url),JSON.stringify(out,null,1)+'\n'); console.log({...out,rows:undefined}); console.table(rows.map(r=>r));
