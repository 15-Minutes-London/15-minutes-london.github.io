# Purpose: hexagon grid of residential London, amenities on foot at 5, 10, 15 and 20 minutes, and a place name index
# Inputs:  data/raw/london.osm.pbf
# Outputs: data/intermediate/checkpoints/05_grid.json, 05_amenities.json, 05_places.json, 05_walk.pkl

from pathlib import Path
import collections
import json
import math
import pickle
import re
import numpy as np
import osmium
import polars as pl
import pyproj
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree
from shapely import contains_xy, prepare, wkb
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

checkpoints = Path("data/intermediate/checkpoints")
source = "data/raw/london.osm.pbf"
south, north, west, east = 51.405, 51.625, -0.315, 0.075
grid_south, grid_north, grid_west, grid_east = 51.425, 51.605, -0.285, 0.045
metres_lon, metres_lat = 69300, 111320
spacing = 330
smallest_count = 5
walk_metres_per_minute = 75
steps = [5, 10, 15, 20]
centre_lat, centre_lon = 51.5144, -0.1165

# Places where people go for lunch, for bubble tea or for something else than coffee
not_coffee = ["pret", "greggs", "bubble", "boba", "gong cha", "chatime", "internet", "cat caf", "mcdonald", "subway"]
# Coffee is what the place is for, not one line on a lunch menu. Coffee chains count
coffee_words = [
    "coffee", "roast", "espresso", "brew", "grind", "barista", "caffe", "starbucks", "costa", "nero", "gail's", "black sheep",
    "blank street", "harris + hoole", "esquires", "joe & the juice",
]


def categories(tags):
    """Every amenity type that a tagged place belongs to"""
    amenity, shop, leisure, tourism = tags.get("amenity"), tags.get("shop"), tags.get("leisure"), tags.get("tourism")
    sport = tags.get("sport", "")
    name = tags.get("name", "").lower()
    found = []
    name = name.replace("\u2019", "'")
    if amenity == "cafe" and name:
        found.append("cafe")
        if any(c in name for c in not_coffee):
            pass
        elif "coffee" in tags.get("cuisine", "") or any(w in name for w in coffee_words):
            found.append("coffee")
    if shop == "bakery":
        found.append("bakery")
    if shop == "books":
        found.append("books")
    if amenity == "restaurant":
        found.append("restaurant")
    if amenity in ("pub", "bar"):
        found.append("pub")
    if amenity == "cinema":
        found.append("cinema")
    if amenity in ("theatre", "music_venue", "arts_centre"):
        found.append("stage")
    if tourism in ("museum", "gallery"):
        found.append("museum")
    if amenity == "library":
        found.append("library")
    if shop == "supermarket":
        found.append("supermarket")
    if amenity == "marketplace":
        found.append("market")
    if "climbing" in sport and leisure == "sports_centre" and "clip" not in name:
        found.append("climbing")
    if leisure == "fitness_centre":
        found.append("gym")
    if leisure in ("sports_centre", "swimming_pool") and "swimming" in sport and tags.get("access") != "private":
        found.append("pool")
    if amenity == "pharmacy":
        found.append("pharmacy")
    if amenity == "doctors":
        found.append("doctor")
    if shop == "bicycle":
        found.append("bike")
    if shop in ("second_hand", "charity", "vintage"):
        found.append("vintage")
    if shop == "music" or shop == "records":
        found.append("records")
    return found


walkable = {
    "primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link", "trunk", "trunk_link",
    "unclassified", "residential", "living_street", "pedestrian", "footway", "path", "steps", "service", "cycleway", "track",
}
places, green_areas, names, areas, river = [], [], [], [], []
positions, links, homes = {}, [], []
factory = osmium.geom.WKBFactory()
keys = osmium.filter.KeyFilter("amenity", "shop", "leisure", "tourism", "sport", "highway", "place", "railway", "natural", "landuse")
for item in osmium.FileProcessor(source).with_areas(keys).with_filter(keys):
    tags = item.tags
    if item.is_node():
        lat, lon = item.location.lat, item.location.lon
        if not (south < lat < north and west < lon < east):
            continue
        for category in categories(tags):
            places.append((category, tags.get("name", ""), lat, lon))
        if tags.get("place") in ("suburb", "neighbourhood", "quarter", "town", "village") and tags.get("name"):
            areas.append((tags["name"], tags["place"], lat, lon))
        if tags.get("railway") == "station" and tags.get("name"):
            names.append((tags["name"] + " station", lat, lon))
    elif item.is_area():
        found = categories(tags)
        green = (
            tags.get("leisure") in ("park", "garden", "nature_reserve", "common")
            or tags.get("natural") == "heath"
            or tags.get("landuse") in ("recreation_ground", "cemetery", "village_green")
            or tags.get("place") == "square"
        )
        campus = tags.get("amenity") in ("university", "college", "hospital") and tags.get("name")
        thames = tags.get("natural") == "water" and tags.get("water") == "river"
        if not (found or green or campus or thames):
            continue
        try:
            shape = wkb.loads(factory.create_multipolygon(item), hex=True)
        except Exception:
            continue
        # The Thames has no name on its water areas. It is the only river with parts above 40 hectares
        if thames and shape.area * metres_lat * metres_lon > 400000:
            river.append(shape.buffer(0))
        point = shape.representative_point()
        if not (south < point.y < north and west < point.x < east):
            continue
        for category in found:
            places.append((category, tags.get("name", ""), point.y, point.x))
        if campus:
            names.append((tags["name"], point.y, point.x))
        hectares = shape.area * metres_lat * metres_lon / 10000
        if green and hectares > 0.1 and tags.get("access") not in ("private", "no") and tags.get("name"):
            # Cemeteries, squares and gardens only count when they are on the register of historic parks
            ordinary = tags.get("landuse") != "cemetery" and tags.get("place") != "square" and tags.get("leisure") != "garden"
            green_areas.append((tags["name"], hectares, shape, ordinary))
print("places", collections.Counter(p[0] for p in places), "green areas", len(green_areas))

# Parks: everything above 0.3 hectares, and the register of historic parks and gardens whatever the size.
# Each registered park takes the mapped outline with the same name, or else the one at its grid reference
to_degrees = pyproj.Transformer.from_crs(27700, 4326, always_xy=True)
plain_name = lambda n: re.sub(r"[^a-z]", "", re.sub(r"\b(the|and|cemetery|crematorium|park|gardens?|royal|grounds)\b", "", n.lower()))
register = pl.read_csv("analysis/listed_parks.csv").filter(pl.col("open_to_visitors") == "yes")
taken, parks, on_the_edge = set(), [], 0
for row in register.iter_rows(named=True):
    _, x, y = row["grid_reference"].split()
    lon, lat = to_degrees.transform(500000 + int(x), 100000 + int(y))
    if not (south < lat < north and west < lon < east):
        on_the_edge += 1
        continue
    spot = Point(lon, lat)
    near = [k for k, g in enumerate(green_areas) if g[2].distance(spot) < 0.006]
    same = [k for k in near if plain_name(green_areas[k][0]) == plain_name(row["name"])]
    around = [k for k in near if green_areas[k][2].buffer(0.0003).contains(spot)]
    chosen = same or sorted(around, key=lambda k: green_areas[k][1])[-1:]
    shape = unary_union([green_areas[k][2] for k in chosen]) if chosen else spot.buffer(0.0006)
    taken.update(chosen)
    parks.append((row["name"], shape.area * metres_lat * metres_lon / 10000, shape, row["grade"]))
    if not chosen:
        print("no outline in the map, a small circle is used:", row["name"])
listed_shapes = unary_union([p[2] for p in parks])
joined = {}
for k, (name, hectares, shape, ordinary) in enumerate(green_areas):
    # Parts of a registered park are not counted again
    if k in taken or not ordinary or hectares < 0.3 or shape.intersection(listed_shapes).area > 0.5 * shape.area:
        continue
    centre = shape.centroid
    key = next((q for q in joined if q[0] == name and math.hypot((q[1] - centre.x) * metres_lon, (q[2] - centre.y) * metres_lat) < 600), (name, centre.x, centre.y))
    joined[key] = unary_union([joined[key], shape]) if key in joined else shape
parks += [(key[0], shape.area * metres_lat * metres_lon / 10000, shape, "") for key, shape in joined.items()]
print("parks", len(parks), "on the register", sum(p[3] != "" for p in parks), "outside the map", on_the_edge, "over two hectares", sum(p[1] > 2 for p in parks))

streets = collections.defaultdict(list)
for item in osmium.FileProcessor(source, osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(osmium.filter.KeyFilter("highway")):
    if not item.is_way():
        continue
    tags = item.tags
    road = tags.get("highway")
    if road not in walkable or tags.get("foot") == "no":
        continue
    if tags.get("access") in ("private", "no") and tags.get("foot") not in ("yes", "designated", "permissive"):
        continue
    previous = None
    for node in item.nodes:
        if not node.location.valid() or not (south < node.location.lat < north and west < node.location.lon < east):
            previous = None
            continue
        positions[node.ref] = (node.location.lat, node.location.lon)
        if road in ("residential", "living_street"):
            homes.append((node.location.lat, node.location.lon))
        if tags.get("name") and road not in ("service", "footway", "path", "steps"):
            streets[tags["name"]].append((node.location.lat, node.location.lon))
        if previous is not None and previous != node.ref:
            links.append((previous, node.ref))
        previous = node.ref

# Walking graph, largest connected part only
index = {node: i for i, node in enumerate(positions)}
xy = np.array([(lon * metres_lon, lat * metres_lat) for lat, lon in positions.values()])
a = np.array([index[i] for i, j in links])
b = np.array([index[j] for i, j in links])
graph = coo_matrix((np.hypot(*(xy[a] - xy[b]).T) + 0.01, (a, b)), shape=(len(xy),) * 2).tocsr()
graph = graph.maximum(graph.T)
label = connected_components(graph, directed=False)[1]
connected = np.where(label == np.bincount(label).argmax())[0]
tree = cKDTree(xy[connected])
snap = lambda lat, lon: connected[tree.query(np.column_stack([np.asarray(lon) * metres_lon, np.asarray(lat) * metres_lat]))[1]]

# Hexagons, each measured from one real street point
rows = collections.defaultdict(list)
half = spacing * math.sqrt(3) / 2
for lat, lon in homes:
    if not (grid_south < lat < grid_north and grid_west < lon < grid_east):
        continue
    x, y = (lon - centre_lon) * metres_lon, (lat - centre_lat) * metres_lat
    guess = round(y / half)
    options = []
    for j in (guess - 1, guess, guess + 1):
        i = round(x / spacing - (j % 2) / 2)
        cx, cy = (i + (j % 2) / 2) * spacing, j * half
        options.append(((x - cx) ** 2 + (y - cy) ** 2, i, j, cx, cy))
    rows[min(options)[1:]].append((x, y, lat, lon))

# Every hexagon of the map is kept. Parks, offices and campuses have few residential streets, so they are marked
for j in range(math.floor((grid_south - centre_lat) * metres_lat / half), math.ceil((grid_north - centre_lat) * metres_lat / half) + 1):
    for i in range(math.floor((grid_west - centre_lon) * metres_lon / spacing) - 1, math.ceil((grid_east - centre_lon) * metres_lon / spacing) + 1):
        cx, cy = (i + (j % 2) / 2) * spacing, j * half
        if grid_south < centre_lat + cy / metres_lat < grid_north and grid_west < centre_lon + cx / metres_lon < grid_east:
            rows.setdefault((i, j, cx, cy), [])
local_xy = np.column_stack([xy[connected][:, 0] - centre_lon * metres_lon, xy[connected][:, 1] - centre_lat * metres_lat])
local_tree = cKDTree(local_xy)

# A hexagon that the Thames crosses is cut along the river, and each bank becomes its own piece
river_shape = unary_union(river)
river_rings = [
    Polygon(
        [((x - centre_lon) * metres_lon, (y - centre_lat) * metres_lat) for x, y in p.exterior.coords],
        [[((x - centre_lon) * metres_lon, (y - centre_lat) * metres_lat) for x, y in h.coords] for h in p.interiors],
    )
    for p in getattr(river_shape, "geoms", [river_shape])
]
river_metres = unary_union(river_rings).simplify(8).buffer(0)
prepare(river_metres)
pieces = []
for (i, j, cx, cy), points in rows.items():
    corner = spacing / math.sqrt(3)
    outline = Polygon([(cx + corner * math.cos(math.radians(60 * k + 30)), cy + corner * math.sin(math.radians(60 * k + 30))) for k in range(6)])
    if not river_metres.intersects(outline):
        pieces.append((f"{i}_{j}", cx, cy, None, points))
        continue
    dry = outline.difference(river_metres)
    for number, part in enumerate(sorted(getattr(dry, "geoms", [dry]), key=lambda g: -g.area)):
        inside = [p for p in points if contains_xy(part.buffer(3), p[0], p[1])]
        if part.area > 800:
            pieces.append((f"{i}_{j}_{number}", cx, cy, part, inside))

area_list = [n for n in areas if n[1] in ("suburb", "neighbourhood", "quarter", "town", "village") and "Estate" not in n[0]]
rename = {"The Borough": "Borough", "Lambeth": "Lambeth North", "Bermondsey Spa": "Bermondsey Spa"}
grid = []
for name, cx, cy, part, points in pieces:
    # A piece cut by the river is smaller, so fewer street points are asked of it
    share = 1 if part is None else part.area / (spacing ** 2 * math.sqrt(3) / 2)
    few_homes = len(points) < max(2, smallest_count * share)
    if len(points) < 2:
        # No homes here, so take the walkable point closest to the middle, on the same bank
        middle = (cx, cy) if part is None else (part.representative_point().x, part.representative_point().y)
        around = local_xy[local_tree.query(middle, k=200)[1]]
        same_bank = [p for p in around if part is None or contains_xy(part.buffer(5), p[0], p[1])] or [around[0]]
        x, y = same_bank[0]
        points = [(x, y, centre_lat + y / metres_lat, centre_lon + x / metres_lon)]
    mean_x = sum(p[0] for p in points) / len(points)
    mean_y = sum(p[1] for p in points) / len(points)
    lat, lon = min(points, key=lambda p: math.hypot(p[0] - mean_x, p[1] - mean_y))[2:]
    nearest = min(area_list, key=lambda n: math.hypot((n[2] - lat) * metres_lat, (n[3] - lon) * metres_lon) * (0.8 if n[1] in ("suburb", "town") else 1))
    row = {
        "id": name, "cx": round(centre_lon + cx / metres_lon, 5), "cy": round(centre_lat + cy / metres_lat, 5),
        "lat": round(lat, 5), "lon": round(lon, 5), "area": rename.get(nearest[0], nearest[0]),
    }
    if few_homes:
        row["few"] = 1
    if part is not None:
        row["outline"] = [[round(centre_lon + x / metres_lon, 5), round(centre_lat + y / metres_lat, 5)] for x, y in part.simplify(6).exterior.coords[:-1]]
    grid.append(row)
print("river", round(river_metres.area / 1e6, 1), "km2, pieces beside it", sum("outline" in g for g in grid), "with few homes", sum("few" in g for g in grid))
print("hexagons", len(grid), "areas", len({g["area"] for g in grid}))

# The same place is sometimes mapped twice, as a point and as a building
unique, seen = [], collections.defaultdict(list)
for category, name, lat, lon in places:
    key = (category, name)
    if any(abs(lat - y) * metres_lat < 60 and abs(lon - x) * metres_lon < 60 for y, x in seen[key]):
        continue
    seen[key].append((lat, lon))
    unique.append((category, name, round(lat, 5), round(lon, 5)))
kinds = sorted({p[0] for p in unique})
place_node = snap([p[2] for p in unique], [p[3] for p in unique])
place_kind = np.array([kinds.index(p[0]) for p in unique])

# Parks are reached at any walkable point inside them or on their edge
full_tree = cKDTree(xy)
park_nodes = []
for name, hectares, shape, grade in parks:
    shape = shape.buffer(0.0003)
    x0, y0, x1, y1 = shape.bounds
    radius = math.hypot((x1 - x0) * metres_lon, (y1 - y0) * metres_lat) / 2
    near = np.array(full_tree.query_ball_point([(x0 + x1) / 2 * metres_lon, (y0 + y1) / 2 * metres_lat], radius), int)
    if len(near):
        prepare(shape)
        near = near[contains_xy(shape, xy[near, 0] / metres_lon, xy[near, 1] / metres_lat)]
    park_nodes.append(near)

counts, best_parks = [], []
park_list = [[n, round(g.representative_point().y, 5), round(g.representative_point().x, 5), round(h, 1), grade] for n, h, g, grade in parks]
limit = steps[-1] * walk_metres_per_minute
grid_nodes = snap([g["lat"] for g in grid], [g["lon"] for g in grid])
for origin in grid_nodes:
    distance = dijkstra(graph, indices=origin, limit=limit)
    reach = distance[place_node]
    row = []
    for k in range(len(kinds)):
        d = reach[place_kind == k]
        row.append([int((d <= s * walk_metres_per_minute).sum()) for s in steps])
    walks = [distance[n].min() if len(n) else np.inf for n in park_nodes]
    counts.append(row)
    # Every park within twenty minutes, nearest first: its number in the list and the minutes on foot
    best_parks.append(sorted(([k, max(1, math.ceil(w / walk_metres_per_minute))] for k, w in enumerate(walks) if w <= limit), key=lambda p: p[1]))
json.dump({"kinds": kinds, "steps": steps, "counts": counts, "parks": best_parks, "park_list": park_list}, open(checkpoints / "05_amenities.json", "w"))
json.dump(grid, open(checkpoints / "05_grid.json", "w"))

# Name index for the search box: streets split into separate places when the same name repeats
index_rows = [(n, round(lat, 5), round(lon, 5)) for n, lat, lon in names]
index_rows += [(n, round(lat, 5), round(lon, 5)) for n, kind, lat, lon in area_list]
area_tree = cKDTree([[n[3] * metres_lon, n[2] * metres_lat] for n in area_list])
for name, points in streets.items():
    points = np.array(points)
    metres = np.column_stack([points[:, 1] * metres_lon, points[:, 0] * metres_lat])
    left = np.ones(len(points), bool)
    while left.any():
        seed = metres[left][0]
        group = left & (np.hypot(*(metres - seed).T) < 1500)
        middle = metres[group].mean(axis=0)
        pick = np.where(group)[0][np.hypot(*(metres[group] - middle).T).argmin()]
        where = area_list[area_tree.query(metres[pick])[1]][0]
        index_rows.append((f"{name}, {where}", round(float(points[pick, 0]), 5), round(float(points[pick, 1]), 5)))
        left &= ~group
json.dump({"index": index_rows, "places": unique}, open(checkpoints / "05_places.json", "w"))
pickle.dump({"parks": [(n, h, wkb.dumps(g)) for n, h, g, _ in parks]}, open(checkpoints / "05_parks.pkl", "wb"))
pickle.dump({"graph": graph, "xy": xy, "connected": connected}, open(checkpoints / "05_walk.pkl", "wb"))
print("search index", len(index_rows))
