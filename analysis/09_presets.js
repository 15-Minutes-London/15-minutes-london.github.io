// Purpose: write the hexagon table and the travel times to every university, so presets open at once
// Inputs:  05_grid, 05_amenities, 06_rents, site/data/transit.json, site/data/cycle.json, site/data/walk.json, analysis/universities.json
// Outputs: site/data/cells.json, site/data/to/<university>.json
// Run from the project folder: node analysis/09_presets.js
const fs = require("fs");
const Engine = require("../site/engine.js");
const read = (f) => JSON.parse(fs.readFileSync(f));
const folder = "data/intermediate/checkpoints/";
const grid = read(folder + "05_grid.json");
const amenities = read(folder + "05_amenities.json");
const rents = read(folder + "06_rents.json");
const universities = read("analysis/universities.json");
const transit = Engine.loadTransit(read("site/data/transit.json"));
const cycle = Engine.loadCycle(read("site/data/cycle.json"));
const walk = Engine.loadWalk(read("site/data/walk.json"));

const cells = grid.map((g, i) => ({
  id: g.id, x: g.cx, y: g.cy, lat: g.lat, lon: g.lon, area: g.area, p: g.outline, few: g.few,
  district: rents.district[i], borough: rents.borough[i],
  rent: rents.rent[i], avg: rents.average[i], box: [rents.p10[i], rents.low[i], rents.high[i], rents.p90[i]],
  n: amenities.counts[i], parks: amenities.parks[i],
}));
fs.writeFileSync("site/data/cells.json", JSON.stringify({
  kinds: amenities.kinds, steps: amenities.steps, parks: amenities.park_list, cells, universities,
  boroughs: rents.names, history: rents.history, years: rents.history_years, growth: rents.growth,
}));

fs.mkdirSync("site/data/to", { recursive: true });
for (const [id, name, lat, lon] of universities) {
  fs.writeFileSync(`site/data/to/${id}.json`, JSON.stringify(Engine.shrink(Engine.everything(transit, cycle, walk, lat, lon))));
}
console.log("cells", cells.length, "presets", universities.length);
