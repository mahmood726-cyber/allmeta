import argparse, collections, csv, json, math, os, re, subprocess
from pathlib import Path
from artifacts import write_table
P=Path(__file__).resolve().parents[2]; OUT=P/'validation/r-coverage'
CLASSES=['one_study','two_studies','tiny_variances','huge_variances','zero_cells','all_zero_or_one','identical_studies','large_k','missing_values','mixed_sign','dominant_weight']
def read(p):
    try:return p.read_text(encoding='utf-8-sig',errors='replace')
    except OSError:return ''
def save(p,o):p.write_text(json.dumps(o,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
def git(*a):return subprocess.check_output(['git',*a],cwd=P,text=True,encoding='utf-8',errors='replace')
def vectors(d):
    # A single multivariate study's outcome vector is not a vector of studies.
    if ('V' in d or 'S' in d or 'rho_within' in d) and isinstance(d.get('y'),list):return None,None
    y=next((d[k] for k in ['yi','y','effects'] if isinstance(d.get(k),list)),None)
    v=next((d[k] for k in ['vi','v','variances'] if isinstance(d.get(k),list)),None)
    se=next((d[k] for k in ['sei','se','ses'] if isinstance(d.get(k),list)),None)
    if v is None and se is not None and all(isinstance(x,(int,float)) for x in se):v=[x*x for x in se]
    if y is None and isinstance(d.get('studies'),list) and d['studies'] and all(isinstance(x,dict) and ('yi' in x or 'y' in x) for x in d['studies']):
        ss=d['studies']; y=[s.get('yi',s.get('y')) for s in ss];v=[s.get('vi',s.get('v',(s.get('se',0)**2 if isinstance(s.get('se',0),(int,float)) else None))) for s in ss]
    if y is None:
        for rk in ['rows','studies']:
            rr=d.get(rk)
            if not isinstance(rr,list) or not rr or not all(isinstance(z,dict) for z in rr):continue
            for yk in ['yi','te','TE','est','effect']:
                if not all(yk in z and (z[yk] is None or isinstance(z[yk],(int,float))) for z in rr):continue
                for vk in ['vi','v','variance','se','sei','seTE']:
                    if all(vk in z and (z[vk] is None or isinstance(z[vk],(int,float))) for z in rr):
                        y=[z[yk] for z in rr];v=[None if z[vk] is None else z[vk]**2 if vk in ['se','sei','seTE'] else z[vk] for z in rr];break
                if y is not None:break
    return y,v
def classify(d):
    y,v=vectors(d); c=[]
    ss=d.get('studies')
    if isinstance(ss,list) and ss and all(isinstance(z,dict) and isinstance(z.get('y'),list) and ('V' in z or 'S' in z or 'se' in z) for z in ss):
        if len(ss)==1:c+=['one_study']
        if len(ss)==2:c+=['two_studies']
        if len(ss)>=1000:c+=['large_k']
    if y is not None and all(x is None or isinstance(x,(int,float)) for x in y):
        n=len(y)
        if n==1:c+=['one_study']
        if n==2:c+=['two_studies']
        if n>=1000:c+=['large_k']
        f=[x for x in y if isinstance(x,(int,float))]
        if f and min(f)<0<max(f):c+=['mixed_sign']
        if any(x is None for x in y):c+=['missing_values']
        if n>1 and len(set(f))==1 and len(f)==n and v and all(isinstance(z,(int,float)) for z in v) and len(set(v))==1:c+=['identical_studies']
    if v and all(x is None or isinstance(x,(int,float)) for x in v):
        f=[x for x in v if isinstance(x,(int,float)) and x>0]
        if any(abs(x/1e-10-1)<1e-8 for x in f):c+=['tiny_variances']
        if any(x>=1e10*(1-1e-12) for x in f):c+=['huge_variances']
        if any(x is None for x in v):c+=['missing_values']
        if len(f)>1 and max(f)/min(f)>=1e8:c+=['dominant_weight']
    # Native count inputs (never infer zero cells from a pooled effect equal to zero).
    pairs=[]; native_rows=d.get('rows',d.get('studies',[]))
    if all(isinstance(d.get(k),list) for k in ['ai','bi','ci','di']):
        if all(all(isinstance(z,(int,float)) for z in d[k]) for k in ['ai','bi','ci','di']):
            pairs=list(zip(d['ai'],[a+b for a,b in zip(d['ai'],d['bi'])]))+list(zip(d['ci'],[a+b for a,b in zip(d['ci'],d['di'])]))
            nk=len(d['ai'])
    for ek,nk0 in [('xi','ni'),('events','n'),('x','n')]:
        if isinstance(d.get(ek),list) and isinstance(d.get(nk0),list) and all(isinstance(z,(int,float)) for z in d[ek]+d[nk0]):pairs=list(zip(d[ek],d[nk0]));nk=len(d[ek])
    if isinstance(native_rows,list) and native_rows and all(isinstance(r,dict) for r in native_rows):
        for names in [('e1','n1','e2','n2'),('events_T','n_T','events_C','n_C'),('event.e','n.e','event.c','n.c')]:
            if all(all(k in r and isinstance(r[k],(int,float)) for k in names) for r in native_rows):
                pairs=[(r[names[0]],r[names[1]]) for r in native_rows]+[(r[names[2]],r[names[3]]) for r in native_rows];nk=len(native_rows)
    if pairs:
        if nk==1:c+=['one_study']
        if nk==2:c+=['two_studies']
        if nk>=1000:c+=['large_k']
        if any(e==0 or e==n for e,n in pairs):c+=['zero_cells']
        if all(e==0 for e,n in pairs) or all(e==n for e,n in pairs):c+=['all_zero_or_one']
    if isinstance(d.get('k_input'),int):
        if d['k_input']==1:c+=['one_study']
        if d['k_input']==2:c+=['two_studies']
        if d['k_input']>=1000:c+=['large_k']
    rows=d.get('rows'); typ=d.get('type'); hdr=d.get('header','')
    if isinstance(rows,list) and rows and typ in ['binary','proportion'] and all(isinstance(r,list) for r in rows):
        n=len(rows)
        if n==1:c+=['one_study']
        if n==2:c+=['two_studies']
        if n>=1000:c+=['large_k']
        pairs=[]
        if typ=='binary' and len(rows[0])==4:pairs=[(r[0],r[1]) for r in rows]+[(r[2],r[3]) for r in rows]
        if typ=='proportion' and len(rows[0])==2:pairs=[tuple(r) for r in rows]
        if pairs and all(isinstance(e,(int,float)) and isinstance(n,(int,float)) for e,n in pairs):
            if any(e==0 or e==n for e,n in pairs):c+=['zero_cells']
            if all(e==0 for e,n in pairs) or all(e==n for e,n in pairs):c+=['all_zero_or_one']
    return sorted(set(c))
def walk(x,ptr='$'):
    if isinstance(x,dict):
        yield ptr,x
        for k,v in x.items():
            if isinstance(v,(list,dict)):yield from walk(v,ptr+'.'+k)
    elif isinstance(x,list):
        for i,v in enumerate(x):
            if isinstance(v,(list,dict)):yield from walk(v,f'{ptr}[{i}]')
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--hunt-dir',type=Path);ap.add_argument('--output-dir',type=Path,default=OUT);args=ap.parse_args()
    output=args.output_dir
    files=git('ls-files').splitlines(); paths=set(files); indexes=[f for f in files if f.endswith('/index.html') or f=='index.html']
    texts={f:read(P/f) for f in files if Path(f).suffix.lower() in ['.html','.js','.mjs','.cjs','.r','.py'] and '/archive/' not in f and '/backup_' not in f and (P/f).stat().st_size<2000000}
    cat=read(P/'hub/projects.js'); catalog={}
    for block in re.split(r'\n  \{',cat):
        m=re.search(r'path:\s*[\'"]\./([^\'"]+)',block)
        if m:catalog[m[1].removesuffix('index.html').rstrip('/')]=('featured: true' in block)
    tests={f:t for f,t in texts.items() if re.search(r'(^|/)(tests?|validate|validation|benchmark)/',f)}
    evidence={f:read(P/f) for f in files if ('/r-coverage/' not in f) and (f.lower().endswith('.r') or (f.endswith('.json') and re.search(r'reference|oracle|r-validation|parity|corpus',f,re.I)) or re.search(r'parity.*\.(?:mjs|cjs|js)$',f)) and (P/f).stat().st_size<15000000}
    history=collections.Counter();log=git('log','-1000','--no-merges','--format=format:COMMIT','--name-only')
    for chunk in log.split('COMMIT'):
        for root in set(f.split('/')[0] for f in chunk.splitlines() if f.strip()):history[root]+=1
    hunt={};hunt_text='';hunt_findings=''
    if args.hunt_dir:
        hunt_text=read(args.hunt_dir/'COVERAGE.md');hunt_findings=read(args.hunt_dir/'FINDINGS.md')
        for line in hunt_text.splitlines():
            if line.startswith('| ') and not line.startswith('|---'):
                a=[x.strip() for x in line.split('|')[1:-1]]
                if len(a)==4 and a[0] not in ['Page','Component']:hunt[a[0]]={'inputs':a[1],'result':a[2],'evidence':a[3]}
    # Direct and recursively imported script dependencies. Only existing local files.
    def deps(file,seen=None):
        seen=set() if seen is None else seen
        if file in seen:return seen
        seen.add(file);t=texts.get(file,'')
        links=re.findall(r'(?:src\s*=\s*|require\s*\(\s*|from\s+|import\s*\(\s*)[\'"]([^\'"]+\.(?:js|mjs|cjs))(?:[?#][^\'"]*)?[\'"]',t)
        for link in links:
            q=os.path.normpath(os.path.join(os.path.dirname(file),link)).replace('\\','/')
            if q in paths:deps(q,seen)
        return seen
    records=[]; evout={}; parsed_json={}
    for q,t in evidence.items():
        if q.endswith('.json'):
            try:parsed_json[q]=[(ptr,d,classify(d)) for ptr,d in walk(json.loads(t)) if classify(d)]
            except (ValueError,TypeError):parsed_json[q]=[]
    for f in indexes:
        page=str(Path(f).parent).replace('\\','/'); root=page.split('/')[0];dt=deps(f)
        archival=bool(re.search(r'archive|backup|v19\.0|e156-submission|Submission|/edit$|/assets$',page))
        # Count distinct other index pages linking this route, not individual nav repetitions.
        incoming=sum(bool(re.search(r'(?:href|src)=[\'"][^\'"]*'+re.escape(page)+r'(?:/|[\'"])',texts.get(q,''))) for q in indexes if q!=f) if page!='.' else 0
        direct=bool(re.search(r'href=[\'"]\./'+re.escape(page)+r'/',texts.get('index.html','')))
        ts=[q for q,t in tests.items() if q.startswith(page+'/') or (page!='.' and (('/'+page+'/') in t ))]
        es=[];binary=False
        joined_tests='\n'.join(tests[x] for x in ts)
        for q,t in evidence.items():
            local=q.startswith(page+'/')
            # Shared test oracles: direct module references or page slug in file name; not substring matches for nma / ma.
            named=re.search(r'(?:^|/|b\d+-)'+re.escape(page)+r'(?:[-/.]|$)',q) if '/' not in page else False
            module=q.startswith('hub/shared/tests/') and not q.endswith('.json') and any(Path(d).name in t for d in dt if d.startswith('shared/') and re.search(r'ma-core|nma-core|dta-core|analyse-my-data|escalc|effect-size|proportion|meta-reg|rve|heterogeneity|pool|quantile|survival|glmm|bayes|copas|selection',d))
            paired=(Path(q).name in joined_tests) if q.endswith(('.json','.R','.r')) else False
            if local or named or module:es.append(q)
        # Follow file references from associated tests/R scripts to JSON fixtures.
        for q in list(es)+ts:
            t=evidence.get(q,texts.get(q,''))
            for m in re.findall(r'[\'"]([^\'"\n]+\.(?:json|R))[\'"]',t):
                qq=os.path.normpath(os.path.join(os.path.dirname(q),m)).replace('\\','/')
                if qq in evidence and qq not in es:es.append(qq)
        oracles=set();inputs=[];ce={c:[] for c in CLASSES};script_hints={c:[] for c in CLASSES}
        for q in sorted(es):
            t=evidence[q]
            if q.lower().endswith('.r') or ('parity' in q and not q.endswith('.json')):
                oracles.update(re.findall(r'\b([A-Za-z][\w.]*::[A-Za-z][\w.]*)\s*\(',t))
                pkgs=re.findall(r'(?:library|require)\s*\(\s*[\'"]?([A-Za-z][\w.]+)',t) if q.lower().endswith('.r') else []
                for pkg in pkgs:
                    funcs={'metafor':['rma','rma.uni','rma.mv','rma.glmm','rma.mh','rma.peto','escalc','regtest','ranktest','trimfill','predict','confint','blup','leave1out','influence','fsn','selmodel'],'meta':['metagen','metabin','metaprop','metacor','metacont'],'mada':['reitsma','madauni','madad'],'netmeta':['netmeta','netsplit','decomp.design'],'stats':['lm','glm','pt','pnorm','qnorm','qt','integrate']}.get(pkg,[])
                    used=[ff for ff in funcs if re.search(r'\b'+re.escape(ff)+r'\s*\(',t)]
                    oracles.update(pkg+'::'+ff for ff in used)
                    if not used:oracles.add(pkg+' (function: inspect source)')
            if q.endswith('.json'):
                for ptr,d,classes in parsed_json.get(q,[]):
                    if not classes:continue
                    # Recorded oracle fixture, not a claim that its browser assertion passed today.
                    ident=d.get('id',d.get('name',d.get('label',ptr))); y,v=vectors(d)
                    detail={'source':q,'pointer':ptr,'id':str(ident),'k':len(y) if y is not None else len(d.get('rows',[])),'classes':classes,'status':'recorded oracle fixture; current test not rerun'}
                    if y is not None:detail['effects_preview']=y[:8]
                    if v is not None:detail['variances_preview']=v[:8]
                    inputs.append(detail)
                    for c in classes:ce[c].append(q+'#'+ptr)
        # Historical narrative remains separate: exact-only work is not silently promoted to R parity.
        h=hunt.get(page)
        if h and args.hunt_dir:
            # Join stored page-run IDs to the exact historic fixture vectors. These are recorded
            # attempted comparisons; the narrative retains oracle failures and partial coverage.
            special={'HTA':'hta-pool-page.json','forest-plot':'forest-extra-page.json','heterogeneity':'pool-page.json','Pairwiseai':'pairwise-page.json','bayesian-nma':'bayesnma-page.json','rve-meta':'rve-page.json','nma-meta-reg':'nmametareg-page.json','everything-model':'everything-model-more-page.json'}
            hfiles=set(re.findall(r'[A-Za-z0-9-]+-page\.json',h['evidence']))
            if page in special:hfiles.add(special[page])
            for suffix in ['-page.json','-edge-page.json','-more-page.json','-extra-page.json']:
                if (args.hunt_dir/(page+suffix)).is_file():hfiles.add(page+suffix)
            pc={x['id']:x for x in json.loads(read(args.hunt_dir/'pool-cases.json') or '[]')}
            for hf in sorted(hfiles):
                try:ob=json.loads(read(args.hunt_dir/hf))
                except ValueError:continue
                for hp,hd in walk(ob):
                    yy,vv=vectors(hd)
                    if yy is None and isinstance(hd.get('rows'),list) and hd['rows'] and all(isinstance(z,dict) and 'yi' in z and 'vi' in z for z in hd['rows']):
                        yy=[z['yi'] for z in hd['rows']];vv=[z['vi'] for z in hd['rows']]
                    if yy is None and hd.get('id') in pc and hf in ['hta-pool-page.json','forest-extra-page.json','pool-page.json','pairwise-page.json','gosh-extra-page.json','nma-dose-pool-page.json']: yy,vv=vectors(pc[hd['id']])
                    cc=classify({'y':yy,'v':vv}) if yy is not None else classify(hd)
                    if not cc:continue
                    for c in cc:ce[c].append('HUNT/'+hf+'#'+hp+' (recorded probe; historical oracle limitations apply)')
                    inputs.append({'source':'HUNT/'+hf,'pointer':hp,'id':str(hd.get('id',hp)),'k':len(yy) if yy is not None else len(hd.get('rows',hd.get('studies',[]))),'classes':cc,'status':'historical recorded probe; see COVERAGE limitations','effects_preview':yy[:8] if yy is not None else [],'variances_preview':vv[:8] if vv else []})

        r_historical=bool(h and re.search(r'\bR\b|metafor|mada|metasens|EValue|fragility::|rma\.|escalc|reference\.json|pooling oracles',h['inputs']+' '+h['evidence']))
        if h and r_historical:
            ht=h['inputs'];flags={
                'one_study':r'k=1(?:\b|/|,)|k<4|k=1 refusal|singleton',
                'two_studies':r'k=(?:1[/,])?2\b|k=1/2/3|k=1,2|k<4',
                'identical_studies':r'identical studies|identical/zero|identical effects|identical profiles',
                'zero_cells':r'zero cells|all-zero|perfect tests|double.?zero|single.?zero|zero events|zero arm|events 0/n',
                'all_zero_or_one':r'all-zero|all-one',
                'dominant_weight':r'dominant weight|dominant-weight|weight ratio 1e20',
                'large_k':r'k\s*=\s*(?:1000|10000)\b',
                'missing_values':r'blank binary|missing values',
                'mixed_sign':r'mixed-sign|opposing',
            }
            for c,rx in flags.items():
                if re.search(rx,ht,re.I):ce[c].append('HUNT/COVERAGE.md#'+page+' (historical narrative; see limits)')
        oracles={o for o in oracles if not re.match(r'^(jsonlite|digest|utils|readr|readxl|withr|parallel|progress|testthat)(::| \()',o)}
        engines=[d for d in sorted(dt) if d!=f and (d.startswith('shared/') and not any(x in d for x in ['vendor','ui','tooltip','export','guard','style','nav']) or 'engine' in d or 'core' in d)]
        analysis=bool(es or h or engines) and not archival and page!='.'
        score=100*int(direct)+20*int(page in catalog)+10*int(catalog.get(page,False))+min(incoming,100)+min(len(ts),300)/10+min(history[root],100)/10
        row={'page':page,'entry':f,'scope':'archive/alias (own dependencies only)' if archival else ('analysis/tool' if analysis else 'utility/landing; no R evidence located'), 'rank_score':round(score,2),'landing_link':direct,'catalog':page in catalog,'featured':catalog.get(page,False),'incoming_index_pages':incoming,'test_files':len(ts),'commits_last_1000':history[root], 'engines':'; '.join(engines),'oracles':'; '.join(sorted(oracles)) or 'not identified; inspect evidence' if es else 'none located','historical_inputs':h['inputs'] if h else '', 'historical_limits':h['evidence'] if h else '', 'reference_files':len(es),'input_records':len(inputs),'inputs_tried':'; '.join(dict.fromkeys(x['id'] for x in inputs))[:2200] or ('see historical inputs' if h else 'not established from stored structured inputs'),'evidence_files':'; '.join(sorted(es)), 'gaps':sum(not ce[c] for c in CLASSES)}
        for c in CLASSES:row[c]='recorded' if ce[c] else 'not established'
        evout[page]={'entry':f,'dependencies':sorted(dt),'test_files':ts,'oracle_files':sorted(es),'class_evidence':ce,'input_records':inputs,'historical':h}
        records.append(row)
    records.sort(key=lambda r:(-r['rank_score'],r['page']))
    for n,r in enumerate(records,1):r['rank']=n
    output.mkdir(exist_ok=True,parents=True)
    save(output/'evidence.json',evout)
    write_table(output/'inventory.json',records)
    save(output/'inventory-metadata.json',{'head':git('rev-parse','HEAD').strip(),'branch':git('branch','--show-current').strip(),'tracked_indexes':len(indexes),'searched_evidence_files':len(evidence),'history_nonmerge_commits':log.count('COMMIT'),'classes':CLASSES,'hunt_available':bool(hunt),'hunt_notes':{'COVERAGE':hunt_text,'FINDINGS':hunt_findings}})
    with (output/'coverage.csv').open('w',encoding='utf-8',newline='') as fo:
        w=csv.DictWriter(fo,fieldnames=['rank']+[k for k in records[0] if k!='rank']);w.writeheader();w.writerows(records)
    print(json.dumps({'pages':len(records),'top_analysis':[{k:r[k] for k in ['rank','page','rank_score','test_files','gaps']} for r in records if r['scope']=='analysis/tool'][:35]},indent=2))
if __name__=='__main__':main()
