const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
(async()=>{
  const server=http.createServer((req,res)=>{
    let file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
    if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
    try {if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');
      res.writeHead(200,{'Content-Type':({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(file)]||'application/octet-stream'}).end(fs.readFileSync(file));
    } catch {res.writeHead(404).end();}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  console.log('Serving checkout',root,'ALM_BASE_URL='+base);
  const child=spawn(process.execPath,[path.join(root,'hub/shared/tests/node_modules/@playwright/test/cli.js'),'test','--config',path.join(__dirname,process.argv[2])],{
    cwd:root,env:{...process.env,ALM_BASE_URL:base},stdio:['ignore','pipe','pipe']});
  let output='';
  for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{output+=b;process.stdout.write(b);});
  const code=await new Promise((resolve,reject)=>{child.on('exit',resolve);child.on('error',reject);});
  fs.writeFileSync(path.join(__dirname,process.argv[2]+'.log'),output);
  await new Promise(r=>server.close(r));process.exitCode=code;
})().catch(e=>{console.error(e);process.exitCode=1;});
