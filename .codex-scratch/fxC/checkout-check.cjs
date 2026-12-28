const fs=require('node:fs');
const path=require('node:path');
module.exports=async()=>{
 const url=process.env.ALM_BASE_URL+'/IPD-Meta-Pro/ipd-meta-pro.html';
 const actual=await (await fetch(url)).text();
 const expected=fs.readFileSync(path.resolve(__dirname,'../../IPD-Meta-Pro/ipd-meta-pro.html'),'utf8');
 if(actual!==expected) throw Error('Server is not serving this checkout');
 console.log('Verified served IPD page bytes against this checkout:',url);
};
