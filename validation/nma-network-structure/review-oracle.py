"""Independent adversarial fixtures/oracle; synthetic verification data only.

Run with python -I. Does not read the module, earlier fixtures, or earlier oracles.
NetworkX supplies graph operations; exact integer/Fraction moments independently
derive both Pearson correlations and weighted-degree population variance.
"""
import itertools
import json
import math
import platform
import sys
from fractions import Fraction

import networkx as nx


def pearson(pairs):
    if not pairs:
        return None
    x, y = zip(*pairs)
    n = len(x)
    xx = n * sum(a * a for a in x) - sum(x) ** 2
    yy = n * sum(b * b for b in y) - sum(y) ** 2
    xy = n * sum(a * b for a, b in pairs) - sum(x) * sum(y)
    return xy / math.sqrt(xx * yy) if xx and yy else None


def seeded_trials(n, count, seed):
    # Park-Miller generator, unlike the implementation's earlier LCG fixtures.
    state = seed

    def pick(limit):
        nonlocal state
        state = state * 48271 % 2147483647
        return state % limit

    labels = [f"T{i:03}" for i in range(n)]
    arms = [[labels[i], labels[i + 1]] for i in range(n - 1)]
    while len(arms) < count:
        pool = labels.copy()
        arms.append([pool.pop(pick(len(pool))) for _ in range(2 + pick(4))])
    return arms


def fixtures():
    star = [["hub", f"leaf{i}"] for i in range(7)]
    path = [[f"p{i}", f"p{i+1}"] for i in range(5)]
    cycle = [[f"c{i}", f"c{(i+1) % 7}"] for i in range(7)]
    k5 = list(itertools.combinations("JKLMN", 2))
    bridge = list(itertools.combinations("ABC", 2)) + [["C", "D"]] + list(itertools.combinations("DEF", 2))
    cases = {
        "star7": star,
        "path6": path,
        "cycle7": cycle,
        "complete5": k5,
        "bridge_triangles": bridge,
        "multiarm_repeats": [list("WXYZ"), list("ZYXW"), list("WXYZ"), list("YZ"), list("ZY"), list("ZQ"), ["Q"]],
        "single_multiarm5": [list("JKLMN")],
        "single_arm_repeats": [["solo"], ["solo"], ["solo"]],
        "only_single_arms": [["red"], ["blue"], ["green"], ["red"]],
        "single_arm_connected": path + [["p2"], ["p2"]],
        "single_arm_only_treatment": path + [["isolated"], ["isolated"]],
        "disconnected_forest": [list("AB"), list("CD"), list("DE")],
        "disconnected_cycle": list(itertools.combinations("ABC", 2)) + [list("DE"), list("EF")],
        "disjoint_complete": list(itertools.combinations("ABC", 2)) + list(itertools.combinations("DEF", 2)),
        "weighted_star7": [edge for i, edge in enumerate(star) for _ in range(i + 1)],
        "weighted_complete5": k5 + [list("JK")] * 8 + [list("LM")] * 3,
        "seeded60": seeded_trials(60, 240, 20270101),
        "prototype_labels": [["__proto__", "constructor", "toString"], ["constructor", "hasOwnProperty"], ["__proto__"]],
    }
    return [{"id": key, "trials": [{"study": f"review-{i:04}", "treatments": list(arms)}
                                     for i, arms in enumerate(value)]}
            for key, value in cases.items()]


def profile(trials):
    arms = [t["treatments"] for t in trials]
    names = sorted(set(itertools.chain.from_iterable(arms)))
    graph = nx.Graph()
    graph.add_nodes_from(names)
    bip = nx.Graph()
    bip.add_nodes_from(("t", name) for name in names)
    for i, trial in enumerate(arms):
        bip.add_edges_from((("s", i), ("t", name)) for name in trial)
        for a, b in itertools.combinations(trial, 2):
            graph.add_edge(a, b, weight=graph.get_edge_data(a, b, {}).get("weight", 0) + 1)
    n, m, e = len(names), len(arms), graph.number_of_edges()
    degrees = [graph.degree(name) for name in names]
    weighted = [graph.degree(name, weight="weight") for name in names]
    h2 = Fraction(sum(k * k for k in weighted), n) - Fraction(sum(weighted), n) ** 2
    kbar = Fraction(sum(weighted), n)
    components = nx.number_connected_components(graph)
    connected = components == 1
    cycles = bool(nx.cycle_basis(graph))
    shape = "looped" if cycles else None if not connected else "star" if n >= 2 and max(degrees) == n - 1 else "tree"
    triples = sum(math.comb(d, 2) for d in degrees)
    paths = dict(nx.all_pairs_shortest_path_length(graph))
    design_df = sum(len(d) - 1 for d in {frozenset(t) for t in arms}) - (n - 1)
    trial_df = sum(len(t) - 1 for t in arms) - (n - 1)
    endpoint_pairs = [(graph.degree(a), graph.degree(b)) for a, b in graph.edges for a, b in [(a, b), (b, a)]]
    arm_pairs = [(bip.degree(("s", i)), bip.degree(("t", name))) for i, trial in enumerate(arms) for name in trial]
    return {
        "unipartite": {
            "treatments": names, "degrees": degrees, "weightedDegrees": weighted,
            "density": nx.density(graph) if n > 1 else None,
            "degreeIrregularity": float(h2),
            "normalisedDegreeIrregularity": float(h2 / kbar**2) if kbar else None,
            "meanWeightedDegree": float(kbar),
            "assortativity": pearson(endpoint_pairs),
            "clustering": nx.transitivity(graph) if triples else None,
            "triangles": sum(nx.triangles(graph).values()) // 3, "connectedTriples": triples,
            "averagePathLength": nx.average_shortest_path_length(graph) if connected and n > 1 else None,
            "distances": [[paths[a].get(b) for b in names] for a in names],
        },
        "bipartite": {"density": nx.algorithms.bipartite.density(bip, [("t", name) for name in names]),
                      "assortativity": pearson(arm_pairs)},
        "summary": {"components": components, "connected": connected, "shape": shape,
                    "hasCycle": cycles, "inconsistencyDf": design_df if connected else None,
                    "trialContrastDf": trial_df if connected else None,
                    "independentContrasts": sum(len(t) - 1 for t in arms),
                    "trials": m, "treatments": n, "arms": sum(map(len, arms)),
                    "distinctComparisons": e, "singleArmTrials": sum(len(t) == 1 for t in arms)},
    }


if __name__ == "__main__":
    if sys.argv[1:] == ["--benchmark"]:
        cases = [{"id": "seeded500", "trials": [
            {"study": f"review-{i:04}", "treatments": arms}
            for i, arms in enumerate(seeded_trials(500, 2000, 20270101))]}]
    elif not sys.argv[1:]:
        cases = fixtures()
    else:
        raise SystemExit("usage: python -I review-oracle.py [--benchmark]")
    for case in cases:
        case["expected"] = profile(case["trials"])
    print(json.dumps({"python": platform.python_version(), "networkx": nx.__version__,
                      "seed": 20270101, "cases": cases}, allow_nan=False))
