# Purpose: the most amenities of each kind that any hexagon with homes reaches on foot, so nobody asks for more than exists
# Inputs:  site/data/cells.json (counts within 5, 10, 15 and 20 minutes on the walking network, from scripts 05 and 09)
# Outputs: site/data/cells.json, with a new "most" table: kind -> [most, area] for 5, 10, 15 and 20 minutes
#          data/processed/most_amenities.csv
# Run it after 09_presets.js and 11_scene_scores.py

from pathlib import Path
import json
import polars as pl

cells_file = Path("site/data/cells.json")
data = json.load(open(cells_file))
steps = data["steps"]
parks = data["parks"]

# Hexagons with few homes never enter the ranking, so they do not count here either
homes = [c for c in data["cells"] if not c.get("few")]

# Parks have their own list with minutes. A park is name, lat, lon, hectares, grade
park_kinds = {
    "green": lambda p: True,
    "park": lambda p: p[3] >= 2,
    "listed": lambda p: bool(p[4]),
}


def count(cell, kind, step):
    if kind in park_kinds:
        return sum(1 for number, minutes in cell["parks"] if minutes <= steps[step] and park_kinds[kind](parks[number]))
    return cell["n"][data["kinds"].index(kind)][step]


most, rows = {}, []
for kind in data["kinds"] + list(park_kinds):
    most[kind] = []
    for step, minutes in enumerate(steps):
        counts = [count(c, kind, step) for c in homes]
        top = max(counts)
        area = homes[counts.index(top)]["area"]
        most[kind].append([top, area])
        rows.append({"kind": kind, "minutes": minutes, "most": top, "area": area, "median": sorted(counts)[len(counts) // 2], "share_with_none": round(counts.count(0) / len(counts), 3)})

data["most"] = most
json.dump(data, open(cells_file, "w"), ensure_ascii=False, separators=(",", ":"))
table = pl.DataFrame(rows)
Path("data/processed").mkdir(exist_ok=True)
table.write_csv("data/processed/most_amenities.csv")
with pl.Config(tbl_rows=60):
    print(table.filter(pl.col("minutes") == 15).sort("most"))
