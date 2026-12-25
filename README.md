# 15′ London

A free page that helps people choose where to rent in London. Pick a university or any street, choose what you want within a fifteen minute walk, and compare honest commute times and estimated room rents for 4,974 hexagons, 330 metres apart.

The page in `site/` is static. It needs no server, no account, no API key and no AI. University presets are ready made. Any other address is computed in the visitor's own browser, in about a second once the network files have loaded.

## Try it on your computer

    cd site
    python3 -m http.server 8000

Then open http://localhost:8000. Opening `index.html` by double click does not work, because browsers block local data files.

## Put it online for free

1. Create an empty GitHub repository and push this folder to its `main` branch.
2. In the repository open Settings, then Pages, and set the source to GitHub Actions.
3. The workflow in `.github/workflows/pages.yml` publishes `site/` after every push.

Any static host works too (Netlify, Cloudflare Pages): upload the `site` folder. Add `#ucl` to the address to open a preset directly.

## Connect "What I pay"

Already done for this copy: `site/config.js` points to the Supabase project `fifteen-minute-london`. These are the steps for a new one.

1. Create a free project at supabase.com.
2. Open SQL Editor, paste `site/database/setup.sql` and run it once.
3. In the project settings copy the project URL and the publishable key into `site/config.js`. Both are meant to be public. Never use the secret key there.

Visitors can add an entry, delete their own, and read totals for districts with three or more answers. They cannot read single entries. Only the postcode sector (SE15 6) is stored, never the full postcode. You can read and clean the `pays` table in the Supabase dashboard.

Free projects are paused after about a week with little activity, so check it now and then, or use a paid plan if the site grows. You are collecting data from the public, so keep an eye on the contact address.

## Chrome side panel

`extension/` turns the site into a side panel that follows the room open on SpareRoom.

    python3 extension/build.py

Then open chrome://extensions, switch on Developer mode, choose Load unpacked and pick `extension/dist`. After every change to `site/` or `extension/`, run the build again and press the reload arrow on the extension's card.

`listing.js` reads the title, position, price and bills of the one listing that is open, or of the pin selected in their map view. `map_pin.js` asks their map where that pin is. It stores nothing and sends nothing. If SpareRoom changes its pages, those are the files to fix. Ask SpareRoom before putting it in the Chrome Web Store.

## Change the colours

All of them are in `site/colors.css`, grouped and explained. The palettes for the hexagons and the legend are at the end of the file. To add one, copy a block, give it a name, and add the name to `RAMPS` in `site/app.js`. Each line holds a day colour and a night colour. The page starts light, and the sun and moon button switches it.

## Base maps

`site/data/base.json` is the soft map and `rail.json` loads only when someone chooses it. Both come from script 08. The Amenities map draws the chosen places from `places.json`.

## Student housing

`analysis/halls.csv` holds every hall, its position and its prices, copied by hand from university pages for 2026/27. To update it, edit the rows and run `python3 analysis/10_halls.py`. The top of that script explains the three ways to write prices.

## Coffee shops and pubs

The rules for coffee are `coffee_words` and `not_coffee` at the top of `analysis/05_grid_amenities.py`. Change them and run scripts 05, 08, 13, 09, 11 and 14.

## Logo

`site/logo.svg` (light), `site/logo-dark.svg` and `site/icon.svg`. The letters are shapes, so no font is needed. The header holds the same drawing inside `index.html`, so that it follows the colours.

## Overall match

People set the weights themselves under Match settings. The usual ones and the ready made sets are in `USUAL` and `PRESET` in `site/app.js`.

## Parks

`analysis/listed_parks.csv` is the Register of Historic Parks and Gardens in London, from Wikipedia (CC BY-SA). Set `open_to_visitors` to `no` to leave one out, then run scripts 05, 08, 13, 09, 11 and 14.

## Contact

The address is `MAIL` in `site/app.js` and also appears in the Contact section of `site/index.html`.

## Add a university

Add a line to `analysis/universities.json` (short name, label, latitude, longitude) and run `node analysis/09_presets.js`. This needs the files in `data/intermediate/checkpoints`.

## Add an amenity

Add the OpenStreetMap tag in `categories()` in `analysis/05_grid_amenities.py`, add a label in `KIND` in `site/app.js`, then run scripts 05, 08, 13, 09, 11 and 14.

## Rebuild everything

    pip install -r requirements.txt
    python3 analysis/00_download.py
    python3 analysis/01_hire_trips.py
    python3 analysis/02_transit_timetable.py
    python3 analysis/03_cycle_network.py
    python3 analysis/04_cycle_speeds.py
    python3 analysis/05_grid_amenities.py
    python3 analysis/06_rents.py
    python3 analysis/07_pack_network.py
    python3 analysis/08_base_map.py
    python3 analysis/13_walk_network.py
    node analysis/09_presets.js
    python3 analysis/10_halls.py
    python3 analysis/11_scene_scores.py
    python3 analysis/12_photos.py
    python3 analysis/14_most_amenities.py

Two things to know before a rebuild. The timetable file and the ONS links change, so update `service_day` in script 02, the date in script 00 and the ONS addresses. Script 06 also reads `data/raw/spareroom_index_q3_2026.json`, a list of average room rents by postcode district typed as `{"SE1": 1191}`. It is not included, because it belongs to SpareRoom.

## How good is it

| Part | Test | Result |
|------|------|--------|
| Cycling | Dock pairs left out of the fit | Average error 1.7 minutes |
| Transit | 270 journeys to six universities, against the TfL planner | Average gap 3.5 minutes, 2.4 minutes slower on average |
| Room rent | 107 postcode districts, each left out in turn | Median error £40, correlation 0.92, about £70 too low in the most expensive districts |

## Before you share it widely

SpareRoom's published averages set the level and slope of the rent model. Their table is not republished, but ask them for permission before a wide launch. Keep the credits at the bottom of the page: TfL, OpenStreetMap, ONS, HM Land Registry and Ordnance Survey licences require them.
