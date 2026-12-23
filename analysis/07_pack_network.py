# Purpose: pack the transit and cycling networks into compact files that a browser can route on
# Inputs:  02_patterns, 02_stops, 03_cycle_network, 04_cycle_parameters, 05_grid, 05_walk, rail station queries
# Outputs: site/data/network.json (base64 typed arrays), data/intermediate/checkpoints/07_rail_patterns.json

from pathlib import Path
import base64
import collections
import json
import pickle
import re
import numpy as np
import polars as pl
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

checkpoints = Path("data/intermediate/checkpoints")
metres_lon, metres_lat = 69300, 111320
south, north, west, east = 51.38, 51.66, -0.40, 0.16
grid = json.load(open(checkpoints / "05_grid.json"))

# Bus, tube, DLR and tram
patterns = pl.read_parquet(checkpoints / "02_patterns.parquet")
stops = pl.read_parquet(checkpoints / "02_stops.parquet")
place = {r["stop_id"]: (r["stop_name"], r["stop_lat"], r["stop_lon"]) for r in stops.iter_rows(named=True)}
lines = {}
for (route, kind, direction, pattern, period), g in patterns.group_by(["route_short_name", "route_type", "direction_id", "pattern", "period"], maintain_order=True):
    key = (route, kind, pattern)
    entry = lines.setdefault(key, {"stops": pattern.split("|"), "rate": {"peak": 0, "offpeak": 0}, "time": {}})
    elapsed = np.maximum.accumulate(g["elapsed"].to_numpy())
    rate = g["per_hour"][0]
    entry["rate"][period] += rate
    entry["time"][period] = elapsed
kept = []
for (route, kind, pattern), entry in lines.items():
    # One or two journeys a day are school or depot runs
    if max(entry["rate"].values()) < 0.9:
        continue
    fallback = next(iter(entry["time"].values()))
    mode = {"3": 0, "1": 1, "2": 2, "0": 3}[kind]
    kept.append((route, mode, entry["stops"], entry["rate"]["peak"], entry["rate"]["offpeak"], entry["time"].get("peak", fallback), entry["time"].get("offpeak", fallback)))
print("timetable patterns", len(kept))

# Overground, Elizabeth line and National Rail, from station to station queries to the TfL planner
rail = json.load(open("data/raw/rail_queries.json"))
pair_time, pair_rate = {}, {}
for key, journeys in rail["journeys"].items():
    a, b = key.split("|")
    if not journeys:
        continue
    begin = sorted(j[0] for j in journeys)
    pair_time[key] = max(1.5, min(j[1] for j in journeys))
    pair_rate[key] = 60 * (len(begin) - 1) / max(begin[-1] - begin[0], 2) if len(begin) > 1 else 2
    pair_rate[key] = min(pair_rate[key], 24)
nice = {"elizabeth": "Elizabeth", "c2c": "c2c", "great-western-railway": "GWR", "west-midlands-trains": "WMT"}
using = collections.Counter()
for line, direction, routes in rail["routes"]:
    for route in routes:
        for pair in {"|".join(sorted(p)) for p in zip(route, route[1:])}:
            using[(direction, pair)] += 1
rail_lines = []
for line, direction, routes in rail["routes"]:
    for route in routes:
        keys = ["|".join(sorted(p)) for p in zip(route, route[1:])]
        shares = [pair_rate[k] / using[(direction, k)] for k in keys if k in pair_rate]
        if not shares:
            continue
        times = [0]
        for k in keys:
            a, b = k.split("|")
            (_, y0, x0), (_, y1, x1) = rail["stations"][a], rail["stations"][b]
            guess = np.hypot((x0 - x1) * metres_lon, (y0 - y1) * metres_lat) / 700 + 1
            times.append(times[-1] + pair_time.get(k, guess))
        name = nice.get(line, line.replace("-", " ").title())
        rail_lines.append([name, 4, [f"R{s}" for s in route], float(np.median(shares)), float(np.median(shares)) * 0.8, times, times])
for code, (name, lat, lon) in rail["stations"].items():
    place[f"R{code}"] = (name.replace(" Rail Station", ""), lat, lon)
kept += rail_lines
print("rail patterns", len(rail_lines))

used = sorted({s for k in kept for s in k[2]})
number = {s: i for i, s in enumerate(used)}
print("stops", len(used))
modes = np.zeros(len(used), int)
for k in kept:
    for s in k[2]:
        modes[number[s]] = max(modes[number[s]], k[1])

# Walking time from every hexagon to stops, on the street network
walk = pickle.load(open(checkpoints / "05_walk.pkl", "rb"))
tree = cKDTree(walk["xy"][walk["connected"]])
stop_xy = np.array([(place[s][2] * metres_lon, place[s][1] * metres_lat) for s in used])
gap, near = tree.query(stop_xy)
stop_node = walk["connected"][near]
grid_node = walk["connected"][tree.query([(g["lon"] * metres_lon, g["lat"] * metres_lat) for g in grid])[1]]
reach_limit = np.where(modes == 0, 800, 1500)
inside = gap < 400
access_start, access_stop, access_metres = [0], [], []
for origin in grid_node:
    distance = dijkstra(walk["graph"], indices=origin, limit=1500)[stop_node] + gap
    hit = np.where(inside & (distance <= reach_limit))[0]
    access_stop += hit.tolist()
    access_metres += distance[hit].round().astype(int).tolist()
    access_start.append(len(access_stop))
print("access links", len(access_stop))


def pack(values, kind):
    return {"type": kind, "data": base64.b64encode(np.asarray(values).astype(kind).tobytes()).decode()}


scale = lambda v, low, high: np.round((np.asarray(v) - low) / (high - low) * 65535)
ride_peak = np.concatenate([np.diff(k[5], append=k[5][-1]) for k in kept])
ride_off = np.concatenate([np.diff(k[6], append=k[6][-1]) for k in kept])
transit = {
    "box": [south, north, west, east],
    "names": [place[s][0].replace(" Underground Station", "").replace(" DLR Station", "") for s in used],
    "lat": pack(scale([place[s][1] for s in used], south, north), "uint16"),
    "lon": pack(scale([place[s][2] for s in used], west, east), "uint16"),
    "mode": pack(modes, "uint8"),
    "line": [k[0] for k in kept],
    "line_mode": [k[1] for k in kept],
    "rate_peak": [round(float(k[3]), 2) for k in kept],
    "rate_offpeak": [round(float(k[4]), 2) for k in kept],
    "start": pack(np.cumsum([0] + [len(k[2]) for k in kept]), "uint32"),
    "stops": pack([number[s] for k in kept for s in k[2]], "uint16"),
    # Tenths of a minute to the next stop
    "ride_peak": pack(np.clip(ride_peak * 10, 0, 600).round(), "uint16"),
    "ride_offpeak": pack(np.clip(ride_off * 10, 0, 600).round(), "uint16"),
    "access_start": pack(access_start, "uint32"),
    "access_stop": pack(access_stop, "uint16"),
    "access_metres": pack(access_metres, "uint16"),
}
json.dump(transit, open("site/data/transit.json", "w"), separators=(",", ":"))

# Cycling network, sorted by arrival node because the browser searches backwards from the destination
network = np.load(checkpoints / "03_cycle_network.npz")
box = [51.405, 51.625, -0.315, 0.075]
order = np.argsort(network["b"], kind="stable")
nodes = len(network["lat"])
cycle_tree = cKDTree(np.column_stack([network["lon"] * metres_lon, network["lat"] * metres_lat]))
cell_node = cycle_tree.query([(g["lon"] * metres_lon, g["lat"] * metres_lat) for g in grid])[1]
parameters = json.load(open(checkpoints / "04_cycle_parameters.json"))["final"]
cycle = {
    "box": box,
    "lat": pack(scale(network["lat"], box[0], box[1]), "uint16"),
    "lon": pack(scale(network["lon"], box[2], box[3]), "uint16"),
    "mid_lat": pack(scale(network["mid_lat"][order], box[0], box[1]), "uint16"),
    "mid_lon": pack(scale(network["mid_lon"][order], box[2], box[3]), "uint16"),
    "start": pack(np.searchsorted(network["b"][order], np.arange(nodes + 1)), "uint32"),
    "from": pack(network["a"][order], "uint32"),
    "metres": pack(np.clip(network["length"][order], 0, 65535).round(), "uint16"),
    "kind": pack(network["kind"][order], "uint8"),
    "signals": pack(np.clip(network["signals"][order], 0, 255), "uint8"),
    "rise": pack(np.clip(network["rise"][order], 0, 255).round(), "uint8"),
    "cell_node": pack(cell_node, "uint32"),
    "parameters": parameters,
}
json.dump(cycle, open("site/data/cycle.json", "w"), separators=(",", ":"))
for f in ("transit", "cycle"):
    print(f, round(Path(f"site/data/{f}.json").stat().st_size / 1e6, 2), "MB")
