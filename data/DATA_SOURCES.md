# Data sources

Add one row per dataset at the moment it is downloaded. Raw files are never edited after download.

| ID | Source | Provider | URL | Date downloaded | Version | Raw file path | License | Access | Notes |
|----|--------|----------|-----|-----------------|---------|---------------|---------|--------|-------|
| 1 | OpenStreetMap London extract | BBBike | https://download.bbbike.org/osm/bbbike/London/ | 2026-12-22 | 19 Dec 2026 | data/raw/london.osm.pbf | ODbL | public | Streets, amenities, parks |
| 2 | Santander Cycles trips | TfL | https://cycling.data.tfl.gov.uk | 2026-12-22 | 16 Sep 2025 to 16 May 2026, 11 files | data/raw/hire/ | TfL Open Data | public | Term time weeks |
| 3 | Bus and tube timetable (GTFS, London) | Department for Transport, BODS | https://data.bus-data.dft.gov.uk | 2026-12-22 | 22 Dec 2026 | data/raw/london_gtfs.zip | OGL | public | No Overground, Elizabeth line or National Rail |
| 4 | Station to station journeys | TfL Unified API | https://api.tfl.gov.uk | 2026-12-22 | Journeys on 19 Jan 2027 | data/raw/tfl/, rail_queries.json, bikepoints.json | TfL Open Data | public | Limit of 50 requests a minute |
| 5 | Private rental market in London | ONS | https://www.ons.gov.uk/economy/inflationandpriceindices/adhocs/3389privaterentalmarketinlondonapril2025tomarch2026 | 2026-12-22 | Years to March 2024, 2025, 2026 | data/raw/ons_london_*.xlsx | OGL | public | By postcode district and bedrooms |
| 6 | Price Index of Private Rents | ONS | https://www.ons.gov.uk/economy/inflationandpriceindices/datasets/priceindexofprivaterentsukmonthlypricestatistics | 2026-12-22 | 16 Dec 2026 | data/raw/pipr.xlsx | OGL | public | Monthly by borough since 2015 |
| 7 | Price Paid Data | HM Land Registry | https://price-paid-data.publicdata.landregistry.gov.uk | 2026-12-22 | 2024 to 2026 | data/raw/pp-*.csv | OGL | public | Flats only |
| 8 | Code-Point Open | Ordnance Survey | https://api.os.uk/downloads/v1/products/CodePointOpen | 2026-12-22 | unknown | data/raw/codepoint.zip | OGL | public | Postcode positions |
| 9 | Terrain Tiles | AWS Open Data | https://registry.opendata.aws/terrain-tiles/ | 2026-12-22 | unknown | data/raw/elevation/ | See provider | public | Zoom 12 |
| 10 | Average London rent by postcode | SpareRoom | https://www.spareroom.co.uk/content/info-flatsharing/average-london-rent-by-postcode | 2026-12-22 | Q3 2026 | data/raw/spareroom_index_q3_2026.json | All rights reserved | public | Model fitting only, never republished |
| 11 | University hall prices | 16 universities and groups, see the source column | see analysis/halls.csv | 2026-12-22 | 2026/27, Cutty Sark Hall 2025/26 | analysis/halls.csv | All rights reserved | public | Typed by hand. King's prices from Roar News. Six positions are approximate |
| 12 | Register of Historic Parks and Gardens in Greater London | Historic England, through Wikipedia | https://en.wikipedia.org/wiki/Listed_parks_and_gardens_in_Greater_London | 2026-12-23 | unknown | analysis/listed_parks.csv | CC BY-SA 4.0 | public | 167 of 168 entries. Open to visitors was judged by hand |
| 13 | Photos of places | Wikidata and Wikimedia Commons | https://commons.wikimedia.org | 2026-12-23 | live | site/photos/, credits in site/data/photos.json | CC BY, CC BY-SA, CC0 or public domain, per photo | public | Cropped and made smaller. Author and licence are shown on each card |
