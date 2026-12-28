from pathlib import Path
import json, subprocess

root = Path(__file__).resolve().parents[2]
names = ('estimateTau2_HS', 'estimateTau2_SJ', 'estimateTau2_EB')
def extract(text, name):
    start = text.find('function ' + name + '(')
    if start < 0: return ''
    depth = 0
    for end in range(text.index('{', start), len(text)):
        if text[end] == '{': depth += 1
        if text[end] == '}':
            depth -= 1
            if depth == 0: return text[start:end+1]
    raise ValueError(name)
original = (root/'Pairwiseai/pairwise-pro-v2_2_evalue (5).html').read_text(encoding='utf-8')
old = {n: extract(original,n) for n in names}
paths = subprocess.check_output(['rg','-l','--hidden','--no-ignore',
    '-g','!**/node_modules/**','-g','!.git/**','-g','!.codex-scratch/**',
    'function estimateTau2_HS|function estimateTau2_SJ|function estimateTau2_EB','.'],cwd=root,text=True).splitlines()
result=[]
for p in paths:
    text=(root/p).read_text(encoding='utf-8',errors='replace')
    result.append({'file':Path(p).as_posix(), 'exact_old_functions':[n for n in names if extract(text,n)==old[n]],
                   'present':[n for n in names if extract(text,n)]})
(root/'.codex-scratch/fxB/copies-before.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps(result,indent=2))
r=subprocess.run(['node','--test','hub/shared/tests/unit/h004-pairwise-estimators.test.mjs'],cwd=root,text=True,capture_output=True,encoding='utf-8')
(root/'.codex-scratch/fxB/unit-before.txt').write_text(r.stdout+r.stderr,encoding='utf-8')
print('Unit before exit:',r.returncode)
