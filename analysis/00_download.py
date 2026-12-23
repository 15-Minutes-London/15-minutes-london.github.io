# Purpose: download every raw source and query the TfL planner for train timings between stations
# Inputs:  public URLs, no API key needed
# Outputs: data/raw/*, data/intermediate/gtfs/*, data/raw/rail_queries.json
# The TfL queries stay under the public limit of 50 a minute, so the first run takes about 15 minutes

from pathlib import Path
import hashlib
import json
import subprocess
import time
import zipfile

raw = Path("data/raw")
cache = raw / "tfl"
cache.mkdir(parents=True, exist_ok=True)
ons = "https://www.ons.gov.uk/file?uri=/economy/inflationandpriceindices"
sources = {
    "london.osm.pbf": "https://download.bbbike.org/osm/bbbike/London/London.osm.pbf",
    "london_gtfs.zip": "https://data.bus-data.dft.gov.uk/timetable/download/gtfs-file/london/",
    "pp-2024.csv": "https://price-paid-data.publicdata.landregistry.gov.uk/pp-2024.csv",
    "pp-2025.csv": "https://price-paid-data.publicdata.landregistry.gov.uk/pp-2025.csv",
    "pp-2026.csv": "https://price-paid-data.publicdata.landregistry.gov.uk/pp-2026.csv",
    "codepoint.zip": "https://api.os.uk/downloads/v1/products/CodePointOpen/downloads?area=GB&format=CSV&redirect",
    "ons_london_2024q1.xlsx": f"{ons}/adhocs/2052privaterentalmarketinlondonapril2023tomarch2024/londonrentalstatsaccessibleq12024.xlsx",
    "ons_london_2025q1.xlsx": f"{ons}/adhocs/2759privaterentalmarketinlondonapril2024tomarch2025/londonrentalstatsaccessibleq12025.xlsx",
    "ons_london_2026q1.xlsx": f"{ons}/adhocs/3389privaterentalmarketinlondonapril2025tomarch2026/londonrentalstatsaccessibleq12026.xlsx",
    "pipr.xlsx": f"{ons}/datasets/priceindexofprivaterentsukmonthlypricestatistics/16december2026/priceindexofprivaterentsukmonthlypricestatistics.xlsx",
}
for name, url in sources.items():
    if not (raw / name).exists():
        subprocess.run(["curl", "-sL", "--fail", "-o", str(raw / name), url], check=True)
gtfs = Path("data/intermediate/gtfs")
if not (gtfs / "stop_times.txt").exists():
    zipfile.ZipFile(raw / "london_gtfs.zip").extractall(gtfs)


def tfl(path):
    """One TfL request, saved on disk so it is never repeated"""
    saved = cache / (hashlib.md5(path.encode()).hexdigest() + ".json")
    if saved.exists():
        return json.load(open(saved))
    for attempt in range(4):
        time.sleep(1.27)
        reply = subprocess.run(["curl", "-s", "-m", "60", "-w", "\n%{http_code}", "https://api.tfl.gov.uk" + path], capture_output=True, text=True)
        body, code = reply.stdout.rsplit("\n", 1)
        if code == "200":
            saved.write_text(body)
            return json.loads(body)
        if code in ("404", "300"):
            return {}
        time.sleep(20)
    return {}


# Trains that are missing from the national timetable file
operators = [
    "liberty", "lioness", "mildmay", "suffragette", "weaver", "windrush", "elizabeth", "c2c", "chiltern-railways",
    "greater-anglia", "great-northern", "great-western-railway", "southeastern", "southern", "south-western-railway",
    "thameslink", "west-midlands-trains",
]
stations, routes = {}, []
for line in operators:
    for direction in ("inbound", "outbound"):
        sequence = tfl(f"/Line/{line}/Route/Sequence/{direction}?serviceTypes=Regular")
        for branch in sequence.get("stopPointSequences", []):
            for stop in branch["stopPoint"]:
                stations[stop["id"]] = (stop["name"], stop["lat"], stop["lon"])
                stations[stop.get("stationId") or stop["id"]] = stations[stop["id"]]
        for stop in sequence.get("stations", []):
            stations[stop["id"]] = (stop["name"], stop["lat"], stop["lon"])
        found = set()
        for route in sequence.get("orderedLineRoutes", []):
            run = []
            for stop in route["naptanIds"] + [None]:
                if stop in stations and 51.38 < stations[stop][1] < 51.66 and -0.40 < stations[stop][2] < 0.16:
                    run.append(stop)
                    continue
                if len(run) > 1:
                    found.add(tuple(run))
                run = []
        # A route inside a longer one adds nothing
        longest = [r for r in found if not any(r != o and "|".join(r) in "|".join(o) for o in found)]
        routes.append([line, direction, [list(r) for r in sorted(longest)]])

pairs = sorted({tuple(sorted(p)) for _, _, group in routes for r in group for p in zip(r, r[1:])})
journeys = {}
for a, b in pairs:
    answer = tfl(f"/Journey/JourneyResults/{a}/to/{b}?date=20270119&time=0800&timeIs=Departing&mode=national-rail,overground,elizabeth-line")
    direct = []
    for journey in answer.get("journeys", []):
        rides = [leg for leg in journey["legs"] if leg["mode"]["id"] != "walking"]
        if len(rides) == 1:
            start = journey["startDateTime"]
            direct.append([int(start[11:13]) * 60 + int(start[14:16]), journey["duration"]])
    journeys[f"{a}|{b}"] = direct
used = {s for _, _, group in routes for r in group for s in r}
json.dump({"stations": {s: stations[s] for s in used}, "routes": routes, "journeys": journeys}, open(raw / "rail_queries.json", "w"))
print("station pairs", len(pairs), "stations", len(used))
