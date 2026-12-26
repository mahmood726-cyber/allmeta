import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Review from '../RobReview.js';
const st=()=>({id:'x',label:'Unconfirmed study',domains:[{id:'D1',name:'Randomization'}],confirmed:{}});
test('figure guard names every unconfirmed study and domain',()=>{assert.deepEqual(Review.pending([st()]),['Unconfirmed study [x] / D1 Randomization']);assert.equal(Review.allConfirmed(st()),false);const confirmed=st();confirmed.confirmed.D1=true;assert.deepEqual(Review.pending([confirmed]),[]);assert.equal(Review.allConfirmed(confirmed),true);assert.deepEqual(Review.pending([]),['No studies']);});
test('both figure export handlers call the guard',()=>{const html=read('rob/index.html');for(const id of ['btn-export-svg','btn-push-tl']) assert.match(html.slice(html.indexOf('document.getElementById("'+id+'")')),/addEventListener\("click", function \(\) \{\s*if \(!requireConfirmed\(\)\) return;/);});
