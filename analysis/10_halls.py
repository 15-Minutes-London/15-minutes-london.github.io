# Purpose: median weekly price of every university hall, for the Student housing layer
# Inputs:  analysis/halls.csv (prices copied by hand from each university's own pages in December 2026)
# Outputs: site/data/halls.json
# Method:  the rooms column holds what each university publishes, in one of three forms
#          "154x308 55x199"  beds and weekly price, median bed. A type with a price range counts at its middle
#          "249/278"         one price per room type, median of the types
#          "195.65-348.60"   lowest and highest price only. A median cannot be known, so it is the middle

from pathlib import Path
import json
import numpy as np
import polars as pl

halls = pl.read_csv("analysis/halls.csv", infer_schema_length=0).fill_null("")

rows = []
for hall in halls.iter_rows(named=True):
    prices, beds, how = [], [], None
    for item in hall["rooms"].split():
        if "x" in item:
            count, price = item.split("x")
            ends = [float(p) for p in price.split("-")]
            prices += [sum(ends) / len(ends)]
            beds += [int(count)]
            how = "beds"
        elif "/" in item:
            prices = [float(p) for p in item.split("/")]
            how = "types"
        elif "-" in item:
            prices = [float(p) for p in item.split("-")]
            how = "range"
        else:
            prices = [float(item)]
            how = "one"
    if not beds:
        beds = [1] * len(prices)
    each_bed = np.repeat(prices, beds)
    listed = [float(p) for i in hall["rooms"].split() for p in i.split("x")[-1].replace("/", "-").split("-")]
    week = float(np.median(each_bed)) if prices else None
    quarter, three_quarters = np.percentile(each_bed, [25, 75]) if how == "beds" else (None, None)
    rows.append({
        "name": hall["name"], "uni": hall["university"], "open": hall["campuses"].split(),
        "lat": float(hall["lat"]), "lon": float(hall["lon"]),
        "week": round(week) if week else None,
        "low": round(min(listed)) if prices else None, "high": round(max(listed)) if prices else None,
        "q1": round(quarter) if quarter else None, "q3": round(three_quarters) if three_quarters else None,
        "how": how, "beds": sum(beds) if how == "beds" else None,
        "catered": hall["catered"] == "yes", "near": hall["position_approximate"] == "yes",
        "year": hall["year"], "note": hall["note"], "only": "discounted rooms" in hall["note"] and "more rooms" not in hall["note"],
    })
json.dump(rows, open("site/data/halls.json", "w"), separators=(",", ":"), ensure_ascii=False)
print("halls", len(rows), "with a price", sum(r["week"] is not None for r in rows), "KB", round(Path("site/data/halls.json").stat().st_size / 1000))
print(pl.DataFrame(rows).filter(pl.col("week").is_not_null()).group_by("uni").agg(pl.len(), pl.col("week").mean().round(0)).sort("week"))
