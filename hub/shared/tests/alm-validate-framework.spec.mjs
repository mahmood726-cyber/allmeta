import { test, expect } from './validation-fixture.mjs';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ownServer } from './_own_server.mjs';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const ROOT=fileURLToPath(new globalThis.URL('../../../',import.meta.url));
const URL = (process.env.ALM_TEST_BASE_URL || ALM_BASE_URL) + '/heterogeneity/index.html';
function watch(page, site=URL) {
  const outside=[];
  page.on('request',r=>{if(new globalThis.URL(r.url()).origin!==new globalThis.URL(site).origin)outside.push(r.url());});
  return outside;
}
test('framework refuses changed corpus bytes before running the adapter',async({page})=>{
  const outside=watch(page);await page.goto(URL);
  await page.route('**/validate/corpus/corpus.json',route=>route.fulfill({contentType:'application/json',body:'[]'}));
  await page.getByRole('button',{name:'Replay published corpus (stored references)',exact:true}).click();
  await expect(page.locator('#alm-validate [role=status]')).toContainText('SHA-256 mismatch');
  expect(outside).toEqual([]);
});
test('verified corpus replays offline with hashes and build identity',async({page,context})=>{
  test.setTimeout(180000);
  const outside=watch(context);const requests=[];context.on('request',r=>requests.push(r.url()));await page.goto(URL);
  await page.evaluate(()=>AlmHetValidation.prepare());
  const preparedRequests=requests.length;
  await context.setOffline(true);
  const result=await page.evaluate(()=>AlmHetValidation.runCorpus());
  expect(result.checks).toBe(131781);expect(result.failed).toEqual([]);
  expect(requests.length).toBe(preparedRequests);
  await expect(page.locator('#alm-validate')).toContainText('SHA-256 verified');
  await expect(page.locator('#alm-validate')).toContainText('Ahmadmeta build');
  expect(outside).toEqual([]);
});
test('comparison fails closed on absent or nonfinite values; unavailable R links to repository',async({page})=>{
  await page.goto(URL);
  const result=await page.evaluate(()=>{
    const absent=AlmValidate.compare(undefined,undefined,'abs',1e-6);
    const nan=AlmValidate.compare(NaN,NaN,'abs',1e-6);
    const unbounded=AlmValidate.compare(10,0,'abs',Infinity);
    const invalidKind=AlmValidate.compare(0,0,'unknown',1e-6);
    if(!AlmValidate.compare('left','left','exact',0).pass || AlmValidate.compare('left','right','exact',0).pass || AlmValidate.compare(undefined,undefined,'exact',0).pass)throw new Error('Exact categorical comparison failed');
    AlmValidate.mount(document.getElementById('alm-validate'),{...AlmHetValidationAdapter,live:null});
    return {absent:absent.pass,nan:nan.pass,unbounded:unbounded.pass,invalidKind:invalidKind.pass};
  });
  expect(result).toEqual({absent:false,nan:false,unbounded:false,invalidKind:false});
  await expect(page.getByRole('link',{name:'R reference and re-execution'})).toHaveAttribute('href',/heterogeneity-reproducible$/);
});
test('R package hash mismatch is refused before boot @slow',async({page})=>{
  test.setTimeout(180000);
  // The service worker fetches the packages, and page.route() does not see its requests: the site itself sends the wrong bytes.
  const site=await ownServer(path=>path.endsWith('.tgz')?'corrupt':undefined);
  try {
    const outside=watch(page,site.url);await page.goto(site.url+'/heterogeneity/index.html');
    await page.getByRole('button',{name:'Validate this analysis in R',exact:true}).click();
    await expect(page.locator('#alm-validate [role=status]')).toContainText('mismatch',{timeout:120000});
    expect(outside).toEqual([]);
  } finally { await site.close(); }
});

test('file protocol verifies selected corpus files and replays without a server',async({page,context,browserName})=>{
  test.setTimeout(180000);
  const outside=[];page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))outside.push(r.url());});
  await page.goto(pathToFileURL(resolve(ROOT,'heterogeneity/index.html')).href);
  // Playwright's WebKit refuses every read of a selected file in an offline context, on any page and even from memory. So
  // there the files are read first and the network is cut before the replay. No engine may ask the network for anything.
  if(browserName!=='webkit')await context.setOffline(true);
  await page.locator('#alm-validate input[type=file]').setInputFiles([
    resolve(ROOT,'heterogeneity/validate/corpus/corpus.json'),resolve(ROOT,'heterogeneity/validate/corpus/reference.json')
  ]);
  if(browserName==='webkit'){await page.evaluate(()=>AlmHetValidation.prepare());await context.setOffline(true);}
  const result=await page.evaluate(()=>AlmHetValidation.runCorpus());
  expect(result.checks).toBe(131781);expect(result.passed).toBe(131781);expect(result.displayFails.slice(0,3)).toEqual([]);
  expect(outside).toEqual([]);
});

// WebKit on Windows refuses some reads of a chosen file on a file:// page with NotFoundError; reading again works.
for(const [name,error,failures,reads,ends] of [
  ['is read again after NotFoundError','NotFoundError',5,7,'131781/131781 passed'],
  ['is refused by name when it stays unreadable','NotFoundError',Infinity,15,'could not read the selected file corpus.json (NotFoundError)'],
  ['is refused at once for any other error','NotReadableError',Infinity,1,'could not read the selected file corpus.json (NotReadableError)'],
])test('a selected corpus file '+name,async({page,browserName})=>{
  test.setTimeout(180000);
  await page.goto(pathToFileURL(resolve(ROOT,'heterogeneity/index.html')).href);
  await page.evaluate(([error,failures])=>{
    const read=FileReader.prototype.readAsArrayBuffer;window.reads=0;
    FileReader.prototype.readAsArrayBuffer=function(file){
      if(++window.reads>failures)return read.call(this,file);
      Object.defineProperty(this,'error',{value:new DOMException('planted',error)});setTimeout(()=>this.onerror(),0);
    };
  },[error,failures]);
  await page.locator('#alm-validate input[type=file]').setInputFiles([
    resolve(ROOT,'heterogeneity/validate/corpus/corpus.json'),resolve(ROOT,'heterogeneity/validate/corpus/reference.json')
  ]);
  await page.getByRole('button',{name:'Replay published corpus (stored references)',exact:true}).click();
  await expect(page.locator('#alm-validate [role=status]')).toContainText(ends,{timeout:120000});
  // five refused reads and one good read of corpus.json, one read of reference.json; WebKit on Windows may add its own refusals
  const count=await page.evaluate(()=>window.reads);
  if(browserName==='webkit'&&failures===5)expect(count).toBeGreaterThanOrEqual(reads);else expect(count).toBe(reads);
});

// Explicit runner stub: exercises fail-closed UI plumbing, not R numerical parity.
test('framework snapshot preserves nonfinite values instead of turning them into unavailable nulls', async ({page}) => {
  await page.goto(URL);
  const result = await page.evaluate(async () => {
    const live = {
      currentState: () => ({value:NaN}), appValues: s => [{key:'x', label:'invalid', value:s.value}],
      buildScript: () => '', packages:[], compare:{tolerance:{default:0}}
    };
    window.AlmWebR = {runR:async () => ({ok:true, stdout:'ALMJSON:{"x":null}', versions:{}})};
    return AlmValidate.mount(document.getElementById('alm-validate'), {...AlmHetValidationAdapter, live}).runLive();
  });
  expect(result.rows[0].pass).toBe(false);
  expect(Number.isNaN(result.rows[0].app)).toBe(true);
  await expect(page.locator('#alm-validate tbody tr td').last()).toHaveText('FAIL');
});
