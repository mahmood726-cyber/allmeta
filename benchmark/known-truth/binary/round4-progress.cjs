'use strict';
const fs=require('fs'),path=require('path'),grid=require('./round4-grid.cjs');
const root=path.resolve(__dirname,'../../../.codex-scratch/round4'),groups=['mh','cmel','umfs','beta'],sets=['dev','first','fresh','last'];
for(const set of sets)console.log(set,groups.map(g=>{const d=path.join(root,set,g);return g+':'+(fs.existsSync(d)?fs.readdirSync(d).filter(f=>/^\d+\.json$/.test(f)).length:0);}).join(' '));
const cells={};
for(const name of fs.readdirSync(root).filter(x=>/^native-\d+\.txt$/.test(x))){
 for(const line of fs.readFileSync(path.join(root,name),'utf8').split(/\r?\n/)){
  const a=line.trim().split(/\s+/);if(a.length!==6||!Number.isInteger(+a[0]))continue;
  const key=a[0],x=cells[key]??(cells[key]={});x[a[1]+'_'+a[2]]=a.slice(3).map(Number);
 }
}
const ids=Object.keys(cells).filter(id=>Object.keys(cells[id]).length===400);
const map={rma_default:'iv_reml_wald',metabin_common:'emu_metabin_common',metabin_random:'emu_metabin_random',metabin_random_hk:'emu_metabin_random_hk'};
const agree=Object.fromEntries(Object.keys(map).map(n=>[n,{both:0,maxAbs:0,over1e3:0,onlyR:0,onlyJS:0}]));
for(const id of ids){
 const js=JSON.parse(fs.readFileSync(path.join(root,'dev/mh',id+'.json'),'utf8')).answers;
 for(const [n,m]of Object.entries(map))for(let i=1;i<=100;i++){
  const x=cells[id][i+'_'+n],y=js[m][i-1],okx=x&&x.every(Number.isFinite),oky=y&&y.every(Number.isFinite),a=agree[n];
  if(okx&&oky){const d=Math.max(...x.map((z,j)=>Math.abs(z-y[j])));a.both++;a.maxAbs=Math.max(a.maxAbs,d);a.over1e3+=+(d>.001);}
  else if(okx)a.onlyR++;else if(oky)a.onlyJS++;
 }
}
console.log('Native completed settings',ids.length,'/720; partial agreement',JSON.stringify(agree));
