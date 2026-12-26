const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('L21 copy only reports success after successful clipboard or fallback',async()=>{
 for(const [kind,ok] of [['absent',false],['reject',false],['throw',false],['resolve',true],['fallback',true]]) {
  const {d,navigator}=page();
  if(kind!=='absent') navigator.clipboard={writeText:()=>{if(kind==='throw')throw Error('denied');return kind==='resolve'?Promise.resolve():Promise.reject(Error('denied'));}};
  d.execCommand=()=>kind==='fallback'; const btn=d.getElementById('plus-copy-methods'); btn.textContent='Copy methods';btn.click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(btn.textContent,ok?'Copied':'Copy failed; select and copy the text',kind);
 }
});
