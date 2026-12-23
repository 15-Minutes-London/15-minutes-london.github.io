# Purpose: turn the national bus and tube timetable (GTFS, London) into frequency based route patterns
# Inputs:  data/intermediate/gtfs/*.txt (unzipped from data/raw/london_gtfs.zip)
# Outputs: data/intermediate/checkpoints/02_patterns.parquet, 02_stops.parquet
# Service day: Tuesday 19 January 2027, a normal term time weekday

from pathlib import Path
import polars as pl

gtfs = Path("data/intermediate/gtfs")
checkpoints = Path("data/intermediate/checkpoints")
rerun_heavy = False
service_day = "20270119"
south, north, west, east = 51.38, 51.66, -0.40, 0.16

# Services that run on the chosen day, after the calendar exceptions
calendar = pl.read_csv(gtfs / "calendar.txt", infer_schema_length=0)
exceptions = (
    pl.read_csv(gtfs / "calendar_dates.txt", infer_schema_length=0)
    .filter(pl.col("date") == service_day)
)
added = exceptions.filter(pl.col("exception_type") == "1").select("service_id")
removed = exceptions.filter(pl.col("exception_type") == "2").select("service_id")
active = (
    calendar
    .filter(pl.col("tuesday") == "1")
    .filter(pl.col("start_date") <= service_day)
    .filter(pl.col("end_date") >= service_day)
    .select("service_id")
)
active = pl.concat([active, added]).unique().join(removed, on="service_id", how="anti")

# Keep urban services: tram, tube, DLR and bus. Coaches, boats and the cable car are left out
agency = pl.read_csv(gtfs / "agency.txt", infer_schema_length=0).select("agency_id", "agency_name")
routes = (
    pl.read_csv(gtfs / "routes.txt", infer_schema_length=0)
    .filter(pl.col("route_type").is_in(["0", "1", "2", "3"]))
    .join(agency, on="agency_id", how="left")
    .filter(pl.col("agency_name") != "Replacement Service")
    .select("route_id", "route_short_name", "route_type", "agency_name")
)
trips = (
    pl.read_csv(gtfs / "trips.txt", infer_schema_length=0)
    .join(active, on="service_id", how="semi")
    .join(routes, on="route_id", how="inner")
    .select("trip_id", "route_short_name", "route_type", "direction_id", "agency_name")
)
print("trips on the day:", trips.height)

stops = (
    pl.read_csv(gtfs / "stops.txt", infer_schema_length=0)
    .with_columns(pl.col("stop_lat").cast(pl.Float64), pl.col("stop_lon").cast(pl.Float64))
    .filter(pl.col("stop_lat").is_between(south, north))
    .filter(pl.col("stop_lon").is_between(west, east))
    .select("stop_id", "stop_name", "stop_lat", "stop_lon")
)

# Heavy step: 1.5 GB of stop times
checkpoint = checkpoints / "02_stop_times.parquet"
if rerun_heavy or not checkpoint.exists():
    (
        pl.scan_csv(gtfs / "stop_times.txt", infer_schema_length=0)
        .select("trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence")
        .join(trips.lazy().select("trip_id"), on="trip_id", how="semi")
        .join(stops.lazy().select("stop_id"), on="stop_id", how="semi")
        .with_columns(pl.col("stop_sequence").cast(pl.Int32))
        .with_columns(
            minute=pl.col("departure_time").str.slice(0, 2).cast(pl.Int32) * 60
            + pl.col("departure_time").str.slice(3, 2).cast(pl.Int32)
            + pl.col("departure_time").str.slice(6, 2).cast(pl.Int32) / 60
        )
        .select("trip_id", "stop_id", "stop_sequence", "minute")
        .collect(engine="streaming")
        .write_parquet(checkpoint)
    )
stop_times = pl.read_parquet(checkpoint).sort("trip_id", "stop_sequence")
print("stop times:", stop_times.height)

# One row per trip, with its ordered stops and minutes since the first stop
trip_patterns = (
    stop_times
    .group_by("trip_id", maintain_order=True)
    .agg(
        stop_list=pl.col("stop_id"),
        elapsed=pl.col("minute") - pl.col("minute").first(),
        middle=pl.col("minute").mean(),
    )
    .filter(pl.col("stop_list").list.len() >= 2)
    .join(trips, on="trip_id", how="inner")
    .with_columns(pattern=pl.col("stop_list").list.join("|"))
    # Trips are placed in a period by the middle of their run
    .with_columns(
        period=pl.when(pl.col("middle").is_between(450, 570)).then(pl.lit("peak"))
        .when(pl.col("middle").is_between(660, 840)).then(pl.lit("offpeak"))
        .otherwise(None)
    )
    .filter(pl.col("period").is_not_null())
)
hours = pl.DataFrame({"period": ["peak", "offpeak"], "hours": [2.0, 3.0]})
patterns = (
    trip_patterns
    .explode("stop_list", "elapsed")
    .with_columns(position=pl.int_range(pl.len()).over("trip_id"))
    .group_by("route_short_name", "route_type", "direction_id", "pattern", "period", "position")
    .agg(
        stop_id=pl.col("stop_list").first(),
        elapsed=pl.col("elapsed").median(),
        trips=pl.len(),
    )
    .join(hours, on="period")
    .with_columns(per_hour=pl.col("trips") / pl.col("hours"))
    .drop("trips", "hours")
    .sort("route_short_name", "direction_id", "pattern", "period", "position")
)
patterns.write_parquet(checkpoints / "02_patterns.parquet")
stops.write_parquet(checkpoints / "02_stops.parquet")

summary = (
    patterns
    .filter(pl.col("position") == 0)
    .group_by("period", "route_type")
    .agg(patterns=pl.len(), routes=pl.col("route_short_name").n_unique(), per_hour=pl.col("per_hour").sum())
)
print(summary)
print(
    patterns
    .filter(pl.col("position") == 0)
    .filter(pl.col("route_short_name").is_in(["172", "68", "59", "Northern", "Victoria", "Central"]))
    .group_by("route_short_name", "period", "direction_id")
    .agg(pl.col("per_hour").sum(), pl.len())
    .sort("route_short_name")
)
