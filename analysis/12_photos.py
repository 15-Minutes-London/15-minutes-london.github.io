# Purpose: find a freely licensed photo for places on the map, with its author and licence
# Inputs:  data/raw/london.osm.pbf, site/data/places.json, Wikidata and Wikimedia Commons (online)
# Outputs: data/intermediate/checkpoints/12_matched.json, 12_photos.json, 12_originals/, site/data/photos.json, site/photos/
# Run it after 08_base_map.py. Set rerun_heavy to True to ask Wikimedia again
# Google photos are not used, because Google does not allow them to be stored or shown on another map

from pathlib import Path
import hashlib
import html
import json
import re
import time
import urllib.parse
import urllib.error
import urllib.request
from PIL import Image, ImageOps

rerun_heavy = False
matched_file = Path("data/intermediate/checkpoints/12_matched.json")
checkpoint = Path("data/intermediate/checkpoints/12_photos.json")
contact = "FifteenMinuteLondon/1.0 (fifteenminutes0015@gmail.com)"
photo_width = 330


def ask(site, **question):
    """One question to Wikidata or Commons, with a pause and up to five tries"""
    address = f"https://{site}/w/api.php?" + urllib.parse.urlencode({"format": "json", **question})
    for attempt in range(5):
        try:
            request = urllib.request.Request(address, headers={"User-Agent": contact})
            answer = json.load(urllib.request.urlopen(request, timeout=60))
            time.sleep(1)
            return answer
        except urllib.error.HTTPError as error:
            if error.code != 429:
                raise
            time.sleep(int(error.headers.get("Retry-After") or 20))
    raise RuntimeError("Wikimedia is busy, try again later")


data = json.load(open("site/data/places.json"))

# Part 1: named places in OpenStreetMap that point to Wikidata or to a file in Commons
if rerun_heavy or not matched_file.exists():
    import osmium

    by_name = {}
    for thing in osmium.FileProcessor("data/raw/london.osm.pbf").with_locations():
        tags = thing.tags
        file = tags.get("wikimedia_commons", "") if tags.get("wikimedia_commons", "").startswith("File:") else ""
        if not tags.get("name") or not (tags.get("wikidata") or file):
            continue
        if thing.is_node():
            points = [thing.location]
        elif thing.is_way():
            points = [n.location for n in thing.nodes if n.location.valid()]
        else:
            points = []
        if points:
            lat = sum(p.lat for p in points) / len(points)
            lon = sum(p.lon for p in points) / len(points)
            by_name.setdefault(tags["name"], []).append([lat, lon, tags.get("wikidata", ""), file])

    # The same name within about 80 metres is the same place
    matched = {}
    for kind, name, lat, lon in data["places"]:
        for a, b, item, file in by_name.get(name, []):
            if abs(a - lat) < 0.0007 and abs(b - lon) < 0.0011:
                matched[f"{name}|{lat}|{lon}"] = [item, file]
    json.dump(matched, open(matched_file, "w"), ensure_ascii=False)
matched = json.load(open(matched_file))

# Part 2: ask Wikimedia for the photos
if rerun_heavy or not checkpoint.exists():
    # Main picture of each Wikidata item
    items = sorted({m[0] for m in matched.values() if re.fullmatch(r"Q\d+", m[0])})
    picture = {}
    for i in range(0, len(items), 50):
        answer = ask("www.wikidata.org", action="wbgetentities", ids="|".join(items[i:i + 50]), props="claims")
        for item, entity in answer.get("entities", {}).items():
            for claim in entity.get("claims", {}).get("P18", [])[:1]:
                picture[item] = "File:" + claim["mainsnak"].get("datavalue", {}).get("value", "")
    chosen = {key: file or picture.get(item, "") for key, (item, file) in matched.items()}
    chosen = {key: file for key, file in chosen.items() if len(file) > 5}

    # Address of a small copy, author and licence
    files = sorted(set(chosen.values()))
    facts = {}
    for i in range(0, len(files), 50):
        answer = ask("commons.wikimedia.org", action="query", prop="imageinfo", titles="|".join(files[i:i + 50]), iiprop="url|extmetadata", iiurlwidth=photo_width, iiextmetadatafilter="Artist|LicenseShortName")
        query = answer.get("query", {})
        original = {n["to"]: n["from"] for n in query.get("normalized", [])}
        for page in query.get("pages", {}).values():
            if "imageinfo" not in page:
                continue
            info = page["imageinfo"][0]
            about = info.get("extmetadata", {})
            author = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", about.get("Artist", {}).get("value", "")))).strip()
            facts[original.get(page["title"], page["title"])] = [info.get("thumburl", ""), info.get("descriptionurl", ""), author[:60], about.get("LicenseShortName", {}).get("value", "")]
    json.dump({"matched": len(matched), "chosen": chosen, "facts": facts}, open(checkpoint, "w"), ensure_ascii=False)

# Part 3: download each small photo once, one a second, and stop when Wikimedia asks to wait. Run it again to continue
saved = json.load(open(checkpoint))
originals = Path("data/intermediate/checkpoints/12_originals")
originals.mkdir(exist_ok=True)
folder = Path("site/photos")
folder.mkdir(exist_ok=True)

# A photo without a clear licence stays out
usable = {}
for file, (small, page, author, licence) in saved["facts"].items():
    if licence and re.match(r"https://(upload|thumb)\.wikimedia\.org/", small):
        usable[file] = [hashlib.md5(file.encode()).hexdigest()[:10], small.split("?")[0], page, author or "Wikimedia Commons", licence]

for code, small, *_ in usable.values():
    if (originals / code).exists():
        continue
    try:
        request = urllib.request.Request(small, headers={"User-Agent": contact})
        (originals / code).write_bytes(urllib.request.urlopen(request, timeout=30).read())
        time.sleep(1)
    except urllib.error.HTTPError as error:
        if error.code == 429:
            print("Wikimedia asks to wait", error.headers.get("Retry-After"), "seconds. Run this again later")
            break

# Part 4: visitors load a small copy from this site. The card is 228 by 120, so this is sharp on good screens too
for code, *_ in usable.values():
    if (originals / code).exists() and not (folder / f"{code}.webp").exists():
        picture = ImageOps.exif_transpose(Image.open(originals / code)).convert("RGB")
        ImageOps.fit(picture, (400, 210), centering=(0.5, 0.4)).save(folder / f"{code}.webp", quality=62, method=6)

photos = {}
for key, file in saved["chosen"].items():
    if file in usable and (folder / f"{usable[file][0]}.webp").exists():
        code, _, page, author, licence = usable[file]
        photos[key] = [code, page, author, licence]
json.dump(photos, open("site/data/photos.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("places linked to Wikidata or Commons", saved["matched"], "with a photo", len(photos), "of", len(data["places"]), "files", len(list(folder.glob("*.webp"))))
