# Purpose: estimate the monthly cost of a room for every hexagon, with history since 2015, from open official data
# Inputs:  data/raw/ons_london_2024q1.xlsx, ons_london_2025q1.xlsx, ons_london_2026q1.xlsx (rents by postcode district)
#          data/raw/pipr.xlsx (ONS Price Index of Private Rents, monthly by borough)
#          data/raw/pp-2024.csv, pp-2025.csv, pp-2026.csv (HM Land Registry price paid)
#          data/raw/codepoint.zip (OS Code-Point Open)
# Outputs: data/intermediate/checkpoints/06_rents.json
# Method:  1. rent per bedroom in two and three bedroom homes, by postcode district
#          2. brought up to date with the borough rent index
#          3. spread inside each district with local flat prices, keeping the district average unchanged
#          4. turned into the price of a room with a small model checked on districts left out
#          5. moved from the average to the median, with quartiles for the box plot

from pathlib import Path
import io
import json
import math
import re
import zipfile
import numpy as np
import openpyxl
import polars as pl
from scipy.spatial import cKDTree

checkpoints = Path("data/intermediate/checkpoints")
grid = json.load(open(checkpoints / "05_grid.json"))

# 1. ONS district tables. The mean is used for levels, the quartiles for the range
district_parts = []
for year in (2024, 2025, 2026):
    book = openpyxl.load_workbook(f"data/raw/ons_london_{year}q1.xlsx", read_only=True)
    rows = list(book["3"].iter_rows(values_only=True))
    for row in rows[3:]:
        if row[0] is None:
            continue
        values = [v if isinstance(v, (int, float)) else None for v in row[2:7]]
        district_parts.append([year, str(row[0]).strip(), row[1], *map(lambda v: None if v is None else float(v), values)])
districts = pl.DataFrame(
    district_parts,
    schema=["year", "district", "size", "count", "mean", "low", "median", "high"],
    orient="row",
)
latest = districts.filter(pl.col("year") == 2026)
wide = (
    latest
    .filter(pl.col("size").is_in(["Room", "One Bedroom", "Two Bedrooms", "Three Bedrooms"]))
    .pivot(on="size", index="district", values=["mean", "count"])
    .with_columns(
        two_share=pl.col("mean_Two Bedrooms") / 2,
        three_share=pl.col("mean_Three Bedrooms") / 3,
    )
)
print("districts", wide.height, "with two bed", wide["two_share"].count(), "with three bed", wide["three_share"].count(), "with rooms", wide["mean_Room"].count())

# 2. Postcode units: position, district and borough
archive = zipfile.ZipFile("data/raw/codepoint.zip")
units = []
for name in archive.namelist():
    area = Path(name).stem
    if not re.fullmatch(r"(e|ec|n|nw|se|sw|w|wc|br|cr|ha|ig|tw|rm|en|kt|sm|da|ub)", area):
        continue
    unit_file = pl.read_csv(
        io.BytesIO(archive.read(name)),
        has_header=False,
        infer_schema_length=0,
        new_columns=["postcode", "quality", "easting", "northing", "country", "region", "health", "county", "borough", "ward"],
    )
    units.append(unit_file.select(
        pl.col("postcode").str.replace_all(" ", ""),
        pl.col("easting").cast(pl.Float64),
        pl.col("northing").cast(pl.Float64),
        pl.col("borough"),
    ))
units = pl.concat(units).filter(pl.col("easting") > 0)
import pyproj
transform = pyproj.Transformer.from_crs(27700, 4326, always_xy=True)
lon, lat = transform.transform(units["easting"].to_numpy(), units["northing"].to_numpy())
units = units.with_columns(
    lat=pl.Series(lat),
    lon=pl.Series(lon),
    district=pl.col("postcode").str.replace(r"\d[A-Z]{2}$", ""),
)
unit_tree = cKDTree(np.column_stack([units["lon"].to_numpy() * 69300, units["lat"].to_numpy() * 111320]))
grid_xy = np.array([(g["lon"] * 69300, g["lat"] * 111320) for g in grid])
nearest = unit_tree.query(grid_xy)[1]
# ONS uses whole districts such as SW1 and EC1, not SW1P
published = set(wide["district"])
def district_name(code):
    if code in published:
        return code
    return re.sub(r"[A-Z]$", "", code)
grid_district = [district_name(units["district"][int(i)]) for i in nearest]
grid_borough = [units["borough"][int(i)] for i in nearest]
print("hexagons without a published district:", sum(d not in published for d in grid_district))

# 3. Borough index: level and history
index = (
    pl.read_excel("data/raw/pipr.xlsx", sheet_name="Table 1", read_options={"header_row": 2})
    .select(
        month=pl.col("Time period").cast(pl.Date, strict=False),
        borough=pl.col("Area code"),
        name=pl.col("Area name"),
        index=pl.col("Index").cast(pl.Float64, strict=False),
    )
    .filter(pl.col("borough").is_in(sorted(set(grid_borough))))
    .drop_nulls()
    .sort("borough", "month")
)
last_month = index["month"].max()
print("index months", index["month"].min(), last_month, "boroughs", index["borough"].n_unique())
# City of London is not published, Westminster is the closest match
city = index.filter(pl.col("name") == "Westminster").with_columns(borough=pl.lit("E09000001"), name=pl.lit("City of London"))
index = pl.concat([index.filter(pl.col("borough") != "E09000001"), city])
series = {b: dict(zip(g["month"].to_list(), g["index"].to_list())) for (b,), g in index.group_by("borough")}
from datetime import date
base_months = [m for m in series["E09000033"] if date(2025, 4, 1) <= m <= date(2026, 3, 1)]
uprate = {b: s[last_month] / np.mean([s[m] for m in base_months]) for b, s in series.items()}
print("uprating", {k: round(v, 3) for k, v in list(uprate.items())[:4]})

# Forecast to August 2027. Two simple rules are compared on past data, nine months ahead
errors = {"no change": [], "last year repeated": [], "half of last year": []}
for s in series.values():
    months = sorted(s)
    for t in range(24, len(months) - 9, 3):
        now, ahead, before = s[months[t]], s[months[t + 9]], s[months[t - 12]]
        growth = now / before - 1
        errors["no change"].append(abs(now / ahead - 1))
        errors["last year repeated"].append(abs(now * (1 + growth) ** 0.75 / ahead - 1))
        errors["half of last year"].append(abs(now * (1 + growth / 2) ** 0.75 / ahead - 1))
backtest = {k: round(100 * float(np.mean(v)), 2) for k, v in errors.items()}
print("mean absolute percentage error, nine months ahead", backtest)

# 4. Local flat prices. Three years of sales, brought to a common year by the London median
price_columns = [
    "id", "price", "when", "postcode", "kind", "new", "tenure", "number", "flat", "street",
    "locality", "town", "district", "county", "category", "status",
]
prices = (
    pl.concat([
        pl.read_csv(f"data/raw/pp-{y}.csv", has_header=False, infer_schema_length=0, new_columns=price_columns)
        .select("price", "when", "postcode", "kind", "category")
        for y in (2024, 2025, 2026)
    ])
    .filter(pl.col("kind") == "F")
    .filter(pl.col("category") == "A")
    .with_columns(pl.col("price").cast(pl.Float64), year=pl.col("when").str.slice(0, 4), postcode=pl.col("postcode").str.replace_all(" ", ""))
    .join(units, on="postcode", how="inner")
    .filter(pl.col("lat").is_between(51.40, 51.63))
    .filter(pl.col("lon").is_between(-0.32, 0.08))
    .with_columns(price=pl.col("price") / pl.col("price").median().over("year") * 450000)
)
print("flat sales", prices.height)
sale_tree = cKDTree(np.column_stack([prices["lon"].to_numpy() * 69300, prices["lat"].to_numpy() * 111320]))
log_price = np.log(prices["price"].to_numpy())
local_median, local_sales = [], []
for near in sale_tree.query_ball_point(grid_xy, 450):
    local_median.append(np.median(log_price[near]) if near else np.nan)
    local_sales.append(len(near))
local_median, local_sales = np.array(local_median), np.array(local_sales)

# Elasticity of rent to price, across districts
frame = pl.DataFrame({"district": grid_district, "borough": grid_borough, "price": local_median, "sales": local_sales})
district_price = frame.filter(pl.col("sales") > 0).group_by("district").agg(pl.col("price").mean(), pl.len())
joined = wide.join(district_price, on="district").with_columns(share=(pl.col("two_share") + pl.col("three_share")) / 2).drop_nulls(["share", "price"])
x, y = joined["price"].to_numpy(), np.log(joined["share"].to_numpy())
elasticity = float(np.polyfit(x, y, 1)[0])
print("elasticity of rent to flat price", round(elasticity, 2), "correlation", round(float(np.corrcoef(x, y)[0, 1]), 2), "districts", joined.height)

# Districts with a missing table take the borough average of their neighbours
two = dict(zip(wide["district"], wide["two_share"]))
three = dict(zip(wide["district"], wide["three_share"]))
book = openpyxl.load_workbook("data/raw/ons_london_2026q1.xlsx", read_only=True)
borough_name = {b: n for b, n in index.select("borough", "name").unique().iter_rows()}
borough_table = {}
for row in book["2"].iter_rows(values_only=True):
    if row[0] and isinstance(row[3], (int, float)):
        borough_table[(str(row[0]).strip(), row[1])] = float(row[3])
low, high, filled = [], [], 0
for d, b in zip(grid_district, grid_borough):
    t2, t3 = two.get(d), three.get(d)
    name = borough_name.get(b, "")
    if t2 is None or t3 is None:
        filled += 1
        t2 = t2 or borough_table.get((name, "Two Bedrooms"), np.nan) / 2
        t3 = t3 or borough_table.get((name, "Three Bedrooms"), np.nan) / 3
    low.append(min(t2, t3))
    high.append(max(t2, t3))
print("hexagons filled with a borough value:", filled)
centre = (np.array(low) + np.array(high)) / 2

# Local tilt, shrunk towards zero where few flats were sold, and with mean one in each district
reliability = local_sales / (local_sales + 15)
tilt = np.zeros(len(grid))
for d in set(grid_district):
    inside = np.array([g == d for g in grid_district])
    known = inside & ~np.isnan(local_median)
    if known.sum() < 2:
        continue
    gap = local_median[known] - np.average(local_median[known], weights=local_sales[known] + 1)
    tilt[known] = elasticity * gap * reliability[known]
    tilt[known] -= np.log(np.mean(np.exp(tilt[known])))
tilt = np.clip(tilt, -0.2, 0.2)
factor = np.exp(tilt) * np.array([uprate.get(b, 1.02) for b in grid_borough])
per_bedroom = centre * factor

# 5. From rent per bedroom to the asking rent of a room in a shared home, bills included.
#    Three numbers are fitted (level, slope on rent per bedroom, distance to the centre) against the average
#    room rents by postcode district that SpareRoom publishes each quarter. Only the fitted model is kept,
#    their table is not republished. See data/DATA_SOURCES.md
benchmark = json.load(open("data/raw/spareroom_index_q3_2026.json"))
to_centre = np.hypot(grid_xy[:, 0] - (-0.1240 * 69300), grid_xy[:, 1] - 51.5080 * 111320) / 1000
frame = (
    pl.DataFrame({"code": grid_district, "share": per_bedroom, "km": to_centre})
    .with_columns(code=pl.col("code").str.replace(r"^([A-Z]+\d+)[A-Z]$", "$1"))
    .fill_nan(None)
    .drop_nulls()
    .group_by("code")
    .agg(pl.col("share").log().mean(), pl.col("km").add(1).log().mean(), hexagons=pl.len())
    .filter(pl.col("code").is_in(list(benchmark)))
    .sort("code")
)
target = np.log(np.array([benchmark[c] for c in frame["code"]], float))
design = np.column_stack([np.ones(frame.height), frame["share"].to_numpy(), frame["km"].to_numpy()])
coefficients = np.linalg.lstsq(design, target, rcond=None)[0]
# Leave one district out, so the error is for places the fit has not seen
left_out = []
for i in range(frame.height):
    others = np.arange(frame.height) != i
    left_out.append(design[i] @ np.linalg.lstsq(design[others], target[others], rcond=None)[0])
gap = np.exp(np.array(left_out)) - np.exp(target)
fit_check = {
    "districts": frame.height, "median_gap": float(np.median(np.abs(gap))), "mean_gap": float(np.abs(gap).mean()),
    "correlation": float(np.corrcoef(left_out, target)[0, 1]), "prime_gap": float(gap[np.exp(target) > 1250].mean()),
}
print("room model", coefficients.round(2), {k: round(v, 2) for k, v in fit_check.items()})
print([(c, round(np.exp(e)), round(np.exp(t))) for c, e, t in zip(frame["code"], left_out, target) if c in ("WC1", "WC2", "W1", "SW7", "SE1", "SE11", "SE17", "SE15", "E1", "N1", "N7", "NW1", "NW5", "EC1", "E2")])
estimate = np.exp(coefficients[0] + coefficients[1] * np.log(per_bedroom) + coefficients[2] * np.log(to_centre + 1))

# 6. From the average to the median, with the spread around it. ONS publishes quartiles for rented rooms in some
#    districts. Few rents stand behind each, so every district is pulled towards London as a whole.
#    Quartiles of two bedroom homes do not predict those of rooms in the same district, so they are not used
rooms = latest.filter(pl.col("size") == "Room").drop_nulls(["mean", "low", "median", "high", "count"])
shape = rooms.select(
    "district", "count",
    middle=(pl.col("median") / pl.col("mean")).log(),
    down=(pl.col("low") / pl.col("median")).log(),
    up=(pl.col("high") / pl.col("median")).log(),
)
london = {k: float(np.average(shape[k], weights=shape["count"])) for k in ("middle", "down", "up")}
local = {r["district"]: r for r in shape.iter_rows(named=True)}
print("districts with room quartiles", shape.height, "London shape", {k: round(v, 3) for k, v in london.items()})


def pulled(kind):
    values = []
    for d in grid_district:
        weight = local[d]["count"] / (local[d]["count"] + 100) if d in local else 0
        values.append(weight * (local[d][kind] if d in local else 0) + (1 - weight) * london[kind])
    return np.array(values)


median = estimate * np.exp(pulled("middle"))
quarter, three_quarters = median * np.exp(pulled("down")), median * np.exp(pulled("up"))
# The whiskers hold the middle 80%. ONS stops at the quartiles, so they follow from a log normal shape
stretch = 1.2816 / 0.6745
tenth, ninetieth = median * np.exp(pulled("down") * stretch), median * np.exp(pulled("up") * stretch)

# Yearly history for the borough of each hexagon, as a share of today, plus the two forecast rules
years = [date(y, 11, 1) for y in range(2015, 2026)] + [last_month]
history = {b: [round(s[m] / s[last_month], 3) for m in years] for b, s in series.items()}
months = sorted(series["E09000033"])
growth = {b: round(s[last_month] / s[months[months.index(last_month) - 12]] - 1, 4) for b, s in series.items()}
json.dump({
    **{
        name: [None if math.isnan(v) else int(round(v)) for v in values]
        for name, values in (("rent", median), ("average", estimate), ("p10", tenth), ("low", quarter), ("high", three_quarters), ("p90", ninetieth))
    },
    "sales": local_sales.tolist(), "district": grid_district, "borough": grid_borough,
    "names": borough_name, "history_years": [m.isoformat() for m in years], "history": history, "growth": growth,
    "backtest": backtest, "fit_check": fit_check, "elasticity": elasticity, "month": last_month.isoformat(),
}, open(checkpoints / "06_rents.json", "w"))
print("estimate quantiles", np.nanpercentile(median, [5, 25, 50, 75, 95]).round())
