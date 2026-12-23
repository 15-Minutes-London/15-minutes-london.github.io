# Purpose: estimate real cycling speeds, junction delays and climb penalties from observed hire trips
# Inputs:  01_dock_pairs.parquet, 03_cycle_network.npz, dock positions from the TfL BikePoint API
# Outputs: data/intermediate/checkpoints/04_cycle_parameters.json
# Method:  route every dock pair on the network, regress observed minutes on route features, reroute, repeat

from pathlib import Path
import json
import subprocess
import numpy as np
import polars as pl
from scipy.optimize import nnls
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

checkpoints = Path("data/intermediate/checkpoints")
dock_file = Path("data/raw/bikepoints.json")
if not dock_file.exists():
    subprocess.run(["curl", "-s", "-o", dock_file, "https://api.tfl.gov.uk/BikePoint"], check=True)
docks = [
    {
        "dock": next(p["value"] for p in d["additionalProperties"] if p["key"] == "TerminalName").zfill(6),
        "lat": d["lat"],
        "lon": d["lon"],
    }
    for d in json.load(open(dock_file))
]
network = np.load(checkpoints / "03_cycle_network.npz")
start, end = network["a"], network["b"]
size = len(network["lat"])
kinds = np.stack([(network["kind"] == k) * network["length"] / 1000 for k in range(5)], axis=1)
features = np.column_stack([kinds, network["signals"], network["rise"]])
tree = cKDTree(np.column_stack([network["lon"] * 69300, network["lat"] * 111320]))
node_of = {d["dock"]: int(tree.query([d["lon"] * 69300, d["lat"] * 111320])[1]) for d in docks}

pairs = (
    pl.read_parquet(checkpoints / "01_dock_pairs.parquet")
    .filter(pl.col("trips") >= 15)
    .filter(pl.col("origin").is_in(list(node_of)))
    .filter(pl.col("destination").is_in(list(node_of)))
)

# Avoidance weights for the quiet route: a kilometre of busy road counts as this many
avoidance = np.array([2.2, 1.1, 1.5, 1.0, 0.75])


def route_features(sample, link_cost):
    """Features of the cheapest path for each origin and destination in the sample"""
    order = np.lexsort((link_cost, end, start))
    first = np.ones(len(order), bool)
    first[1:] = (start[order][1:] != start[order][:-1]) | (end[order][1:] != end[order][:-1])
    best = order[first]
    graph = coo_matrix((link_cost[best], (start[best], end[best])), shape=(size, size)).tocsr()
    link_of = {(int(s), int(e)): i for s, e, i in zip(start[best], end[best], best)}
    out = np.zeros((sample.height, features.shape[1]))
    rows = sample.with_row_index("row").select("row", "origin", "destination")
    for (origin,), group in rows.group_by("origin"):
        distance, before = dijkstra(graph, indices=node_of[origin], return_predecessors=True, limit=60)
        for row, _, destination in group.iter_rows():
            node = node_of[destination]
            while before[node] >= 0:
                out[row] += features[link_of[(int(before[node]), node)]]
                node = before[node]
    return out


names = ["main", "main_track", "tertiary", "quiet", "path", "signal", "rise"]
sample = pairs.filter(pl.col("model") == "CLASSIC").filter(pl.col("period") == "peak")
if sample.height > 9000:
    sample = sample.sample(9000, seed=1)
observed = sample["typical"].to_numpy()
weight = np.sqrt(np.minimum(sample["trips"].to_numpy(), 60))
train = np.arange(sample.height) % 5 != 0
results = {}
for style in ("direct",):
    minutes = np.array([4.0, 4.0, 4.0, 4.2, 4.4, 0.15, 0.05])
    for step in range(3):
        cost = features @ minutes
        routed = route_features(sample, cost + 1e-6)
        usable = routed[:, :5].sum(axis=1) > 0.4
        design = np.column_stack([np.ones(sample.height), routed])
        fit = usable & train
        # Paths and tracks can hide short cuts, so per kilometre minutes are kept in a plausible band
        estimate, _ = nnls(design[fit] * weight[fit, None], observed[fit] * weight[fit])
        minutes = np.clip(estimate[1:], [2.5, 2.5, 2.5, 2.5, 2.5, 0, 0], [8, 8, 8, 8, 8, 1, 1])
    test = usable & ~train
    predicted = design @ np.concatenate([[estimate[0]], minutes])
    error = observed[test] - predicted[test]
    results[style] = {
        "overhead": float(estimate[0]),
        "minutes": dict(zip(names, map(float, minutes))),
        "kmh": {n: round(60 / m, 1) for n, m in zip(names[:5], minutes[:5])},
        "test_bias": float(error.mean()),
        "test_mae": float(np.abs(error).mean()),
        "test_r2": float(1 - (error**2).sum() / ((observed[test] - observed[test].mean()) ** 2).sum()),
        "median_signals_per_km": float(np.median(routed[usable, 5] / routed[usable, :5].sum(axis=1))),
    }
    print(style, json.dumps(results[style], indent=1))

    # Electric bikes and off peak: ratio of observed to predicted on their own pairs
    for model, period in (("PBSC_EBIKE", "peak"), ("CLASSIC", "offpeak")):
        other = pairs.filter(pl.col("model") == model).filter(pl.col("period") == period)
        other = other.sample(min(2500, other.height), seed=2)
        routed_other = route_features(other, cost + 1e-6)
        fitted = np.column_stack([np.ones(other.height), routed_other]) @ np.concatenate([[estimate[0]], minutes])
        ratio = other["typical"].to_numpy() / fitted
        results[style][f"{model}_{period}"] = float(np.median(ratio[fitted > 5]))
        print(style, model, period, results[style][f"{model}_{period}"])
results["avoidance"] = avoidance.tolist()

# Hire riders are treated as taking the direct route, so speeds come from the direct fit.
# The quiet route is then timed with those same speeds, over the streets it really uses.
speeds = np.array(list(results["direct"]["minutes"].values()))
overhead = results["direct"]["overhead"]
quiet_cost = features[:, :5] @ (speeds[:5] * avoidance) + features[:, 5:] @ speeds[5:]
results["final"] = {"minutes": speeds.tolist(), "overhead": overhead, "avoidance": avoidance.tolist(), "electric": results["direct"]["PBSC_EBIKE_peak"]}

# Example checked by hand: Old Kent Road to LSE
node_of["example"] = int(tree.query([-0.0770 * 69300, 51.4870 * 111320])[1])
node_of["lse"] = int(tree.query([-0.1165 * 69300, 51.5144 * 111320])[1])
for style, cost in (("direct", features @ speeds), ("quiet", quiet_cost)):
    for o, d in (("example", "lse"), ("lse", "example")):
        path = route_features(pl.DataFrame({"origin": [o], "destination": [d]}), cost + 1e-6)[0]
        results[f"check_{style}_{o}_{d}"] = float(overhead + path @ speeds)
        print(style, o, "km", path[:5].round(2), path[:5].sum().round(2), "min", results[f"check_{style}_{o}_{d}"])
json.dump(results, open(checkpoints / "04_cycle_parameters.json", "w"), indent=1)
