# Purpose: download Santander Cycles trips and summarise observed ride times for every pair of docks
# Inputs:  public TfL files at cycling.data.tfl.gov.uk
# Outputs: data/intermediate/checkpoints/01_dock_pairs.parquet

from pathlib import Path
import io
import json
import urllib.request
import polars as pl

raw = Path("data/raw/hire")
raw.mkdir(parents=True, exist_ok=True)
checkpoint = Path("data/intermediate/checkpoints/01_dock_pairs.parquet")
base_url = "https://s3-eu-west-1.amazonaws.com/cycling.data.tfl.gov.uk/usage-stats/"

# Term time weeks, autumn 2025 and spring 2026
files = [
    "428JourneyDataExtract16Sep2025-30Sep2025",
    "429JourneyDataExtract01Oct2025-15Oct2025",
    "430JourneyDataExtract16Oct2025-31Oct2025",
    "431JourneyDataExtract01Nov2025-15Nov2025",
    "432JourneyDataExtract16Nov2025-30Nov2025",
    "436JourneyDataExtract16Jan2026-31Jan2026",
    "437JourneyDataExtract01Feb2026-14Feb2026",
    "439JourneyDataExtract01Mar2026-15Mar2026",
    "440JourneyDataExtract15Mar2026-31Mar2026",
    "442JourneyDataExtract16Apr2026-30Apr2026",
    "443JourneyDataExtract01May2026-16May2026",
]
trip_parts = []
for name in files:
    target = raw / f"{name}.csv"
    if not target.exists():
        urllib.request.urlretrieve(base_url + name + ".csv", target)
    part = (
        pl.read_csv(target, infer_schema_length=0)
        .select(
            origin=pl.col("Start station number").str.zfill(6),
            destination=pl.col("End station number").str.zfill(6),
            start=pl.col("Start date").str.to_datetime("%Y-%m-%d %H:%M", strict=False),
            model=pl.col("Bike model"),
            minutes=pl.col("Total duration (ms)").cast(pl.Float64) / 60000,
        )
    )
    trip_parts.append(part)

trips = (
    pl.concat(trip_parts)
    .filter(pl.col("start").dt.weekday() <= 5)
    .filter(pl.col("origin") != pl.col("destination"))
    .filter(pl.col("minutes").is_between(3, 90))
    .with_columns(hour=pl.col("start").dt.hour())
    .with_columns(
        period=pl.when(pl.col("hour").is_in([7, 8, 9, 16, 17, 18]))
        .then(pl.lit("peak"))
        .otherwise(pl.lit("offpeak"))
    )
)
print("weekday trips:", trips.height)

# The lower quartile and median are kept because leisure detours stretch the upper tail
dock_pairs = (
    trips
    .group_by("origin", "destination", "period", "model")
    .agg(
        trips=pl.len(),
        fast=pl.col("minutes").quantile(0.25),
        typical=pl.col("minutes").median(),
    )
    .filter(pl.col("trips") >= 8)
)
dock_pairs.write_parquet(checkpoint)
print(dock_pairs.group_by("period", "model").agg(pl.len(), pl.col("trips").sum()))

# Same pairs, both periods: the direct measure of the peak effect
both = (
    dock_pairs
    .pivot(on="period", index=["origin", "destination", "model"], values="typical")
    .drop_nulls()
    .with_columns(ratio=pl.col("peak") / pl.col("offpeak"))
)
print(both.group_by("model").agg(pl.len(), pl.col("ratio").median()))
