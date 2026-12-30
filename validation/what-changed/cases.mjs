import {createRequire} from 'node:module'; const require=createRequire(import.meta.url);
const X=require('../../analyse-my-data/examples.js');
const bcg=X['binary-bcg'].text, cont=X['continuous'].text, hr=X['effect-ci-hr'].text, cor=X['correlation'].text;
const drop=(t,...names)=>t.split('\n').filter(l=>!names.some(n=>l.startsWith(n+','))).join('\n');
export const CASES=[
  // BCG trials (metadat::dat.bcg): an update that adds three trials, removes a made-up one and corrects one count
  {name:'bcg-or', measure:'OR', old:drop(bcg.replace('Aronson 1948,4,','Aronson 1948,14,'),'Comstock 1974','Madras 1980','Hart & Sutherland 1977')+'Made up,5,100,5,100\n', now:bcg},
  {name:'bcg-rr-six', measure:'RR', old:drop(bcg,'Comstock 1974','Madras 1980','Comstock 1976','Coetzee & Berjak 1968','Rosenthal 1961','Stein & Aronson 1953'), now:bcg},
  // the conclusion changes
  {name:'continuous-md', measure:'MD', old:cont.replace('Trial A,12.1,','Trial A,21.1,')+'Trial F,14.0,4.0,20,11.0,4.0,20\n', now:cont},
  {name:'hr', old:drop(hr,'Trial 5','Trial 3'), now:hr},
  {name:'correlation', old:cor.replace('C,0.18,','C,0.81,').replace('E,0.36,95\n',''), now:cor}
];
