"""Turn the extracted workbook paths (extract_workbook.py output) into a compact decision tree per domain variant.
usage: python3 build_algorithm.py <out.js> <paths1.json> [<paths2.json> ...]"""
import sys, json
out = sys.argv[1]; src = {}
for f in sys.argv[2:]:
    src.update(json.load(open(f)))
LV = {'low': 'L', 'low except confounding': 'LC', 'some': 'S', 'high': 'H', 'very high': 'V', None: 'X'}
def build(paths, items, depth_ans):
    # paths: list of {'answers':{item:code}, 'level'}; all share answers for depth_ans items
    if not paths: return None
    if len({LV[p['level']] for p in paths}) == 1 and all(len(p['answers']) == len(depth_ans) for p in paths):
        return LV[paths[0]['level']]
    # next item to ask = the first item (in order) that some path answers beyond depth_ans
    for it in items:
        if it not in depth_ans:
            nxt = it; break
    asked = [p for p in paths if nxt in p['answers']]
    if not asked:
        # terminal rating reached with the answers so far
        lv = {LV[p['level']] for p in paths}
        return lv.pop() if len(lv) == 1 else sorted(lv)
    # a path stops before `nxt` only if it terminated: those are leaves
    node = {'q': nxt, 'a': {}}
    codes = {p['answers'][nxt] for p in asked}
    for c in sorted(codes):
        sub = [p for p in asked if p['answers'][nxt] == c]
        node['a'][c] = build(sub, items, depth_ans | {nxt})
    return node
def prune(n):
    if isinstance(n, dict):
        n['a'] = {k: prune(v) for k, v in n['a'].items()}
        vals = list(n['a'].values())
        if all(isinstance(v, str) for v in vals) and len(set(vals)) == 1: return vals[0]
    return n
trees = {}
for name, v in src.items():
    items = v['items']
    # each path lists answers only for items asked, in order; build recursion on the ordered asked list
    def rec(paths, k):
        lvls = {LV[p['level']] for p in paths if len(p['answers']) == k}
        done = [p for p in paths if len(p['answers']) == k]
        more = [p for p in paths if len(p['answers']) > k]
        assert not (done and more), (name, k, 'a path ends where others continue')
        if not more:
            assert len(lvls) == 1, (name, k, lvls)
            return lvls.pop()
        order = lambda p: list(p['answers'])
        qs = {order(p)[k] for p in more}
        assert len(qs) == 1, (name, k, qs)
        q = qs.pop(); node = {'q': q, 'a': {}}
        for c in sorted({p['answers'][q] for p in more}):
            node['a'][c] = rec([p for p in more if p['answers'][q] == c], k + 1)
        return node
    # collapse nodes by routing: paths with different lengths under same answers don't occur (route is deterministic)
    t = rec(src[name]['paths'], 0)
    def prune2(n):
        if isinstance(n, dict):
            n['a'] = {k: prune2(v) for k, v in n['a'].items()}
            vals = list(n['a'].values())
            if all(isinstance(v, str) for v in vals) and len(set(vals)) == 1: return vals[0]
        return n
    trees[name] = prune2(t)
    print(name, len(json.dumps(trees[name])), 'bytes', file=sys.stderr)
js = '''/* ROBINS-E (tool version 24 March 2024) suggested judgements per domain, as shown by the official Excel implementation
 * (enumerated with LibreOffice by validation/series-b10-b12/robins-e/extract_workbook.py, every reachable answer path).
 * Codes only: L Low, LC Low except concerns about uncontrolled confounding (domain 1 only), S Some concerns, H High,
 * V Very high, X = the workbook shows no rating for this path. No question text is reproduced. */
(function (root) {
  var TREES = %s;
  function rate(variant, answers) {
    var n = TREES[variant];
    while (n && typeof n === 'object') { var a = answers[n.q]; if (a === undefined) return null; n = n.a[a]; if (n === undefined) return 'X'; }
    return n;
  }
  var api = { TREES: TREES, rate: rate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AlmRobinsEAlgorithm = api;
})(typeof self !== 'undefined' ? self : this);
''' % json.dumps(trees, separators=(',', ':'), sort_keys=True)
open(out, 'w').write(js)
