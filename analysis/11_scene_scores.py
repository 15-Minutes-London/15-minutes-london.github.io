# Purpose: coffee score and pub score of every hexagon, from how close the places are and how dense the best cluster on foot is
# Inputs:  data/intermediate/checkpoints/05_walk.pkl, 05_places.json, site/data/cells.json
# Outputs: site/data/cells.json, with a "coffee" and a "pub" list in every hexagon:
#          score, closeness rank, density rank, places in the densest spot, minutes to it, its name
# Run it after 09_presets.js, which writes cells.json from scratch

from pathlib import Path
import json
import math
import pickle
import numpy as np
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

checkpoints = Path("data/intermediate/checkpoints")
cells_file = Path("site/data/cells.json")
metres_lon, metres_lat = 69300, 111320
walk_metres_per_minute = 75
farthest_minutes = 15
kinds = ["coffee", "pub"]

# Closeness: a place counts half for every five minutes on foot.
# Density: the walk to a cluster matters less, so one at the edge of the fifteen minutes still counts half.
# With the same rule for both, one lonely place next door would look dense.
# Between places, a neighbour counts half for every 100 metres, so almost nothing at 500.
# The idea follows Hidalgo, Castaner and Sevtsuk (2020). Their decay is steeper, because they count every kind of place
half_minutes = 5
cluster_half_minutes = 15
half_metres = 100
cluster_metres = 150

data = json.load(open(cells_file))
cells = data["cells"]
places = json.load(open(checkpoints / "05_places.json"))["places"]
walk = pickle.load(open(checkpoints / "05_walk.pkl", "rb"))
graph, xy, connected = walk["graph"], walk["xy"], walk["connected"]
tree = cKDTree(xy[connected])

cell_xy = np.array([[c["lon"] * metres_lon, c["lat"] * metres_lat] for c in cells])
cell_node = connected[tree.query(cell_xy)[1]]
homes = np.array([not c.get("few") for c in cells])


# Ranks: the share of hexagons with homes that have less
def rank(values):
    return 100 * np.searchsorted(np.sort(values[homes]), values, side="left") / homes.sum()


# Walking distance from every hexagon to every place, once for all kinds
found = {kind: [p for p in places if p[0] == kind] for kind in kinds}
found_xy = {kind: np.array([[p[3] * metres_lon, p[2] * metres_lat] for p in found[kind]]) for kind in kinds}
node = {kind: connected[tree.query(found_xy[kind])[1]] for kind in kinds}
minutes = {kind: np.zeros((len(cells), len(found[kind])), dtype="float32") for kind in kinds}
for i, origin in enumerate(cell_node):
    distance = dijkstra(graph, indices=origin, limit=farthest_minutes * walk_metres_per_minute)
    for kind in kinds:
        minutes[kind][i] = distance[node[kind]] / walk_metres_per_minute

for kind in kinds:
    # Density seen from each place, itself included
    spots = found_xy[kind]
    between = np.hypot(spots[:, None, 0] - spots[None, :, 0], spots[:, None, 1] - spots[None, :, 1])
    density = (0.5 ** (between / half_metres)).sum(axis=1)
    cluster = (between <= cluster_metres).sum(axis=1)

    reached = minutes[kind] <= farthest_minutes
    walk_time = np.where(reached, minutes[kind], np.inf)
    closeness = (0.5 ** (walk_time / half_minutes)).sum(axis=1)
    seen = density * 0.5 ** (walk_time / cluster_half_minutes)
    best = seen.argmax(axis=1)
    any_place = reached.any(axis=1)

    # Both halves weigh the same, and the score is ranked again
    close_rank = rank(closeness)
    dense_rank = rank(seen.max(axis=1))
    score = rank(close_rank + dense_rank)
    for i, cell in enumerate(cells):
        if not any_place[i]:
            cell[kind] = [0]
            continue
        cell[kind] = [
            round(score[i]), round(close_rank[i]), round(dense_rank[i]),
            int(cluster[best[i]]), max(1, math.ceil(walk_time[i, best[i]])), found[kind][best[i]][1],
        ]
    none = int((~any_place[homes]).sum())
    print(kind, "places", len(spots), "hexagons without any", none, "of", int(homes.sum()), "correlation of the halves", round(float(np.corrcoef(close_rank[homes], dense_rank[homes])[0, 1]), 2))

json.dump(data, open(cells_file, "w"), ensure_ascii=False, separators=(",", ":"))
