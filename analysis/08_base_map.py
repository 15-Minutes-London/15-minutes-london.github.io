# Purpose: light base map and search index for the page
# Inputs:  data/raw/london.osm.pbf, 05_parks.pkl, 05_places.json, data/raw/codepoint.zip
# Outputs: site/data/base.json, rail.json, places.json

from pathlib import Path
import collections
import io
import json
import pickle
import re
import zipfile
import osmium
import polars as pl
import pyproj
from osmium.filter import KeyFilter
from shapely import wkb
from shapely.geometry import LineString, box
from shapely.ops import linemerge, unary_union

checkpoints = Path("data/intermediate/checkpoints")
frame = box(-0.315, 51.41, 0.075, 51.62)
square_metres = 111320 * 69300
source = "data/raw/london.osm.pbf"

main_types = {"motorway", "trunk", "primary"}
soft_green = {"cemetery", "allotments", "grass", "meadow", "forest", "village_green"}
rail_networks = ("London Underground", "London Overground", "Elizabeth", "Docklands", "Tramlink", "London Trams")

# Coloured rail lines come from route relations, so their member tracks are listed first
line_of = collections.defaultdict(set)
line_colours = {
    "Bakerloo": "#b26300", "Central": "#dc241f", "Circle": "#ffc80a", "District": "#007d32", "Hammersmith & City": "#f589a6",
    "Jubilee": "#838d93", "Metropolitan": "#9b0058", "Northern": "#1d1d1b", "Piccadilly": "#0019a8", "Victoria": "#0098d8",
    "Waterloo & City": "#76d0bd", "Elizabeth": "#60399e", "DLR": "#00afad", "Tram": "#5fb526", "Liberty": "#5d6061",
    "Lioness": "#faa61a", "Mildmay": "#0077ad", "Suffragette": "#5bbd72", "Weaver": "#823a62", "Windrush": "#ed1b00",
}
for item in osmium.FileProcessor(source, osmium.osm.RELATION).with_filter(KeyFilter("route")):
    tags = item.tags
    if tags.get("route") not in ("subway", "light_rail", "tram", "train"):
        continue
    network = tags.get("network", "") + tags.get("name", "")
    if not any(n in network for n in rail_networks):
        continue
    label = tags.get("ref", "") + " " + tags.get("name", "")
    line = next((n for n in line_colours if n.split(" ")[0] in label), None)
    if tags.get("route") == "light_rail" and "Docklands" in network:
        line = "DLR"
    if tags.get("route") == "tram":
        line = "Tram"
    if line is None:
        continue
    for member in item.members:
        if member.type == "w" and member.role in ("", "forward", "backward"):
            line_of[member.ref].add(line)
print("rail lines", sorted({l for v in line_of.values() for l in v}))

water, green, roads = [], [], {"main": [], "minor": []}
rail, canals, stations = collections.defaultdict(list), [], {}
factory = osmium.geom.WKBFactory()
keys = KeyFilter("natural", "landuse", "leisure", "highway", "railway", "waterway")
for item in osmium.FileProcessor(source).with_locations().with_areas(keys).with_filter(keys):
    tags = item.tags
    if item.is_node():
        inside = 51.41 < item.location.lat < 51.62 and -0.315 < item.location.lon < 0.075
        if tags.get("railway") == "station" and tags.get("name") and inside and tags.get("usage") != "tourism":
            stations.setdefault(tags["name"], []).append((item.location.lon, item.location.lat))
    elif item.is_area():
        is_water = tags.get("natural") == "water"
        is_green = tags.get("landuse") in soft_green or tags.get("natural") in ("wood", "heath", "scrub") or tags.get("leisure") in ("park", "nature_reserve", "golf_course", "common", "garden")
        if not (is_water or is_green):
            continue
        try:
            shape = wkb.loads(factory.create_multipolygon(item), hex=True)
        except Exception:
            continue
        size = shape.area * square_metres
        if is_water and size > 8000:
            water.append(shape.buffer(0))
        elif is_green and size > 8000:
            green.append(shape.buffer(0))
    elif item.is_way():
        points = [(n.location.lon, n.location.lat) for n in item.nodes if n.location.valid()]
        if len(points) < 2:
            continue
        road = tags.get("highway")
        if road in main_types:
            roads["main"].append(LineString(points))
        elif road == "secondary":
            roads["minor"].append(LineString(points))
        if tags.get("waterway") == "canal":
            canals.append(LineString(points))
        for line in line_of.get(item.id, ()):
            rail[line].append(LineString(points))


def outline(points):
    return [[round(x, 4), round(y, 4)] for x, y in points]


def polygons(shape, smallest):
    return [p for p in getattr(shape, "geoms", [shape]) if p.geom_type == "Polygon" and p.area * square_metres > smallest]


def joined(lines, tolerance, shortest):
    # Rail lines far outside the frame leave nothing to draw
    clipped = unary_union(lines).intersection(frame) if lines else LineString()
    if clipped.is_empty:
        return []
    merged = clipped if clipped.geom_type == "LineString" else linemerge([g for g in clipped.geoms if g.geom_type == "LineString"])
    merged = merged.simplify(tolerance)
    return [l for l in getattr(merged, "geoms", [merged]) if l.length > shortest]


water_shape = unary_union(water).intersection(frame).simplify(0.00015)
green_shape = unary_union(green).buffer(0.0001).buffer(-0.0001).intersection(frame).simplify(0.0002)
all_parks = pickle.load(open(checkpoints / "05_parks.pkl", "rb"))["parks"]
large_parks = [(n, h, wkb.loads(b)) for n, h, b in all_parks if h > 25]
result = {
    "water": [outline(p.exterior.coords) for p in polygons(water_shape, 10000)],
    "holes": [outline(h.coords) for p in polygons(water_shape, 10000) for h in p.interiors],
    "green": [outline(p.exterior.coords) for p in polygons(green_shape, 12000)],
    "canals": [outline(l.coords) for l in joined(canals, 0.0001, 0.002)],
    "roads": {k: [outline(l.coords) for l in joined(roads[k], 0.0002, 0.0012)] for k in ("main", "minor")},
    "park_names": [[n, round(g.representative_point().x, 4), round(g.representative_point().y, 4), round(h)] for n, h, g in large_parks],
}
json.dump(result, open("site/data/base.json", "w"), separators=(",", ":"), ensure_ascii=False)

# Rail is only loaded when someone switches to that map
# Overground lines without a complete route in the map extract are drawn from station to station
queries = json.load(open("data/raw/rail_queries.json"))
for line, direction, routes in queries["routes"]:
    title = line.title()
    if title in ("Liberty", "Mildmay", "Suffragette", "Weaver", "Windrush") and direction == "inbound" and not joined(rail.get(title, []), 0.0001, 0.0005):
        rail[title] = [LineString([(queries["stations"][s][2], queries["stations"][s][1]) for s in r]) for r in routes]
station_rows = [[n, round(sum(p[0] for p in v) / len(v), 4), round(sum(p[1] for p in v) / len(v), 4)] for n, v in stations.items()]
json.dump({
    "lines": [[line, line_colours[line], [outline(l.coords) for l in joined(parts, 0.0001, 0.0005)]] for line, parts in rail.items()],
    "stations": station_rows,
}, open("site/data/rail.json", "w"), separators=(",", ":"), ensure_ascii=False)
# Postcode sectors (SE15 6) let the search work even without the online postcode lookup
transform = pyproj.Transformer.from_crs(27700, 4326, always_xy=True)
archive = zipfile.ZipFile("data/raw/codepoint.zip")
columns = ["postcode", "quality", "easting", "northing", "country", "region", "health", "county", "borough", "ward"]
sectors = collections.defaultdict(list)
for name in archive.namelist():
    if re.fullmatch(r"(e|ec|n|nw|se|sw|w|wc|br|cr|ha|ig|tw|en|kt)", Path(name).stem):
        units = pl.read_csv(io.BytesIO(archive.read(name)), has_header=False, infer_schema_length=0, new_columns=columns)
        for code, x, y in units.select("postcode", "easting", "northing").iter_rows():
            code = code.replace(" ", "")
            if float(x) > 0:
                sectors[code[:-3] + " " + code[-3]].append((float(x), float(y)))
sector_rows = {}
for code, points in sectors.items():
    lon, lat = transform.transform(sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points))
    if frame.contains(__import__("shapely").Point(lon, lat)):
        sector_rows[code] = [round(lat, 4), round(lon, 4)]

places = json.load(open(checkpoints / "05_places.json"))
kinds = json.load(open(checkpoints / "05_amenities.json"))["kinds"]
json.dump({
    "index": [[n, round(a, 4), round(b, 4)] for n, a, b in places["index"]],
    "places": [[kinds.index(k), n, round(a, 5), round(b, 5)] for k, n, a, b in places["places"]],
    "sectors": sector_rows,
}, open("site/data/places.json", "w"), separators=(",", ":"), ensure_ascii=False)
for f in ("base", "rail", "places"):
    print(f, round(Path(f"site/data/{f}.json").stat().st_size / 1e6, 2), "MB")
