const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const page=path.join(__dirname,'../index.html'),html=fs.readFileSync(page,'utf8');
test('L04 bus save uses analysed rows and refuses stale/invalid text without writing',()=>{
 const block=html.match(/    if \(window.MaStudies && MaStudies.attachButtons\) \{[\s\S]*?\n    }/)[0];
 let save,opts,writes=0,rows=[{est:.1,se:.2,label:'A'}];const node={addEventListener:(e,f)=>save=f};
 const MaStudies={attachButtons:o=>opts=o,write:r=>{assert.equal(r,rows);writes++;return true;}};
 vm.runInNewContext(block,{window:{MaStudies,__almValidatorStudies:()=>rows},MaStudies,document:{getElementById:()=>node},run:()=>{}});
 assert.ok(!opts.btnSave);save();assert.equal(writes,1);rows=[];save();assert.equal(writes,1);
});
test('L04 receipt uses strict current-result getter instead of shared permissive textarea parser',()=>{
 const s=html.match(/<script>\s*(\(function \(\) \{\s*function ready[\s\S]*?attachVerifyInRButton[\s\S]*?)<\/script>/)[1];
 let opts;const TruthCertUI={attachSettingsButton:()=>{},attachReceiptButton:o=>opts=o};
 const window={MaStudies:{attachVerifyInRButton:()=>{}},TruthCertUI,__almValidatorStudies:()=>[]};
 vm.runInNewContext(s,{window,MaStudies:window.MaStudies,TruthCertUI,document:{readyState:'complete'}});
 assert.deepEqual(opts.getStudies(),[]);assert.ok(!opts.textarea);
});
