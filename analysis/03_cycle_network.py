# Purpose: build a routable cycling network for London with road type, signals and climb on every link
# Inputs:  data/raw/london.osm.pbf, elevation tiles (AWS terrain tiles, terrarium format)
# Outputs: data/intermediate/checkpoints/03_cycle_network.npz

from pathlib import Path
import io
import math
import urllib.request
import numpy as np
import osmium
from PIL import Image

checkpoint = Path("data/intermediate/checkpoints/03_cycle_network.npz")
tile_folder = Path("data/raw/elevation")
tile_folder.mkdir(parents=True, exist_ok=True)
south, north, west, east = 51.405, 51.625, -0.315, 0.075
metres_lon, metres_lat = 69300, 111320

# Road types: 0 main road, 1 main road with cycle track, 2 tertiary, 3 quiet street, 4 path or cycleway
main_roads = {"trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link"}
quiet_roads = {"unclassified", "residential", "living_street", "service"}
paths = {"cycleway", "path", "track", "footway", "pedestrian", "bridleway"}
yes = {"yes", "designated", "permissive"}

positions, signals, links = {}, set(), []
for item in osmium.FileProcessor("data/raw/london.osm.pbf").with_locations():
    tags = item.tags
    if item.is_node():
        if tags.get("highway") == "traffic_signals" or tags.get("crossing") == "traffic_signals":
            signals.add(item.id)
        continue
    if not item.is_way():
        continue
    road = tags.get("highway")
    if road is None:
        continue
    bicycle = tags.get("bicycle", "")
    if bicycle in ("no", "dismount", "private"):
        continue
    if tags.get("access") in ("no", "private") and bicycle not in yes:
        continue
    track_values = [tags.get(key, "") for key in ("cycleway", "cycleway:left", "cycleway:right", "cycleway:both")]
    if road in main_roads:
        kind = 1 if any(v in ("track", "separate") for v in track_values) else 0
    elif road in ("tertiary", "tertiary_link"):
        kind = 1 if any(v in ("track", "separate") for v in track_values) else 2
    elif road in quiet_roads:
        if road == "service" and tags.get("service") in ("parking_aisle", "driveway", "drive-through"):
            continue
        kind = 3
    elif road in paths:
        if road in ("footway", "path", "pedestrian", "track", "bridleway") and bicycle not in yes:
            continue
        kind = 4
    else:
        continue
    contraflow = tags.get("oneway:bicycle") == "no" or any(v.startswith("opposite") for v in track_values)
    oneway = tags.get("oneway", "no")
    if tags.get("junction") == "roundabout" and oneway == "no":
        oneway = "yes"
    forward = oneway != "-1" or contraflow
    backward = oneway in ("no", "") or contraflow or oneway == "-1"
    previous = None
    for node in item.nodes:
        if not node.location.valid():
            previous = None
            continue
        lat, lon = node.location.lat, node.location.lon
        if not (south < lat < north and west < lon < east):
            previous = None
            continue
        positions[node.ref] = (lat, lon)
        if previous is not None and previous != node.ref:
            links.append((previous, node.ref, kind, forward, backward))
        previous = node.ref
print("raw links", len(links), "nodes", len(positions), "signals", len(signals))

# Elevation, zoom 12 terrarium tiles, about 24 m per pixel at this latitude
zoom = 12
def tile_xy(lat, lon):
    x = (lon + 180) / 360 * 2 ** zoom
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** zoom
    return x, y
x0, y0 = [int(v) for v in tile_xy(north, west)]
x1, y1 = [int(v) for v in tile_xy(south, east)]
mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
for x in range(x0, x1 + 1):
    for y in range(y0, y1 + 1):
        tile = tile_folder / f"{zoom}_{x}_{y}.png"
        if not tile.exists():
            urllib.request.urlretrieve(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{x}/{y}.png", tile)
        rgb = np.asarray(Image.open(tile).convert("RGB")).astype(float)
        height = rgb[:, :, 0] * 256 + rgb[:, :, 1] + rgb[:, :, 2] / 256 - 32768
        mosaic[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = height
# A light blur removes building noise
from scipy.ndimage import gaussian_filter
mosaic = gaussian_filter(mosaic, 2.5)
def elevation(lat, lon):
    x, y = tile_xy(lat, lon)
    return mosaic[int((y - y0) * 256), int((x - x0) * 256)]

# Contract nodes that only join two links, keeping bends, so the network is small enough for a browser
neighbours = {}
for a, b, kind, forward, backward in links:
    neighbours.setdefault(a, []).append((b, kind, forward, backward))
    neighbours.setdefault(b, []).append((a, kind, backward, forward))
def is_junction(node):
    around = neighbours[node]
    if len(around) != 2:
        return True
    (a, kind_a, out_a, in_a), (b, kind_b, out_b, in_b) = around
    return kind_a != kind_b or out_a != in_b or in_a != out_b or a == b
junction = {node for node in neighbours if is_junction(node)}
rows = []
for start in junction:
    for step in neighbours[start]:
        node, kind, forward, backward = step
        previous, length = start, 0.0
        rise, fall, stops = 0.0, 0.0, 0
        here = positions[start]
        chain = [here]
        while True:
            there = positions[node]
            length += math.hypot((there[0] - here[0]) * metres_lat, (there[1] - here[1]) * metres_lon)
            chain.append(there)
            stops += node in signals
            here = there
            if node in junction:
                break
            onward = [n for n in neighbours[node] if n[0] != previous]
            if not onward:
                break
            previous, node = node, onward[0][0]
        if node == start or node not in junction or not forward:
            continue
        levels = [elevation(*p) for p in chain[:: max(1, len(chain) // 6)] + [chain[-1]]]
        rise = sum(max(0, q - p) for p, q in zip(levels, levels[1:]))
        middle = chain[len(chain) // 2]
        rows.append((start, node, length, kind, stops, rise, middle[0], middle[1]))
print("contracted links", len(rows), "junctions", len(junction))

# Keep the largest strongly connected part
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
index = {node: i for i, node in enumerate(junction)}
a = np.array([index[r[0]] for r in rows])
b = np.array([index[r[1]] for r in rows])
part = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(len(index),) * 2), directed=True, connection="strong")[1]
main_part = np.bincount(part).argmax()
kept_nodes = np.where(part == main_part)[0]
renumber = -np.ones(len(index), int)
renumber[kept_nodes] = np.arange(len(kept_nodes))
keep = (renumber[a] >= 0) & (renumber[b] >= 0)
node_position = np.array([positions[node] for node in junction])[kept_nodes]
table = np.array([r[2:] for r in rows])[keep]
np.savez_compressed(
    checkpoint, lat=node_position[:, 0], lon=node_position[:, 1], a=renumber[a][keep], b=renumber[b][keep],
    length=table[:, 0], kind=table[:, 1].astype(int), signals=table[:, 2], rise=table[:, 3], mid_lat=table[:, 4], mid_lon=table[:, 5],
)
print("final nodes", len(kept_nodes), "links", keep.sum(), "km by type", [round(table[table[:, 1] == k, 0].sum() / 1000) for k in range(5)])
