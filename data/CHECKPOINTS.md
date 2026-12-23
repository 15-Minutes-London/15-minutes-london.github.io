# Checkpoints

Heavy steps (long runtime or very large inputs) save their output here so they run once and later scripts, and replicators, start from the saved file. Files live in data/intermediate/checkpoints/. Add one row per checkpoint when the step is first run.

| Script | Checkpoint file | Built from | Runtime | Size | Created | Notes |
|--------|-----------------|------------|---------|------|---------|-------|
| 01 | 01_dock_pairs.parquet | trips | 1 min | 1.1 MB | 2026-12-22 | |
| 02 | 02_stop_times.parquet | GTFS | 5 s | 21.2 MB | 2026-12-22 | |
| 03 | 03_cycle_network.npz | OSM, elevation | 1 min | 11.2 MB | 2026-12-22 | |
| 04 | 04_cycle_parameters.json | 01, 03 | 2 min | 0.0 MB | 2026-12-22 | |
| 05 | 05_walk.pkl | OSM | 1 min | 62.5 MB | 2026-12-22 | |
| 06 | 06_rents.json | ONS, Land Registry | 1 min | 0.1 MB | 2026-12-22 | |
| 12 | 12_matched.json, 12_photos.json | OSM, Wikidata, Wikimedia Commons | 25 min with the photos | 0.7 MB | 2026-12-23 | |
