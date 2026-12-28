from pathlib import Path
import subprocess,json,os,sys
sys.stdout.reconfigure(encoding='utf-8')
root=Path(__file__).resolve().parents[2]
scratch=root/'.codex-scratch/fxB'
def run(args,name):
    r=subprocess.run(args,cwd=root,capture_output=True,text=True,encoding='utf-8')
    (scratch/name).write_text(r.stdout+r.stderr,encoding='utf-8')
    print(name,'exit',r.returncode)
    print('\n'.join(r.stdout.splitlines()[-10:]))
    if r.returncode: raise SystemExit(r.returncode)
run(['node','--test','hub/shared/tests/unit/h004-pairwise-estimators.test.mjs'], 'unit-after.txt')
run(['git','diff','--check'],'diff-check.txt')
# Confirm byte-preserving edit scope: only the three named function bodies differ.
def remove_functions(src):
    for name in ['estimateTau2_HS','estimateTau2_SJ','estimateTau2_EB']:
        start=src.index(b'function '+name.encode()+b'('); depth=0
        for end in range(src.index(b'{',start),len(src)):
            if src[end]==123:depth+=1
            if src[end]==125:
                depth-=1
                if depth==0:
                    src=src[:start]+src[end+1:];break
    return src
for file in ['Pairwiseai/pairwise-pro-v2_2_evalue (5).html', 'Pairwiseai/e156-submission/assets/pairwise-pro-v2_2_evalue (5).html']:
    before=subprocess.check_output(['git','show','HEAD:'+file],cwd=root)
    after=(root/file).read_bytes()
    assert remove_functions(before.replace(b'\r\n',b'\n'))==remove_functions(after.replace(b'\r\n',b'\n')),file
    assert not after.startswith(b'\xef\xbb\xbf'),file
print('PASS: outside the three estimators unchanged after Git EOL normalization; UTF-8 without BOM')
before=json.loads((scratch/'before.json').read_text());after=json.loads((scratch/'after.json').read_text())
assert before[2]==after[2]
assert all(b['result'][m]==a['result'][m] for b,a in zip(before[:2],after[:2]) for m in ['DL','REML','PM','ML','HE'])
print('PASS: exact-input DL/REML/PM/ML/HE outputs and maintained bundle unchanged')
