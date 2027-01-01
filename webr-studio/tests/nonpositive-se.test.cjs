const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8'),c={};vm.createContext(c);
vm.runInContext(html.slice(html.indexOf('    function num('),html.indexOf('    // UI glue')),c);
for(const se of [-.2,0])for(const [parser,row] of [['parseTESE',`.2,${se}`],['parseTESELabel',`.2,${se},S1`],['parseTESEmodLabel',`.2,${se},1,S1`],['parseMulti',`S1,.2,${se},A`],['parseContrasts',`A,B,.2,${se},S1`]])
 test(parser+' rejects SE '+se,()=>assert.equal(c[parser](row).length,0));
test('negative SE is named in the visible data note; positive row survives',()=>{const text='.2,-.2,S1\n.4,.1,S2',tpl={parse:c.parseTESELabel,hint:'Effect, SE, label'};assert.match(c.describeLines(tpl,text),/standard error|SE/);assert.equal(c.parseTESELabel(text).length,1);});
