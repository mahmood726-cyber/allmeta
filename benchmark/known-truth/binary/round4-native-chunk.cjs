'use strict';
// Writes the simulated datasets of one chunk (i of n) of the 720 development settings for round4-native.R.
// Simulated data only; no network, no secrets.
const fs=require('fs');
const {dataset}=require('./sim.cjs'),grid=require('./round4-grid.cjs');
const i=+process.argv[2],n=+process.argv[3],out=process.argv[4];
if(!Number.isInteger(i)||!Number.isInteger(n)||i<0||i>=n||!out)throw Error('usage: i n out.csv');
const lines=['key,id,rep,e1,n1,e0,n0'];let cells=0;
for(const c of grid.filter((_,k)=>k%n===i)){cells++;
 for(let rep=1;rep<=100;rep++)for(const r of dataset(c,rep,20261226))
  lines.push(c.id+'_'+String(rep).padStart(3,'0')+','+c.id+','+rep+','+r.e1+','+r.n1+','+r.e0+','+r.n0);}
fs.writeFileSync(out,lines.join('\n')+'\n');console.log('chunk',i,'of',n,'settings',cells);
