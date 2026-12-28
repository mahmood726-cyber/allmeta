const fs=require('fs');const {setup}=require('./browser.cjs');
(async()=>{const h=await setup(),out=[];h.page.on('dialog',d=>d.dismiss());
for(const file of ['TruthCert-PairwisePro-v1.0-bundle.html','TruthCert-PairwisePro-v1.0-fast.html']) {
  await h.page.goto(h.base+'/Pairwiseai/'+file);
  for(const name of ['EB','DL','missing']) {
    await h.page.evaluate(name=>{
      Object.assign(AppState.settings,{dataType:name==='missing'?'binary':'generic',effectMeasure:name==='missing'?'OR':'MD',tau2Method:name==='EB'?'EB':'DL',hksj:false,bayesian:false});
      document.getElementById('studyTableBody').innerHTML='';
      const rows=name==='EB'?[-100,0,100].map((yi,i)=>({name:'s'+i,yi,vi:1})):name==='DL'?[{name:'precise',yi:0,vi:1e-20},{name:'other',yi:10,vi:1}]:[{name:'missing',events_t:'',n_t:100,events_c:10,n_c:100},{name:'second',events_t:20,n_t:100,events_c:10,n_c:100},{name:'third',events_t:30,n_t:100,events_c:10,n_c:100}];
      rows.forEach(r=>addStudyRow(r,false));_updateDataSummary();runAnalysis();
    },name);
    await h.page.waitForFunction(()=>!document.getElementById('runAnalysisBtn').classList.contains('btn--loading'));
    out.push({file,name,...await h.page.evaluate(()=>({result:AppState.results,parsed:getStudyData(),status:document.getElementById('dataStatusAlert').innerText,text:document.getElementById('panel-analysis').innerText}))});
  }
}
fs.writeFileSync(__dirname+'/after-ui.json',JSON.stringify(out,null,2));await h.close();console.log('Saved actual UI results for both pages.')})().catch(e=>{console.error(e);process.exitCode=1});
