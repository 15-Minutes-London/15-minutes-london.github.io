# Purpose: a small walking network for the browser, so walks to any address can be timed and drawn
# Inputs:  data/intermediate/checkpoints/05_walk.pkl (every walkable street and path), 05_grid.json
# Outputs: site/data/walk.json (base64 typed arrays)
# Method:  1. points closer than about 6 metres become one, which joins both pavements of a street
#          2. points that only continue a street, and dead ends with no hexagon, are removed
# The result is compared with the full network at the end

from pathlib import Path
import base64
import json
import pickle
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra, connected_components
from scipy.spatial import cKDTree

checkpoints = Path("data/intermediate/checkpoints")
metres_lon, metres_lat = 69300, 111320
south, north, west, east = 51.38, 51.66, -0.40, 0.16
square = 6
grid = json.load(open(checkpoints / "05_grid.json"))
walk = pickle.load(open(checkpoints / "05_walk.pkl", "rb"))
graph, xy, connected = walk["graph"], walk["xy"], walk["connected"]

# 1. One point for each small square that has streets in it
full = graph[connected][:, connected].tocoo()
points = xy[connected]
code = np.floor(points / square).astype(np.int64)
_, group = np.unique(code[:, 0] * 10_000_000 + code[:, 1], return_inverse=True)
group = group.ravel()
size = np.bincount(group)
middle = np.column_stack([np.bincount(group, points[:, k]) / size for k in (0, 1)])
a, b = group[full.row], group[full.col]
keep = a < b
# Lengths are measured again between the joined points, or the distance inside each square would be lost
pairs = np.unique(np.column_stack([a[keep], b[keep]]), axis=0)
a, b = pairs[:, 0], pairs[:, 1]
metres = np.hypot(*(middle[a] - middle[b]).T)
print("points", len(points), "after joining", len(middle), "links", len(a))

# 2. Remove the points that are not junctions
cell_xy = np.array([[g["lon"] * metres_lon, g["lat"] * metres_lat] for g in grid])
cell_node = cKDTree(middle).query(cell_xy)[1]
fixed = np.zeros(len(middle), bool)
fixed[cell_node] = True
near = [dict() for _ in range(len(middle))]
for i, j, m in zip(a.tolist(), b.tolist(), metres.tolist()):
    near[i][j] = m
    near[j][i] = m
waiting = [n for n in range(len(middle)) if not fixed[n] and len(near[n]) <= 2]
while waiting:
    n = waiting.pop()
    if fixed[n] or len(near[n]) > 2 or not near[n]:
        continue
    others = list(near[n].items())
    for other, _ in others:
        del near[other][n]
    near[n] = {}
    if len(others) == 2:
        (p, x), (q, y) = others
        near[p][q] = near[q][p] = min(near[p].get(q, 1e9), x + y)
    waiting += [other for other, _ in others if not fixed[other] and len(near[other]) <= 2]

used = [n for n in range(len(middle)) if near[n]]
number = {n: i for i, n in enumerate(used)}
links = [(number[n], number[o], m) for n in used for o, m in near[n].items() if n < o]
links.sort()
a, b, metres = (np.array(v) for v in zip(*links))
print("junctions", len(used), "links", len(links))


def packed(values, kind):
    return {"type": kind, "data": base64.b64encode(np.asarray(values).astype(kind).tobytes()).decode()}


lon, lat = middle[used, 0] / metres_lon, middle[used, 1] / metres_lat
quantised_lat = np.clip(np.round((lat - south) / (north - south) * 65535), 0, 65535)
quantised_lon = np.clip(np.round((lon - west) / (east - west) * 65535), 0, 65535)
# Links are sorted by their first point, so only a count is needed for it
json.dump({
    "box": [south, north, west, east],
    "lat": packed(quantised_lat, "uint16"), "lon": packed(quantised_lon, "uint16"),
    "count": packed(np.bincount(a, minlength=len(used)), "uint8"), "to": packed(b, "uint32"),
    "metres": packed(np.clip(np.round(metres), 1, 65535), "uint16"),
    "cell_node": packed([number[n] for n in cell_node], "uint32"),
}, open("site/data/walk.json", "w"))

# 3. Compare with the full network, for every university and every hexagon within an hour
small = coo_matrix((np.round(metres), (a, b)), shape=(len(used),) * 2).tocsr()
small = small.maximum(small.T)
small_tree, full_tree = cKDTree(middle[used]), cKDTree(points)
full_graph = graph[connected][:, connected]
full_cells = full_tree.query(cell_xy)[1]
small_cells = np.array([number[n] for n in cell_node])
difference, true = [], []
for _, name, latitude, longitude in json.load(open("analysis/universities.json")):
    spot = (longitude * metres_lon, latitude * metres_lat)
    gap, node = full_tree.query(spot)
    truth = (dijkstra(full_graph, indices=node, limit=5000)[full_cells] + gap) / 75
    gap, node = small_tree.query(spot)
    ours = (dijkstra(small, indices=node, limit=9000)[small_cells] + gap) / 75
    close = truth <= 60
    difference.append(ours[close] - truth[close])
    true.append(truth[close])
difference = np.concatenate(difference)
print("pairs", len(difference), "mean", difference.mean().round(2), "median gap", np.median(np.abs(difference)).round(2), "90%", np.percentile(np.abs(difference), 90).round(2), "99%", np.percentile(np.abs(difference), 99).round(2), "largest", np.abs(difference).max().round(1))
