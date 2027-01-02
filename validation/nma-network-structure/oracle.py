"""Independent NetworkX oracle. Reads fixtures only; never reads JS or expected results.
Usage: python -I validation/nma-network-structure/oracle.py [reference.json]
"""
import itertools
import json
import math
from pathlib import Path
import sys
import warnings

import networkx as nx


def pearson(x, y):
    # Independent centered sums; no JS implementation or expected values imported.
    mx, my = sum(x) / len(x), sum(y) / len(y)
    vx = sum((a - mx) ** 2 for a in x)
    vy = sum((b - my) ** 2 for b in y)
    return (sum((a - mx) * (b - my) for a, b in zip(x, y)) /
            math.sqrt(vx * vy)) if vx and vy else None


def profile(trials):
    trials = sorted(trials, key=lambda t: t['study'])
    labels = sorted({x for t in trials for x in t['treatments']})
    ids = {label: i for i, label in enumerate(labels)}
    n, m = len(labels), len(trials)
    arms = [(('trial', i), ('treatment', ids[x]))
            for i, t in enumerate(trials) for x in sorted(t['treatments'])]
    treatment_nodes = [('treatment', i) for i in range(n)]
    trial_nodes = [('trial', i) for i in range(m)]
    bip = nx.Graph()
    bip.add_nodes_from(trial_nodes, bipartite=0)
    bip.add_nodes_from(treatment_nodes, bipartite=1)
    bip.add_edges_from(arms)
    graph = nx.bipartite.weighted_projected_graph(bip, treatment_nodes)
    graph = nx.relabel_nodes(graph, {node: node[1] for node in treatment_nodes})
    degrees = [graph.degree(i) for i in range(n)]
    # Sum (arms - 1) over each treatment's trials, independently of the projection.
    weighted = [sum(len(t['treatments']) - 1 for t in trials if x in t['treatments'])
                for x in labels]
    assert weighted == [graph.degree(i, weight='weight') for i in range(n)]
    edges = [{'t1': labels[a], 't2': labels[b], 'multiplicity': graph[a][b]['weight']}
             for a, b in itertools.combinations(range(n), 2) if graph.has_edge(a, b)]
    e, s = graph.number_of_edges(), bip.number_of_edges()
    multiplicities = sorted({edge['multiplicity'] for edge in edges})
    distribution = [{'multiplicity': v,
                     'count': sum(edge['multiplicity'] == v for edge in edges),
                     'proportion': sum(edge['multiplicity'] == v for edge in edges) / e}
                    for v in multiplicities]
    components = nx.number_connected_components(graph)
    connected = nx.is_connected(graph)
    cycle = bool(nx.cycle_basis(graph))
    shape = 'looped' if cycle else ('star' if n >= 2 and max(degrees) == n - 1
                                    else 'tree') if connected else None
    triples = sum(k * (k - 1) // 2 for k in degrees)
    triangles = sum(nx.triangles(graph).values()) // 3
    distances = dict(nx.all_pairs_shortest_path_length(graph))
    kbar = sum(weighted) / n
    h2 = sum((k - kbar) ** 2 for k in weighted) / n
    endpoint_degrees = [graph.degree(node) for edge in graph.edges for node in edge]
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', RuntimeWarning)
        assort = nx.degree_assortativity_coefficient(graph, weight=None) if e else float('nan')
    if not endpoint_degrees or len(set(endpoint_degrees)) == 1:
        assort = None
    else:
        assert math.isfinite(assort)
    trial_degrees = [bip.degree(v) for v in trial_nodes]
    treatment_degrees = [bip.degree(v) for v in treatment_nodes]
    # Treatment sets, not trial repetitions; singleton designs contribute zero.
    designs = {frozenset(t['treatments']) for t in trials}
    design_contrasts = sum(len(design) - 1 for design in designs)
    return {
        'unipartite': {
            'treatments': labels, 'degrees': degrees, 'weightedDegrees': weighted,
            'edges': edges, 'multiplicityDistribution': distribution,
            'meanWeightedDegree': kbar, 'degreeIrregularity': h2,
            'normalisedDegreeIrregularity': h2 / kbar ** 2 if kbar else None,
            'density': nx.density(graph) if n > 1 else None, 'assortativity': assort,
            'triangles': triangles, 'connectedTriples': triples,
            'clustering': nx.transitivity(graph) if triples else None,
            'averagePathLength': nx.average_shortest_path_length(graph) if connected and n > 1 else None,
            'distances': [[distances[a].get(b) for b in range(n)] for a in range(n)]
        },
        'bipartite': {
            'studies': [t['study'] for t in trials], 'treatments': labels,
            'trialDegrees': trial_degrees, 'treatmentDegrees': treatment_degrees,
            'density': nx.bipartite.density(bip, treatment_nodes),
            'assortativity': pearson([bip.degree(a) for a, b in arms], [bip.degree(b) for a, b in arms])
        },
        'summary': {
            'trials': m, 'treatments': n, 'arms': s, 'distinctComparisons': e,
            'components': components, 'connected': connected, 'hasCycle': cycle, 'shape': shape,
            'independentContrasts': s - m,
            'inconsistencyDf': design_contrasts - (n - 1) if connected else None,
            'trialContrastDf': s - m - n + 1 if connected else None,
            'singleArmTrials': sum(len(t['treatments']) == 1 for t in trials)
        }
    }


def main():
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name('reference.json')
    data = json.loads(path.read_text(encoding='utf-8'))
    result = {'engine': 'networkx', 'version': nx.__version__,
              'runtime': sys.version.split()[0],
              'cases': [{'id': f['id'], 'profile': profile(f['trials'])} for f in data['fixtures']]}
    print(json.dumps(result, allow_nan=False, indent=2))


if __name__ == '__main__':
    main()
