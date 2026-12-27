'use strict';
const fs=require('fs'),path=require('path'),conditions=[];
for(const k of [3,5,10,20,40])for(const p0 of [.005,.01,.03,.10])
for(const or of [.5,1,1.5])for(const tau of [0,.3,.6])
for(const [allocation,alloc] of [['1:1',1],['1:2',2],['1:4',4],['4:1',.25]])
conditions.push({id:5001+conditions.length,k,p0,theta:Math.log(or),tau,alloc,allocation,sdBase:.5,re:'normal'});
if(require.main===module)fs.writeFileSync(path.join(__dirname,'dev5001-conditions.json'),JSON.stringify(conditions,null,2)+'\n');
module.exports=conditions;
