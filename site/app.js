// Purpose: the page itself. Tabs, filters, map, ranking, search, the quick survey and the "What I pay" list
{
const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const clamp = (v) => Math.max(0, Math.min(1, v));
const load = (f) => fetch("data/" + f + ".json").then((r) => { if (!r.ok) throw Error(f); return r.json(); });
const KX = 69300, KY = 111320, O = [-0.1165, 51.5144];
const px = (x) => ((x - O[0]) * KX) / 10, py = (y) => (-(y - O[1]) * KY) / 10;
const money = (v) => "£" + Math.round(v).toLocaleString("en-GB");
const metres = (a, b) => Math.hypot((a.lat - b.lat) * KY, (a.lon - b.lon) * KX);

/* Amenities: label, short plural, usual minimum */
const KIND = {
  coffee: ["Coffee shops", "coffee shops", 4], cafe: ["Any café, lunch places too", "cafés", 5], pub: ["Pubs and bars", "pubs", 2], library: ["Libraries", "library", 1], restaurant: ["Restaurants", "restaurants", 5], bakery: ["Bakeries", "bakery", 1],
  books: ["Bookshops", "bookshop", 1], cinema: ["Cinemas", "cinema", 1], stage: ["Theatre and live music", "stage", 1], museum: ["Museums and galleries", "museum", 1], records: ["Record shops", "record shop", 1],
  green: ["Parks of any size", "park", 1], park: ["Parks over 2 hectares", "large park", 1], listed: ["Historic listed parks", "listed park", 1], mypark: ["One park in particular", "park", 1],
  climbing: ["Climbing gyms", "climbing gym", 1], gym: ["Gyms", "gym", 1], pool: ["Swimming pools", "pool", 1],
  supermarket: ["Supermarkets", "supermarket", 1], market: ["Markets", "market", 1], vintage: ["Vintage and charity shops", "vintage shop", 1], bike: ["Bike shops", "bike shop", 1], pharmacy: ["Pharmacies", "pharmacy", 1], doctor: ["Doctors", "doctor", 1],
};
/* Mini icons on the map, drawn in a 16 by 16 square. Kinds that share a drawing point to the same one */
const DRAW = {
  cup: '<path d="M3 5.500h8v4a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM11 6.500h1a1.700 1.700 0 0 1 0 3.400h-1M5.500 2v1.700M8.500 2v1.700"/>',
  book: '<path d="M8 4.500C6.500 3.200 4.500 3 2 3v9c2.500 0 4.500.2 6 1.500 1.500-1.300 3.500-1.500 6-1.500V3c-2.500 0-4.500.2-6 1.500zM8 4.500v9"/>',
  triangle: '<path d="M8 2.500 14.200 13H1.800z" fill="currentColor"/>',
  cart: '<path d="M1.500 3H4l1.500 7H12l1.500-5H4.500"/><circle cx="6.300" cy="12.800" r=".9" fill="currentColor"/><circle cx="11.200" cy="12.800" r=".9" fill="currentColor"/>',
  baguette: '<path d="M2.600 13.400c-1.300-1.300-.7-3.200 1-4.900l4.900-4.900c1.700-1.700 3.600-2.300 4.900-1s.7 3.200-1 4.900l-4.900 4.900c-1.700 1.700-3.600 2.300-4.900 1zM5.200 8.300l1.600 2M7.700 5.800l1.600 2M10.200 3.500l1.500 1.900"/>',
  cross: '<path d="M6 2h4v4h4v4h-4v4H6v-4H2V6h4z" fill="currentColor" stroke-width=".6"/>',
  beer: '<path d="M3.500 5.500h7V13a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1zM10.500 7H12a1.300 1.300 0 0 1 1.300 1.300v1.900a1.300 1.300 0 0 1-1.300 1.300h-1.500M5.800 8v3.500M8.200 8v3.500M3.500 5.500a1.700 1.700 0 0 1 1.400-2.800 2.500 2.500 0 0 1 4.300 0 1.700 1.700 0 0 1 1.300 2.800"/>',
  fork: '<path d="M4.500 2v12M2.500 2v3a2 2 0 0 0 4 0V2M11.500 14V2c-1.700.8-2.500 2.800-2.500 5v2h2.500"/>',
  film: '<path d="M2 6.500h12V13H2zM2 6.500l-.5-2.200L13 2l.5 2.200zM5 3.700l1.500 2M9 2.800l1.500 2"/>',
  note: '<path d="M6 12V3.500l7-1.500v8.500"/><circle cx="4.300" cy="12" r="1.700" fill="currentColor"/><circle cx="11.300" cy="10.500" r="1.700" fill="currentColor"/>',
  museum: '<path d="M2 6 8 2.200 14 6zM3.700 6v5.500M6.600 6v5.500M9.400 6v5.500M12.300 6v5.500M2 13.500h12"/>',
  record: '<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2" fill="currentColor"/>',
  tree: '<path d="M8 14.500V8.500"/><path d="M8 10.500a4.200 4.200 0 1 1 0-8.400 4.200 4.200 0 0 1 0 8.400z" fill="currentColor"/>',
  weight: '<path d="M4.500 4v8M11.500 4v8M2 6v4M14 6v4M4.500 8h7"/>',
  waves: '<path d="M1.500 6c1.600-1.600 2.700-1.600 4.300 0s2.700 1.600 4.300 0 2.700-1.600 4.400 0M1.500 10.500c1.600-1.600 2.700-1.600 4.300 0s2.700 1.600 4.300 0 2.700-1.600 4.400 0"/>',
  stall: '<path d="M2 6.500 3.200 2.500h9.600L14 6.500zM3 6.500V14M13 6.500V14M3 10h10"/>',
  shirt: '<path d="M5.500 2.500 1.700 4.700 3.200 7.500l1.300-.7V13.500h7V6.800l1.300.7 1.500-2.800-3.800-2.200a2.600 2.600 0 0 1-5 0z"/>',
  bike: '<circle cx="4" cy="10.500" r="2.700"/><circle cx="12" cy="10.500" r="2.700"/><path d="M4 10.500 6.300 5.500h4l1.700 5M6.300 5.500 8 10.500H4M5.300 4h1.900M9.700 3.500h1.600"/>',
};
const ICON = { coffee: "cup", cafe: "cup", pub: "beer", library: "book", books: "book", restaurant: "fork", bakery: "baguette", cinema: "film", stage: "note", museum: "museum", records: "record", green: "tree", park: "tree", listed: "tree", mypark: "tree", climbing: "triangle", gym: "weight", pool: "waves", supermarket: "cart", market: "stall", vintage: "shirt", bike: "bike", pharmacy: "cross", doctor: "cross" };
const START = { uni: "lse", place: null, fr: 1150, useBike: true, fb: 20, style: "quiet", fe: false, useTransit: true, ft: 35, time: "peak", fd: true, useWalk: false, fw: 30, join: "either", walk: 15, need: { coffee: 4, library: 1, pub: 2 }, fm: false, mode: "match", base: "soft", show: "transit", halls: false, park: "", only: { transit: false, bike: false }, w: { transit: 20, rent: 35, bike: 30, places: 15, walk: 20 }, k: {}, scene: "", rb: "median", adv: false, v: 6 };
let S = structuredClone(START), D, B, T, pick = null, places = null, net = null, Z = { x: 0, y: 0, k: 1.7 }, moved = false, showAll = false, rows = [], PAID = {}, halls = null, hall = null, ROOM = null, ASKED = null, allHalls = false, TAGS = [];

const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };
const say = (t) => ($("status").textContent = t);

// Large files wait until the first map is on screen
const once = (f) => { let w; return () => (w ||= f().catch((e) => { w = null; throw e; })); };
const engine = once(() => Promise.all([load("transit"), load("cycle"), load("walk")]).then(([a, b, c]) => (net = { t: Engine.loadTransit(a), c: Engine.loadCycle(b), w: Engine.loadWalk(c) })));
let photos = null, HITS = [], VIEW = null, peeking = null;
const photoData = once(() => load("photos").then((p) => (photos = p)));
const placeData = once(() => load("places").then((p) => (places = p)));
const hallData = once(() => load("halls").then((h) => (halls = h)));
const railData = once(() => load("rail").then((r) => (B.rail = r)));

/* Filters */
const electric = (m) => (S.fe ? 4 + (m - 4) * 0.845 : m);
// Parks come from their own list, so that people can say which ones count
const PARKS = { green: () => true, park: (p) => p[3] >= 2, listed: (p) => p[4], mypark: (p) => p[0] == S.park };
const inReach = (c, k) => c.parks.filter((q) => q[1] <= S.walk && PARKS[k](D.parks[q[0]]));
const label = (k) => (k == "mypark" ? S.park || KIND[k][0] : KIND[k][0]);
const spots = (k) => (PARKS[k] ? D.parks.filter(PARKS[k]).map((p) => [0, p[0], p[1], p[2], p]) : places.places.filter((p) => p[0] == D.kinds.indexOf(k)));
const have = (c, k) => PARKS[k] ? inReach(c, k).length : c.n[D.kinds.indexOf(k)][D.steps.indexOf(S.walk)];
const wants = () => Object.keys(S.need);
// Ways to travel: setting that turns each one on, and whether a hexagon is within its limit
const WAYS = { useBike: (c) => c.b <= S.fb, useTransit: (c) => c.t <= S.ft && (!S.fd || c.back), useWalk: (c) => c.w <= S.fw };
const used = () => Object.keys(WAYS).filter((k) => S[k]);
// One result per way in use. With none in use the trip does not matter
const tripFits = (ok) => !ok.length || (S.join == "all" ? ok.every(Boolean) : ok.some(Boolean));
// Share of the points an area keeps for a rent or a time: a log-logistic curve on value / limit.
// PASS is what a value right at the limit earns. STEEP is how fast the points fall around it: when the value rises 1%, the odds fall about 10%
const PASS = 0.8, STEEP = 10;
const fits = (value, limit) => 1 / (1 + ((1 - PASS) / PASS) * (value / limit) ** STEEP);
// Overall match, out of 100. The person sets the weights under Match settings
const USUAL = START.w;
// Which rent stands for an area: button, name in the card, meaning, value
const RENTS = { median: ["Median", "median", "Half of rooms cost less.", (c) => c.mid], average: ["Average", "average", "A few dear rooms pull it up.", (c) => c.avg], low: ["25%", "25% rent", "Optimist: only a quarter of rooms cost less.", (c) => c.box[1]], high: ["75%", "75% rent", "Pessimist: three quarters of rooms cost less.", (c) => c.box[2]] };
const PRESET = { usual: ["Usual", USUAL], commute: ["Commute first", { transit: 65, rent: 20, bike: 10, places: 5, walk: 20 }], rent: ["Rent first", { transit: 25, rent: 60, bike: 5, places: 10, walk: 10 }], cyclist: ["Cyclist", { transit: 10, rent: 30, bike: 50, places: 10, walk: 10 }], places: ["Neighbourhood first", { transit: 25, rent: 25, bike: 5, places: 45, walk: 15 }] };
// Shares out of 100. What is switched off weighs nothing and the rest share its part, in proportion. Switched on again, it takes it back
const ON = { transit: () => S.useTransit, rent: () => true, bike: () => S.useBike, places: () => wants().length > 0, walk: () => S.useWalk };
function weights() {
  const all = Object.keys(ON).reduce((t, k) => t + (ON[k]() ? S.w[k] : 0), 0) || 1;
  return Object.fromEntries(Object.keys(ON).map((k) => [k, ON[k]() ? (100 * S.w[k]) / all : 0]));
}
// Moving one slider: the others make room, and keep their proportions
function reweigh(k, v) {
  const now = weights(), rest = Object.keys(ON).filter((q) => q != k && ON[q]()), sum = rest.reduce((t, q) => t + now[q], 0), old = rest.reduce((t, q) => t + S.w[q], S.w[k]) || 100, next = {};
  for (const q in ON) next[q] = q == k ? (rest.length ? v : 100) : !ON[q]() ? (S.w[q] * 100) / old : sum ? (now[q] * (100 - v)) / sum : (100 - v) / rest.length;
  S.w = next;
}
const care = (k) => S.k[k] ?? 5;
// The points of each part: its weight, times how well the hexagon does on it
function points(c, w) {
  const way = {}; if (S.useTransit) way.transit = fits(c.t, S.ft); if (S.useBike) way.bike = fits(c.b, S.fb); if (S.useWalk) way.walk = fits(c.w, S.fw);
  // Unless all must fit, being too far to walk costs nothing, and an easy walk counts as well as an easy ride
  const best = Math.max(0, ...Object.values(way)), value = (k) => (S.join == "all" ? way[k] : k == "walk" ? best : Math.max(way[k], way.walk ?? 0));
  const p = { rent: w.rent * fits(c.rent || 1700, S.fr), places: w.places * c.fm };
  for (const k in way) p[k] = w[k] * value(k);
  return p;
}
const match = (c, w) => Object.values(points(c, w)).reduce((t, v) => t + v, 0);
function measure() {
  const w = wants(), share = weights(), cares = w.reduce((t, k) => t + care(k), 0);
  for (const c of D.cells) {
    c.mid ??= c.rent ?? 0; c.rent = c.mid ? RENTS[S.rb][3](c) : null;
    c.b = electric(T[S.style][c.i] ?? 999); c.usual = T[S.time == "peak" ? "peak" : "off"][c.i] ?? 999; c.alone = T[S.time == "peak" ? "alone" : "aloneOff"][c.i]; c.t = c.usual + c.alone[0]; c.l = T.lines[c.i]; c.w = T.walk[c.i] ?? 999;
    c.back = c.l.filter((l) => !l[1]).length > 1 || c.l.some((l) => l[1]);
    c.met = w.filter((k) => have(c, k) >= S.need[k]).length;
    c.fm = cares ? w.reduce((t, k) => t + care(k) * clamp(have(c, k) / S.need[k]), 0) / cares : 1;
    c.s = match(c, share);
    const travel = tripFits(used().map((k) => WAYS[k](c)));
    // near: the trip and the rent fit, but a place on foot is missing
    c.near = travel && (c.rent || 9999) <= S.fr; c.ok = c.near && !c.few && c.met >= w.length - (S.fm ? 1 : 0);
  }
}
// What the colours show: label, value, best end, worst end, three tick labels
const MODES = {
  match: ["Overall match", (c) => c.s, 95, 60, ["Best", "", "Weakest"]],
  bike: ["Cycling time", (c) => c.b, 5, 40, ["5 min", "20", "40 or more"]],
  transit: ["Transit time", (c) => c.t, 10, 60, ["10 min", "35", "60 or more"]],
  walk: ["Walking time", (c) => c.w, 5, 60, ["5 min", "30", "60 or more"]],
  score: ["15 minute score", (c) => c.fm * 100, 100, 0, ["All of it", "Half", "None"]],
  fastest: ["Fastest of bike or transit", (c) => Math.min(c.b, c.t), 5, 50, ["5 min", "28", "50 or more"]],
  lines: ["Direct lines", (c) => c.l.reduce((n, l) => n + (l[1] ? 2 : 1), 0), 5, 0, ["5 or more", "", "None"]],
  rent: ["Room rent", (c) => c.rent || 1500, 850, 1400, ["£850", "£1,125", "£1,400"]],
};
// The two buttons of the legend belong to the 15 minute score. A score of 70 beats 70% of the hexagons with homes
const SCENE = { coffee: ["Coffee score", "coffee shop"], pub: ["Pub score", "pub or bar"] };
const scene = () => (S.mode == "score" && SCENE[S.scene] ? S.scene : ""), shown = () => (scene() ? [SCENE[S.scene][0], (c) => c[S.scene][0], 100, 0, ["100", "50", "0"]] : MODES[S.mode]);
// The same smooth ramp as the legend
function shade(c) {
  const m = shown(), p = clamp((m[1](c) - m[2]) / (m[3] - m[2])) * 3, i = Math.min(2, Math.floor(p));
  return `color-mix(in oklab, var(--g${i + 2}) ${Math.round((p - i) * 100)}%, var(--g${i + 1}))`;
}

/* Map */
// Whole hexagons are drawn from their centre. Pieces cut by the Thames carry their own outline
const R = 19, hex = (c) => (c.p ? c.p.map((q) => [px(q[0]), py(q[1])]) : Array.from({ length: 6 }, (_, i) => { const a = (Math.PI / 180) * (60 * i + 30); return [px(c.x) + R * Math.cos(a), py(c.y) + R * Math.sin(a)]; })).map((q) => q[0].toFixed(1) + "," + q[1].toFixed(1)).join(" ");
const path = (r, z) => r.map((p) => "M" + p.map((q) => px(q[0]).toFixed(1) + " " + py(q[1]).toFixed(1)).join("L") + (z ? "Z" : "")).join("");
const LABEL = [["Camden Town", -0.1426, 51.539, 1], ["Kentish Town", -0.1405, 51.551], ["King's Cross", -0.123, 51.5325], ["Angel", -0.106, 51.533, 1], ["Highbury", -0.098, 51.5505], ["Dalston", -0.075, 51.547, 1], ["Shoreditch", -0.078, 51.5265], ["Bethnal Green", -0.057, 51.528], ["Bermondsey", -0.07, 51.4965], ["Elephant", -0.1, 51.4945, 1], ["Kennington", -0.11, 51.4875], ["Vauxhall", -0.124, 51.4855], ["Brixton", -0.115, 51.462, 1], ["Camberwell", -0.092, 51.474], ["Marylebone", -0.156, 51.52], ["Finsbury Park", -0.105, 51.564], ["Clapham", -0.138, 51.462, 1], ["Hackney", -0.055, 51.546], ["Peckham", -0.069, 51.473], ["Paddington", -0.177, 51.516, 1], ["Mile End", -0.036, 51.525], ["Canada Water", -0.05, 51.498], ["Earl's Court", -0.196, 51.491], ["Kilburn", -0.195, 51.54], ["Stratford", -0.003, 51.542, 1], ["Greenwich", -0.007, 51.482, 1], ["Hammersmith", -0.224, 51.492, 1], ["Tooting", -0.168, 51.428, 1], ["Hampstead", -0.178, 51.556], ["Walthamstow", -0.02, 51.584, 1], ["Tottenham", -0.07, 51.588], ["Lewisham", -0.013, 51.462], ["Wandsworth", -0.192, 51.457], ["Hendon", -0.227, 51.584, 1], ["Ealing", -0.28, 51.513], ["Stoke Newington", -0.075, 51.562], ["Canary Wharf", -0.019, 51.505], ["Battersea", -0.165, 51.472], ["Crouch End", -0.123, 51.58], ["Willesden", -0.229, 51.548], ["Dulwich", -0.085, 51.448], ["Streatham", -0.13, 51.43]];
const BASES = {
  soft: ["Soft", '<path d="M0 0h60v38H0z" fill="var(--land)"/><path d="M4 0h22v12L8 16z" fill="var(--park)"/><path d="M0 28q18-14 32-4t30-6v10q-16 4-28 2t-34 6z" fill="var(--sea)"/><path d="M38 0 30 38" stroke="var(--road)" stroke-width="4"/>'],
  amenities: ["Amenities", '<path d="M0 0h60v38H0z" fill="var(--land)"/><g fill="var(--panel)" stroke="var(--red)" stroke-width="2"><circle cx="13" cy="13" r="8"/><circle cx="34" cy="25" r="8"/><circle cx="50" cy="10" r="6"/></g><g fill="var(--main)"><circle cx="13" cy="13" r="3"/><circle cx="34" cy="25" r="3"/><circle cx="50" cy="10" r="2.500"/></g>'],
  rail: ["Rail", '<path d="M0 0h60v38H0z" fill="var(--land)"/><g fill="none" stroke-width="4"><path d="M0 10h26l14 16h20" stroke="#dc241f"/><path d="M10 38V22l16-12h34" stroke="#0098d8"/><path d="M0 30h24L48 0" stroke="#007d32"/></g><circle cx="26" cy="10" r="4" fill="#fff" stroke="#222" stroke-width="2"/>'],
};
// From the bottom up: parks, water, streets, the hexagons, and in the Rail view its lines
function base() {
  const line = (d, c, w, x = "") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" ${x}/>`, minor = path(B.roads.minor), main = path(B.roads.main), water = path(B.water, 1) + path(B.holes, 1);
  $("map").innerHTML = `<path d="${path(B.green, 1)}" fill="var(--park)"/><g pointer-events="none"><path d="${water}" fill="var(--sea)" fill-rule="evenodd"/>${line(path(B.canals), "var(--sea)", 3)}<g id="roads">${line(minor, "var(--edge)", 2.6, 'opacity=".5"')}${line(main, "var(--edge)", 4, 'opacity=".6"')}${line(minor, "var(--road)", 1.4, 'opacity=".9"')}${line(main, "var(--road)", 2.4)}</g></g><g id="hx">${D.cells.map((c) => `<polygon class="hx" data-i="${c.i}" points="${hex(c)}"/>`).join("")}</g><polygon id="bestHex"/><g id="lines" pointer-events="none"></g>`;
  $("over").innerHTML = '<g id="route"></g><g id="dots"></g><g id="labels"></g><g id="houses"></g><g id="tags"></g>';
  $("hx").onclick = (e) => { const i = e.target.dataset.i; if (i && !moved) { hall = null; pick = D.cells[i]; paint(); detail(); view(); } };
  $("over").onclick = (e) => { const h = e.target.closest(".hall"); if (h && !moved) showHall(+h.dataset.h); };
}
// Width of a name in the letters of the tag
const pen = document.createElement("canvas").getContext("2d"), wide = (text) => { pen.font = "900 15.5px Nunito, sans-serif"; return pen.measureText(text).width; };
let unit = 1, frame = 0;
function view() {
  const s = $("map"), w = s.clientWidth, h = s.clientHeight; if (!w || !T) return;
  const k = Math.min(w, h) / (1900 / Z.k); unit = 1 / k;
  const seen = [Z.x, Z.y, Z.k, w].join(); if (peeking && VIEW != seen) hidePeek(); VIEW = seen; HITS = [];
  const box = [Z.x - w / k / 2, Z.y - h / k / 2, w / k, h / k]; for (const i of ["map", "over"]) $(i).setAttribute("viewBox", box.join(" "));
  const inside = (x, y) => px(x) > box[0] && px(x) < box[0] + box[2] && py(y) > box[1] && py(y) < box[1] + box[3];
  const taken = [], text = (x, y, n, cls = "", dy = 0) => {
    if (!inside(x, y)) return ""; const X = (px(x) - box[0]) * k, Y = (py(y) - box[1]) * k + dy, W = n.length * 3.8;
    if (taken.some((t) => Math.abs(t[0] - X) < t[2] + W + 4 && Math.abs(t[1] - Y) < 17)) return ""; taken.push([X, Y, W]);
    return `<text class="${cls}" transform="translate(${px(x)} ${py(y)}) scale(${unit})" y="${dy}" text-anchor="middle">${esc(n)}</text>`;
  };
  // The destination: a name tag with a cap for a university, or a place mark for any other address. The arrow points to the exact spot
  const badge = (p) => {
    const X = (px(p.lon) - box[0]) * k, Y = (py(p.lat) - box[1]) * k, full = goal(), one = full.length > 18 ? full.split(",")[0] : full, name = one.length > 30 ? one.slice(0, 29).trim() + "…" : one, W = Math.ceil(wide(name)) + 52;
    taken.push([X, Y - 46, W / 2], [X, Y - 28, W / 2], [X, Y - 8, 14]);
    const icon = S.place ? '<path d="M0 9C-3 4-7.500 1-7.500-4a7.500 7.500 0 0 1 15 0C7.500 1 3 4 0 9z"/><circle cy="-4" r="2.300"/>' : '<path d="M0-6-9.500-1.700 0 2.600 9.500-1.700zM-5.500 .5V4.700C-3 7.200 3 7.200 5.500 4.700V.5M9.500-1.700V4.300"/>';
    return `<g transform="translate(${px(p.lon)} ${py(p.lat)}) scale(${unit})"><path d="M-10-22H10L0-1z" fill="var(--tag)" stroke="var(--tagink)" stroke-width="2" stroke-linejoin="round"/><rect x="${-W / 2}" y="-55" width="${W}" height="35" rx="17.500" fill="var(--tag)" stroke="var(--tagink)" stroke-width="2.500"/><g transform="translate(${-W / 2 + 21} -37.500)" fill="none" stroke="var(--tagink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon}</g><text x="${-W / 2 + 37}" y="-32" style="font-weight:900;font-size:15.500px;stroke:none;fill:var(--tagink)">${esc(name)}</text></g>`;
  };
  const pin = (p, n, c) => { const X = (px(p[1]) - box[0]) * k, Y = (py(p[0]) - box[1]) * k; taken.push([X + 30, Y, 45]); return `<g transform="translate(${px(p[1])} ${py(p[0])}) scale(${unit})"><path d="M0 0C-4-8-11-13-11-21a11 11 0 0 1 22 0C11-13 4-8 0 0z" fill="${c}" stroke="var(--panel)" stroke-width="2"/><circle cy="-21" r="4" fill="var(--panel)"/><text x="15" y="-16" style="font-weight:900;font-size:16px">${esc(n)}</text></g>`; };
  const big = Z.k * Math.min(w, h) > 1000, rail = S.base == "rail" && B.rail, pins = badge(T) + (ROOM ? pin([ROOM.info.lat, ROOM.info.lon], "This room", "var(--main)") : "");
  houses(taken, box, k);
  const stops = rail ? B.rail.stations.filter((q) => inside(q[1], q[2])) : [];
  $("labels").innerHTML = stops.map((q) => `<circle cx="${px(q[1])}" cy="${py(q[2])}" r="${(big ? 3.4 : 2.4) * unit}" fill="#fff" stroke="#22331f" stroke-width="${1.4 * unit}"/>`).join("") + LABEL.filter((l) => l[3] || big).map((l) => text(l[1], l[2], l[0])).join("") + (rail && Z.k > 2.4 ? stops.map((q) => text(q[1], q[2], q[0].replace(/ (Underground|DLR|Rail) Station$/, ""), "st", -9)).join("") : "") + (!rail && big ? B.park_names.filter((q) => q[3] > 90 / Z.k).map((q) => text(q[1], q[2], q[0], "pk")).join("") : "") + pins;
  dots(); tags(); s.style.touchAction = Z.k > 1.7 ? "none" : "pan-y";
  cancelAnimationFrame(frame); frame = requestAnimationFrame(() => amenities(box, k, w, h));
}
// Amenities layer: every place of the chosen kinds. With a hexagon selected, only what it reaches on foot stays strong
const colour = (name) => { $("inkProbe").style.color = `var(--${name})`; return getComputedStyle($("inkProbe")).color; };
let sprites = {};
function sprite(kind) {
  const [panel, ring, ink] = ["panel", "red", "main"].map(colour), key = [kind, panel, ring, ink].join();
  if (!sprites[key]) {
    const image = new Image(); sprites[key] = image; image.onload = () => view();
    image.src = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="-12 -12 24 24"><circle r="11" fill="${panel}" stroke="${ring}" stroke-width="1.8"/><g transform="translate(-6.8 -6.8) scale(.85)" color="${ink}" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${DRAW[ICON[kind]].replaceAll("currentColor", ink)}</g></svg>`);
  }
  return sprites[key];
}
function amenities(box, k, w, h) {
  const c = $("places"), g = c.getContext("2d"), r = Math.min(2, devicePixelRatio || 1); c.hidden = S.base != "amenities" && !scene(); if (!c.hidden && !places) placeData().then(view, () => {}); if (c.hidden || !places) return;
  c.width = w * r; c.height = h * r; g.setTransform(r, 0, 0, r, 0, 0);
  const reach = ((S.walk * 75) / 1.27) ** 2, near = (p) => pick && ((p[2] - pick.lat) * KY) ** 2 + ((p[3] - pick.lon) * KX) ** 2 < reach, size = Math.max(23, Math.min(44, 46 - 9 * (Z.k - 1))), used = new Set(), ring = colour("red");
  if (scene()) return sceneMap(g, box, k, w, h);
  const lists = wants().map((kind) => spots(kind).map((p) => [kind, p, near(p) || (PARKS[kind] && pick?.parks.some((q) => D.parks[q[0]] == p[4] && q[1] <= S.walk))]).filter(([, p]) => { const x = (px(p[3]) - box[0]) * k, y = (py(p[2]) - box[1]) * k; return x > -12 && y > -12 && x < w + 12 && y < h + 12; }));
  // Kinds take turns, so none hides the others. A place without room for its icon is drawn as a dot
  const all = []; for (let i = 0, more = true; more; i++) { more = false; for (const l of lists) if (l[i]) { all.push(l[i]); more = true; } }
  if (pick) all.sort((a, b) => b[2] - a[2]);
  const dots = [], icons = [];
  for (const [kind, p, close] of all) { const cell = Math.round((px(p[3]) * k) / size) + "|" + Math.round((py(p[2]) * k) / size), free = !used.has(cell), item = [kind, (px(p[3]) - box[0]) * k, (py(p[2]) - box[1]) * k, pick && !close ? 0.16 : 1]; HITS.push([px(p[3]), py(p[2]), free ? 13 : 5, kind, p, !pick || close]); if (free) { used.add(cell); icons.push(item); } else dots.push(item); }
  g.fillStyle = ring; for (const [, x, y, a] of dots) { g.globalAlpha = a * 0.65; g.beginPath(); g.arc(x, y, 1.9, 0, 7); g.fill(); }
  for (const [kind, x, y, a] of icons) { const i = sprite(kind); g.globalAlpha = a; if (i.complete && i.naturalWidth) g.drawImage(i, x - 11, y - 11, 22, 22); }
}
// Score view: one dot for each coffee shop or pub, so clusters can be seen, and the score of each hexagon once there is room
function sceneMap(g, box, k, w, h) {
  const at = (lon, lat) => [(px(lon) - box[0]) * k, (py(lat) - box[1]) * k], inside = ([x, y]) => x > -9 && y > -9 && x < w + 9 && y < h + 9, r = clamp((k - 0.5) / 2) * 3 + 2;
  g.lineWidth = 1.3; g.fillStyle = colour("ink"); g.strokeStyle = colour("panel");
  for (const p of spots(S.scene)) { const q = at(p[3], p[2]); if (!inside(q)) continue; HITS.push([px(p[3]), py(p[2]), r + 4, S.scene, p, true]); g.beginPath(); g.arc(q[0], q[1], r, 0, 7); g.fill(); g.stroke(); }
  if (2 * R * k < 46) return;
  g.font = "900 14px Nunito, sans-serif"; g.textAlign = "center"; g.lineWidth = 4; g.lineJoin = "round";
  for (const c of D.cells) { const q = at(c.x, c.y); if (c.p || c.few || !inside(q)) continue; g.strokeText(c[S.scene][0], q[0], q[1] + 5); g.fillText(c[S.scene][0], q[0], q[1] + 5); }
}
// Card of one place: pass over an icon to see it, press the icon to keep it open
const ONE = { coffee: "Coffee shop", cafe: "Café", pub: "Pub or bar", library: "Library", books: "Bookshop", restaurant: "Restaurant", bakery: "Bakery", cinema: "Cinema", stage: "Theatre or music", museum: "Museum or gallery", records: "Record shop", green: "Park", park: "Park", listed: "Listed park", mypark: "Park", climbing: "Climbing", gym: "Gym", pool: "Swimming pool", supermarket: "Supermarket", market: "Market", vintage: "Vintage shop", bike: "Bike shop", pharmacy: "Pharmacy", doctor: "Doctor" };
function under(e) {
  const b = $("map").getBoundingClientRect(), x = Z.x + (e.clientX - b.left - b.width / 2) * unit, y = Z.y + (e.clientY - b.top - b.height / 2) * unit; let best = null, far = Infinity;
  for (const h of HITS) { const d = Math.hypot(h[0] - x, h[1] - y); if (d > h[2] * unit) continue; const rank = d + (h[5] ? 0 : 1e6); if (rank < far) { far = rank; best = h; } }
  return best;
}
function hidePeek() { peeking = null; $("peek").hidden = true; $("map").style.cursor = ""; }
function peek(h, keep = false) {
  if (peeking && peeking.p == h[4] && peeking.keep >= keep) return;
  const [X, Y, , kind, p] = h, box = $("peek"), name = p[1] || "Name not on the map", photo = photos?.[`${p[1]}|${p[2]}|${p[3]}`], from = pick && h[5] && !PARKS[kind] ? Math.max(1, Math.ceil((Math.hypot((p[2] - pick.lat) * KY, (p[3] - pick.lon) * KX) * 1.27) / 75)) : 0;
  peeking = { p, keep }; box.className = "float" + (keep ? " keep" : ""); $("map").style.cursor = "pointer";
  const drawing = `<div class="art"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DRAW[ICON[kind]]}</svg></div>`;
  box.innerHTML = `${photo ? `<div class="shot">${drawing}<img src="photos/${esc(photo[0])}.webp" alt="${esc(name)}"></div>` : drawing}<div class="txt"><strong>${esc(name)}</strong><span>${ONE[kind] || ""}${from && from <= S.walk ? `, about ${from} min on foot` : ""}</span>${photo ? `<small>Photo: ${keep ? `<a href="${esc(photo[1])}" target="_blank" rel="noopener">${esc(photo[2])}, ${esc(photo[3])}</a>` : `${esc(photo[2])}, ${esc(photo[3])}`}</small>` : ""}${keep && p[1] ? `<a class="more-on" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p[1]}, London, ${p[2]},${p[3]}`)}" target="_blank" rel="noopener">Photos and reviews on Google Maps</a>` : ""}</div>${keep ? '<button class="close" aria-label="Close">×</button>' : ""}`;
  const img = box.querySelector("img"); if (img) img.onerror = () => { img.remove(); box.querySelector("small")?.remove(); };
  if (keep) box.querySelector(".close").onclick = hidePeek;
  box.hidden = false;
  const w = $("map").clientWidth, tall = $("map").clientHeight, x = (X - Z.x) / unit + w / 2, y = (Y - Z.y) / unit + tall / 2, bw = box.offsetWidth, bh = box.offsetHeight;
  box.style.left = Math.max(8, Math.min(w - bw - 8, x - bw / 2)) + "px"; box.style.top = (y - bh - 18 > 8 ? y - bh - 18 : Math.min(tall - bh - 8, y + 18)) + "px";
}
function setPeek() {
  const m = $("map");
  // The photo list arrives with the first icon, so the card is drawn again once it is here
  const show = (h, keep) => { peek(h, keep); if (!photos) photoData().then(() => { if (peeking?.p == h[4]) { peeking = null; peek(h, keep); } }).catch(() => {}); };
  addEventListener("pointermove", (e) => {
    if (e.pointerType != "mouse" || peeking?.keep) return;
    const h = !e.buttons && m.contains(e.target) ? under(e) : null; if (h) show(h, false); else if (peeking) hidePeek();
  });
  // Pressing an icon opens its card. Far out, or on a faded icon, the press still chooses the hexagon
  m.addEventListener("click", (e) => { if (moved) return; const h = under(e); if (h && ((pick && h[5]) || Z.k >= 2.5)) { e.stopPropagation(); show(h, true); } else hidePeek(); }, true);
  addEventListener("keydown", (e) => { if (e.key == "Escape" && peeking) hidePeek(); });
}
async function setBase() {
  for (const b of $("bases").children) b.setAttribute("aria-pressed", b.dataset.b == S.base);
  try { if (S.base == "amenities") await placeData(); if (S.base == "rail") await railData(); } catch { say("That map layer did not load. Try again."); S.base = "soft"; }
  $("roads").style.opacity = S.base == "rail" ? 0.35 : 1;
  $("lines").innerHTML = S.base == "rail" && B.rail ? B.rail.lines.map((l) => `<path d="${path(l[2])}" fill="none" stroke="var(--panel)" stroke-width="5" vector-effect="non-scaling-stroke"/>`).join("") + B.rail.lines.map((l) => `<path d="${path(l[2])}" fill="none" stroke="${/^#[0-9a-f]{6}$/i.test(l[1]) ? l[1] : "#666"}" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"><title>${esc(l[0])}</title></path>`).join("") : "";
  paint(); view();
}
function dots() {
  HITS = HITS.filter((h) => !h[6]);
  if (!pick || !places || S.base == "amenities") return ($("dots").innerHTML = "");
  const r = ((S.walk * 75) / 1.27) ** 2, d = (p) => ((p[2] - pick.lat) * KY) ** 2 + ((p[3] - pick.lon) * KX) ** 2;
  const around = wants().map((k) => [k, (PARKS[k] ? inReach(pick, k).map((q) => { const p = D.parks[q[0]]; return [0, p[0], p[1], p[2]]; }) : spots(k).filter((p) => d(p) < r)).sort((a, b) => d(a) - d(b)).slice(0, 20)]);
  // Kinds take turns, nearest first, so none is squeezed out. Icons that would overlap wait for a closer zoom
  const used = [], room = (x, y) => { if (used.some((u) => Math.hypot(u[0] - x, u[1] - y) < 19 * unit)) return false; used.push([x, y]); return true; };
  const turns = Array.from({ length: 20 }, (_, i) => around.filter((q) => q[1][i]).map((q) => [q[0], q[1][i]])).flat();
  const drawn = turns.filter(([, p]) => room(px(p[3]), py(p[2]))); HITS.push(...drawn.map(([k, p]) => [px(p[3]), py(p[2]), 13, k, p, true, true]));
  $("dots").innerHTML = drawn.map(([k, p]) => `<g class="mini" data-kind="${k}" transform="translate(${px(p[3])} ${py(p[2])}) scale(${unit})"><circle r="11" fill="var(--panel)" stroke="var(--red)" stroke-width="1.8"/><g transform="translate(-6.8 -6.8) scale(.85)" color="var(--main)" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${DRAW[ICON[k]]}</g></g>`).join("");
}
/* Student housing: every university hall, with its average price as a month */
const month = (h) => (h.week * 52) / 12, mine = (h) => !S.place && h.open.includes(S.uni);
const HOUSE = '<path d="M-5 0 0-4.600 5 0M-3.500-1V4.200h7V-1" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/>';
function houses(taken, box, k) {
  if (!S.halls || !halls) return ($("houses").innerHTML = "");
  const seen = halls.map((h, i) => [h, i, (px(h.lon) - box[0]) * k, (py(h.lat) - box[1]) * k]).filter((q) => q[2] > -30 && q[3] > -20 && q[2] < box[2] * k + 30 && q[3] < box[3] * k + 20);
  // Halls of the chosen university get their price label first. Where labels would overlap, a small house stays
  seen.sort((a, b) => (hall == b[0]) - (hall == a[0]) || mine(b[0]) - mine(a[0]) || (a[0].week || 9999) - (b[0].week || 9999));
  const small = [], big = [], used = [];
  for (const [h, i, x, y] of seen) {
    const text = h.week ? money(month(h)) + (h.only ? "*" : "") : "Price?", w = 30 + text.length * 7.6, free = !used.some((u) => Math.abs(u[0] - x) < (u[2] + w) / 2 + 2 && Math.abs(u[1] - y) < 25);
    const over = h.week && month(h) > S.fr, own = mine(h), ink = own ? "var(--onmain)" : over ? "var(--redt)" : "var(--main)", fill = own ? (over ? "var(--redt)" : "var(--main)") : "var(--panel)", edge = own ? "var(--panel)" : ink;
    const open = `<g class="hall" data-h="${i}" transform="translate(${px(h.lon)} ${py(h.lat)}) scale(${unit})" color="${ink}"><title>${esc(h.name)}, ${esc(h.uni)}</title>`;
    if (free) { used.push([x, y, w]); taken.push([x, y, w / 2]); big.push(`${open}<rect x="${-w / 2}" y="-12" width="${w}" height="24" rx="12" fill="${fill}" stroke="${h == hall ? "var(--red)" : edge}" stroke-width="${h == hall ? 3.5 : 1.8}"/><g transform="translate(${-w / 2 + 14} .5)">${HOUSE}</g><text x="${-w / 2 + 23}" y="4.600">${text}</text></g>`); }
    else small.push(`${open}<circle r="8" fill="${fill}" stroke="${edge}" stroke-width="1.500"/><g transform="translate(0 .3) scale(.75)">${HOUSE}</g></g>`);
  }
  $("houses").innerHTML = small.join("") + big.reverse().join("");
}
const HOW = { beds: (h) => `Median of its ${h.beds} beds`, types: () => "Median of its room types", range: () => "Only the lowest and highest price are published, so this is halfway", one: () => "The one price the university lists" };
function showHall(i) {
  hall = halls[i]; pick = null; const h = hall, box = $("sel"), c = nearestCell(h), cost = (v) => (v == null ? "?" : v > 900 ? "90+ min" : Math.round(v) + " min");
  $("route").innerHTML = ""; TAGS = []; paint(); view(); box.hidden = false;
  box.innerHTML = `<button class="close" id="shut" aria-label="Close">×</button><h2>${esc(h.name)}</h2><p class="hint">${esc(h.uni)}${mine(h) ? ", open to you" : ""}</p>
<div class="trio"><div><b>${h.week ? money(month(h)) : "?"}</b>a month</div><div><b>${cost(c?.b)}</b>by bike</div><div><b>${cost(c?.t)}</b>transit</div></div>
${h.week ? `<p><b>${money(h.week)} a week</b>${h.low != h.high ? `, from ${money(h.low)} to ${money(h.high)}` : ""}.${h.q1 && h.q1 != h.q3 ? ` Half of the beds cost ${money(h.q1)} to ${money(h.q3)}.` : ""} ${HOW[h.how](h)}, ${esc(h.year)}.${h.catered ? " Meals are included, so compare it with rent plus food." : ""}</p>` : ""}
<p class="hint" style="margin-top:8px">${h.note ? esc(h.note) + ". " : ""}${h.near ? "Its place on the map is approximate. " : ""}Bills are included. The month is 52 weeks shared over 12, but most contracts run 38 to 51 weeks.</p>
<div class="links"><a href="https://www.google.com/search?q=${encodeURIComponent(h.name + " " + h.uni + " university accommodation London")}" target="_blank" rel="noopener">Find this hall online</a></div>`;
  $("shut").onclick = () => { hall = null; box.hidden = true; view(); };
}
function hallList() {
  $("hallSwitch").setAttribute("aria-checked", !!S.halls); $("hallKey").hidden = $("hallTable").hidden = !(S.halls && halls); if (!S.halls || !halls) return;
  $("hallKey").innerHTML = `<b>Median rent as a month.</b> Red is above ${money(S.fr)}.${S.place ? "" : " Filled is open to you."} * Discounted rooms only.`;
  const own = halls.filter(mine), list = (allHalls || !own.length ? halls : own).map((h) => [h, halls.indexOf(h), nearestCell(h)]).sort((a, b) => (a[0].week || 9999) - (b[0].week || 9999));
  $("hallH").textContent = allHalls || !own.length ? `Student housing, all ${halls.length} halls` : `Student housing open to ${goal().split(",")[0]} students`;
  $("hallRows").innerHTML = list.map(([h, i, c]) => `<tr><td data-l="Hall"><button data-h="${i}">${esc(h.name)}</button></td><td data-l="Run for">${esc(h.uni)}</td><td data-l="A week">${h.week ? money(h.week) : "Not found"}</td><td data-l="As a month">${h.week ? money(month(h)) + (h.only ? "*" : "") : "Not found"}</td><td data-l="Cycling">${c ? Math.round(c.b) + " min" : "?"}</td><td data-l="Transit">${c ? (c.t > 900 ? "90+" : c.t) + " min" : "?"}</td></tr>`).join("");
  $("hallMore").hidden = !own.length; $("hallMore").textContent = allHalls ? "Show only the ones open to me" : `Show all ${halls.length} halls`;
}
$("hallSwitch").onclick = async () => { S.halls = !S.halls; if (!S.halls && hall) { hall = null; $("sel").hidden = true; } if (S.halls) try { await hallData(); } catch { S.halls = false; say("The student housing did not load. Try again."); } hallList(); view(); store.set("fml-last-5", S); };
$("hallRows").onclick = (e) => { const i = e.target.dataset.h; if (i == null) return; Z = { x: px(halls[i].lon), y: py(halls[i].lat), k: 3 }; showHall(+i); document.querySelector(".map").scrollIntoView({ block: "center" }); };
$("hallMore").onclick = () => { allHalls = !allHalls; hallList(); };

// The best hexagon of the best area, the one that comes first in the list
let BEST = null;
function bestOne() {
  const g = {}; for (const c of D.cells) if (c.ok) (g[c.area] ??= []).push(c);
  const first = Object.values(g).sort((a, b) => mean(b.map((c) => c.s)) - mean(a.map((c) => c.s)))[0]; return first ? first.reduce((a, c) => (c.s > a.s ? c : a)) : null;
}
const only = () => S.only.transit || S.only.bike || !!scene();
function paint() {
  let n = 0, half = 0, few = 0; const names = new Set(); BEST = bestOne(); const gold = only() ? null : BEST; $("bestKey").hidden = !gold; $("bestHex").setAttribute("points", gold && gold != pick ? hex(gold) : "");
  [...$("hx").children].forEach((e, i) => { const c = D.cells[i]; if (c.ok) { n++; names.add(c.area); } else if (c.near) c.few ? few++ : half++; e.style.fill = c == gold ? "var(--best)" : shade(c); e.style.fillOpacity = (only() ? 0.92 : c.ok ? 0.92 : c.near ? 0.55 : 0.22) * (S.base == "amenities" && !scene() && c != pick ? (pick ? 0.3 : 0.6) : 1); e.style.stroke = c == pick || ROOM?.cells.includes(c) ? "var(--red)" : c.ok || only() ? "var(--rim)" : "var(--grid)"; e.style.strokeWidth = c == pick ? 4 : ROOM?.cells.includes(c) ? 2 : ""; });
  $("ticks").innerHTML = shown()[4].map((t) => `<span>${t}</span>`).join("");
  $("oTransit").checked = S.only.transit; $("oBike").checked = S.only.bike;
  $("scenes").hidden = S.mode != "score"; for (const b of $("scenes").children) b.setAttribute("aria-pressed", b.dataset.s == scene());
  $("count").innerHTML = scene() ? `<b>${SCENE[S.scene][0]}</b>, whatever the rent or the trip. <span class="more">Each dot is a ${SCENE[S.scene][1]}. Zoom in to read the scores.</span>` : only() ? `<b>${S.only.transit && S.only.bike ? "Fastest trip" : S.only.bike ? "Cycling time" : "Transit time"}</b>, whatever the rent or the places.` : n ? `<b>${names.size}</b> ${names.size == 1 ? "area fits" : "areas fit"}. ${half + few ? `<span class="more">Paler hexagons also fit your trip and rent, but ${[half ? `${half} ${half == 1 ? "misses" : "miss"} a place you chose` : "", few ? `${few} ${few == 1 ? "has" : "have"} few homes` : ""].filter(Boolean).join(" and ")}.</span>` : pick ? "" : '<span class="more">Tap a bright hexagon to look closer.</span>'}` : half + few ? lacking() : "Nothing fits yet. Try a higher rent or a longer trip.";
}

// When the trip and the rent fit somewhere but the places do not, say which place is missing and the most there is
function lacking() {
  const near = D.cells.filter((c) => c.near && !c.few), few = near.length ? wants().map((k) => [k, Math.max(...near.map((c) => have(c, k)))]).filter(([k, n]) => n < S.need[k]) : [];
  if (!near.length) return "Paler ones fit your trip and rent, but have few homes.";
  return few.length ? `No area within your rent and trip has ${few.map(([k]) => `<b>${esc(amount(S.need[k], k))}</b>`).join(" or ")}. The most is ${few.map(([k, n]) => (n ? esc(amount(n, k)) : "none")).join(" and ")}.` : "No area within your rent and trip has all your places together. Ask for fewer, or let one be missing.";
}

/* Selected hexagon */
const TRAINS = { GWR: "GWR train", WMT: "London Northwestern train", c2c: "c2c train", Southeastern: "Southeastern train", Southern: "Southern train", Thameslink: "Thameslink train", "Greater Anglia": "Greater Anglia train", "Great Northern": "Great Northern train", "Chiltern Railways": "Chiltern train", "South Western Railway": "South Western train" };
const lineName = (l) => (l[1] == 0 ? "Bus " + l[0] : l[1] == 2 ? "DLR" : l[1] == 3 ? "Tram" : TRAINS[l[0]] || l[0] + " line");
const either = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " or " + a.at(-1) : a[0]);
// "Bus 68, 188 or 1": every line that does the same step
const stepName = (s, most = 6) => { const all = [s[0], ...(s[4] || [])].slice(0, most); return s[1] == 0 ? "Bus " + either(all) : either([...new Set(all.map((l) => lineName([l, s[1]]).replace(/ (line|train)$/, "")))]) + (/ (line|train)$/.exec(lineName(s))?.[0] || ""); };
const LINE = { Bakerloo: "#b26300", Central: "#dc241f", Circle: "#ffc80a", District: "#007d32", "Hammersmith & City": "#f589a6", Jubilee: "#6c757b", Metropolitan: "#9b0058", Northern: "#1d1d1b", Piccadilly: "#0019a8", Victoria: "#0098d8", "Waterloo & City": "#76d0bd", Elizabeth: "#60399e", DLR: "#00827f", Tram: "#4a9a22", Lioness: "#faa61a", Mildmay: "#0077ad", Suffragette: "#3f9d56", Weaver: "#823a62", Windrush: "#d61a00" };
const lineColour = (s) => (s[1] == 0 ? "#c8302a" : LINE[s[0]] || "#46566b"), darkText = (c) => ["#ffc80a", "#f589a6", "#76d0bd", "#faa61a"].includes(c);
const goal = () => (S.place ? S.place.name : D.universities.find((u) => u[0] == S.uni)[1]);
const spareroom = (d) => `https://www.spareroom.co.uk/flatshare/search.pl?search=${encodeURIComponent(d + ", London")}&flatshare_type=offered&miles_from_max=1&max_rent=${S.fr}&per=pcm&action=search`;
const google = (c, mode) => `https://www.google.com/maps/dir/?api=1&origin=${c.lat},${c.lon}&destination=${T.lat},${T.lon}&travelmode=${mode}`;
const plain = (d) => d.replace(/^([A-Z]+\d+)[A-Z]$/, "$1");
let opened = "";
// Walking joins the card when it is in use and takes an hour at most
const onFoot = (c) => S.useWalk && c.w <= 60, footText = (m) => (m > 60 ? "Over 60" : m);
function detail() {
  if (hall) return showHall(halls.indexOf(hall)); const c = pick, box = $("sel"); box.hidden = !c; $("route").innerHTML = ""; TAGS = []; tags(); if (!c) return dots();
  const e = (v) => (v == null ? "over 90" : Math.round(electric(v))), steps = T.steps[c.i];
  const near = (k) => { if (!places) return ""; const id = D.kinds.indexOf(k); return places.places.filter((p) => p[0] == id && p[1]).map((p) => [Math.hypot((p[2] - c.lat) * KY, (p[3] - c.lon) * KX) * 1.27, p[1]]).filter((p) => p[0] < S.walk * 75).sort((a, b) => a[0] - b[0]).slice(0, 5).map((p) => `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p[1] + ", " + c.area + ", London " + plain(c.district))}" target="_blank" rel="noopener">${esc(p[1])}</a>`).join(", "); };
  const h = D.history[c.borough] || D.history.E09000033, g = D.growth[c.borough] ?? 0.02, paid = PAID[c.district]?.room || PAID[plain(c.district)]?.room, fold = (id, t, body) => `<details data-d="${id}"${opened == id ? " open" : ""}><summary>${t}</summary>${body}</details>`;
  box.innerHTML = `<button class="close" id="shut" aria-label="Close">×</button><h2>${esc(c.area)}</h2><p class="hint">${esc(c.district)}, to ${esc(goal())}</p>${c.few ? '<p class="hint">Mostly park, offices or campus, so few rooms are found here.</p>' : ""}
<div class="trio${onFoot(c) ? " four" : ""}"><div><b>${c.rent ? money(c.rent) : "?"}</b>${RENTS[S.rb][1]}</div><button data-show="bike" aria-pressed="${S.show == "bike"}"><b>${Math.round(c.b)} min</b>by bike</button><button data-show="transit" aria-pressed="${S.show == "transit"}"><b>${c.t > 900 ? "90+" : c.t} min</b>transit</button>${onFoot(c) ? `<button data-show="walk" aria-pressed="${S.show == "walk"}"><b>${c.w} min</b>on foot</button>` : ""}</div><div class="trip" id="trip"></div>${c.alone[1] ? `<div class="alone"><b>This trip depends on one bus, the ${esc(c.alone[1])}</b>, about every ${c.alone[2]} min. It takes ${c.usual} min on a normal day, and we add ${c.alone[0]} because one missing bus costs you a whole gap.<span id="without"></span></div>` : ""}
${fold("go", "Getting there", `<table><tr><td>Bike, quiet route<small>${T.km[c.i]} km</small></td><td>${e(T.quiet[c.i])} min</td></tr><tr><td>Bike, main roads<small>${T.kmd[c.i]} km</small></td><td>${e(T.direct[c.i])} min</td></tr><tr><td>Walking<small>${((c.w * 75) / 1000).toFixed(1)} km</small></td><td>${footText(c.w)} min</td></tr><tr><td>Transit at peak, normal day<small>${esc(steps.map((s) => `${stepName(s)} from ${s[2]} to ${s[3]}`).join(", then ")) || "Walk"}</small></td><td>${T.peak[c.i] ?? "90+"} min</td></tr><tr><td>Transit off peak, normal day</td><td>${T.off[c.i] ?? "90+"} min</td></tr><tr><td>Direct lines<small>${esc(c.l.slice(0, 8).map((l) => `${lineName(l)}, ${l[2]} min walk, ${Math.round(l[3])} an hour`).join("; ")) || "None close by"}</small></td><td>${c.l.length}</td></tr></table>`)}
${fold("near", `Within ${S.walk} minutes on foot`, `<table>${wants().map((k) => `<tr><td>${esc(label(k))}<small>${PARKS[k] ? esc(inReach(c, k).slice(0, 5).map((q) => `${D.parks[q[0]][0]}, ${q[1]} min${D.parks[q[0]][4] ? " (Grade " + D.parks[q[0]][4] + ")" : ""}`).join("; ")) : near(k)}</small></td><td class="${have(c, k) < S.need[k] ? "miss" : ""}">${have(c, k)}</td></tr>`).join("") || "<tr><td>Add what you care about in My 15 minute city.</td><td></td></tr>"}</table><p class="hint" style="padding-bottom:8px">The nearest five. Tap a name for its stars and reviews on Google Maps.</p>${sceneFacts(c)}`)}
${fold("rent", "Rent here", c.rent ? `<p>We estimate that half of rooms cost less than <b>${money(c.mid)}</b>, bills included. The middle half goes from ${money(c.box[1])} to ${money(c.box[2])}, and the average is ${money(c.avg)}.</p>${whiskers(c)}<p>The median could be about ${money(c.mid * (1 + g / 2) ** 0.75)} by August 2027.</p>${spark(c, h)}<p>${paid ? `People in ${esc(plain(c.district))} told us they pay ${money(paid.median)}, from ${paid.n} answers.` : `Nobody has shared enough for ${esc(plain(c.district))} yet.`} <button class="link" id="toPay">Add what you pay</button></p>` : "<p>Not enough data here.</p>")}
<div class="links"><a href="${esc(spareroom(c.district))}" target="_blank" rel="noopener">Rooms up to ${money(S.fr)} on SpareRoom</a><a href="${esc(google(c, "bicycling"))}" target="_blank" rel="noopener">This ride in Google Maps</a><a href="${esc(google(c, "transit"))}" target="_blank" rel="noopener">Transit in Google Maps</a></div>`;
  $("shut").onclick = () => { pick = null; paint(); detail(); view(); };
  box.querySelectorAll("details").forEach((d) => (d.ontoggle = () => { if (d.open) { opened = d.dataset.d; box.querySelectorAll("details").forEach((o) => o != d && (o.open = false)); } else if (opened == d.dataset.d) opened = ""; }));
  box.querySelectorAll("[data-show]").forEach((b) => (b.onclick = () => { S.show = b.dataset.show; store.set("fml-last-5", S); detail(); $("sel").querySelector(`[data-show="${S.show}"]`).focus(); }));
  if ($("toPay")) $("toPay").onclick = () => tab("pay");
  route(); without(); dots();
}
// Density of coffee shops and pubs around the chosen hexagon, next to the middle hexagon of London
const middling = {};
function sceneFacts(c) {
  return Object.keys(SCENE).filter((k) => k in S.need || (k == "coffee" && "cafe" in S.need) || scene() == k).map((k) => {
    const i = D.kinds.indexOf(k), [score, close, dense, group, minutes, name] = c[k], [title] = SCENE[k], many = k == "pub" ? "Pubs and bars" : "Coffee shops";
    if (!group) return `<div class="brew"><b>${title} 0</b><p class="hint">None within 15 minutes on foot.</p></div>`;
    middling[k] ??= [(q) => q.n[i][0], (q) => q.n[i][2], (q) => q[k][3] || 0].map((f) => { const v = D.cells.filter((q) => !q.few).map(f).sort((a, b) => a - b); return v[v.length >> 1]; });
    const row = (t, sub, v, u) => `<tr><td>${t}${sub ? `<small>${sub}</small>` : ""}</td><td>${v}</td><td>${u}</td></tr>`;
    return `<div class="brew"><b>${title} ${score} out of 100</b><p class="hint">${score > 98 ? "Among the highest in London." : `Higher than ${score}% of London's hexagons with homes.`} Closeness ${close}, density ${dense}.</p>
<table><tr><th>${many}</th><th>Here</th><th>Usual</th></tr>${row("Within 5 min", "", c.n[i][0], middling[k][0])}${row("Within 15 min", "", c.n[i][2], middling[k][1])}${row("Most within 150 m", `${name ? `Around ${esc(name)}, ` : ""}${minutes} min on foot`, group, middling[k][2])}</table></div>`;
  }).join("");
}
// Box and whisker of room rents: box from 25% to 75%, line at the median, whiskers from 10% to 90%
function whiskers(c) {
  const [a, b, d, e] = c.box, lo = Math.min(a, S.fr) - 40, hi = Math.max(e, S.fr) + 40, X = (v) => 8 + ((v - lo) / (hi - lo)) * 276, far = Math.abs(X(S.fr) - X(c.mid)) > 2;
  const label = (v, y, t, at = "middle") => `<text x="${Math.max(20, Math.min(272, X(v)))}" y="${y}" text-anchor="${at}">${t}</text>`;
  return `<svg class="box" viewBox="0 0 292 92" role="img" aria-label="Room rents: 10% below ${money(a)}, 25% below ${money(b)}, half below ${money(c.mid)}, 75% below ${money(d)}, 90% below ${money(e)}. Your limit is ${money(S.fr)}"><path d="M${X(a)} 44H${X(b)}M${X(d)} 44H${X(e)}M${X(a)} 36v16M${X(e)} 36v16" fill="none" stroke="var(--main)" stroke-width="2.500" stroke-linecap="round"/><rect x="${X(b)}" y="30" width="${X(d) - X(b)}" height="28" rx="6" fill="var(--t3)" stroke="var(--main)" stroke-width="2.500"/><path d="M${X(c.mid)} 30v28" stroke="var(--main)" stroke-width="5"/>${far ? `<path d="M${X(S.fr)} 20v44" stroke="var(--red)" stroke-width="2.500" stroke-dasharray="4 4"/>` : ""}${label(S.fr, 13, "Your limit " + money(S.fr), X(S.fr) < 60 ? "start" : X(S.fr) > 230 ? "end" : "middle").replace("<text", '<text style="fill:var(--redt)"')}${label(b, 76, money(b), "end")}${label(d, 76, money(d), "start")}${label(b, 90, "25%", "end")}${label(d, 90, "75%", "start")}</svg>`;
}
function spark(c, h) {
  const v = h.map((r) => r * c.mid), lo = Math.min(...v) * 0.96, hi = Math.max(...v) * 1.02, X = (i) => 5 + (i / (v.length - 1)) * 278, Y = (a) => 58 - ((a - lo) / (hi - lo)) * 44;
  return `<svg viewBox="0 0 292 86" role="img" aria-label="Estimated rent since 2015"><path d="M${v.map((a, i) => X(i).toFixed(1) + " " + Y(a).toFixed(1)).join("L")}" fill="none" stroke="var(--t2)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${X(v.length - 1)}" cy="${Y(v.at(-1))}" r="5" fill="var(--red)"/><text x="4" y="79">2015: ${money(v[0])}</text><text x="286" y="79" text-anchor="end">Today</text></svg>`;
}
// The best trip on a day when the only bus does not come
function without() {
  const c = pick, box = $("without"); if (!box || !net) return;
  const period = S.time == "peak" ? "peak" : "offpeak", line = c.alone[1], key = [T.lat, T.lon, period, line].join("|");
  if (net.skey != key) { net.spare = Engine.transitTo(net.t, T.lat, T.lon, period, line); net.skey = key; }
  const minutes = Math.round(net.spare.minutes[c.i]), steps = Engine.transitSteps(net.t, net.spare, c.i).map((s) => stepName([s.line, s.mode, s.from, s.to, Engine.alsoRuns(net.t, s, period).filter((l) => l != line)], 3));
  box.textContent = minutes > 150 || !steps.length ? " There is no other good way." : ` Without it: ${minutes} min, ${steps.join(", then ")}.`;
}
// The trip drawn on the map, and the same trip in words in the card
function route() {
  if (!pick) return;
  const c = pick, chip = (text, colour, sub) => `<span class="leg" style="background:${colour};color:${darkText(colour) ? "#1c2e1f" : "#fff"}">${esc(text)}</span>${sub ? `<small>${esc(sub)}</small>` : ""}`;
  const l = (d, colour, w, x = "") => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" ${x}/>`, line = (d, colour) => l(d, "var(--panel)", 9) + l(d, colour, 5);
  TAGS = [];
  if (S.show == "bike") {
    const name = `Bike, ${S.style == "quiet" ? "quiet route" : "main roads"}, ${Math.round(c.b)} min`; $("trip").innerHTML = chip(name, "#2f5a38", `${(S.style == "quiet" ? T.km : T.kmd)[c.i]} km, unlocking and locking included`);
    if (!net) return tags();
    const key = T.lat + "|" + T.lon + "|" + S.style; if (net.key != key) { net.ride = Engine.cycleTo(net.c, T.lat, T.lon, S.style); net.key = key; }
    const way = Engine.cyclePath(net.c, net.ride, c.i); $("route").innerHTML = line(path([way]), "#2f5a38"); const m = way[way.length >> 1]; TAGS = [[m[0], m[1], name, "#2f5a38"]];
    return tags();
  }
  if (S.show == "walk" && onFoot(c)) {
    const name = `Walk, ${c.w} min`; $("trip").innerHTML = chip(name, "#56654c", `${((c.w * 75) / 1000).toFixed(1)} km`);
    if (!net) return tags();
    const key = T.lat + "|" + T.lon; if (net.wkey != key) { net.foot = Engine.walkTo(net.w, T.lat, T.lon); net.wkey = key; }
    const way = [[c.lon, c.lat], ...Engine.walkPath(net.w, net.foot, c.i), [T.lon, T.lat]];
    $("route").innerHTML = l(path([way]), "var(--panel)", 9) + l(path([way]), "#56654c", 5, 'stroke-dasharray="0.1 8"');
    return tags();
  }
  let steps = T.steps[c.i], drawn = null;
  if (net && steps.length) {
    const period = S.time == "peak" ? "peak" : "offpeak", key = T.lat + "|" + T.lon + "|" + period; if (net.tkey != key) { net.trip = Engine.transitTo(net.t, T.lat, T.lon, period); net.tkey = key; }
    const live = Engine.transitSteps(net.t, net.trip, c.i); if (live.length) { drawn = live; steps = live.map((s) => [s.line, s.mode, s.from, s.to, Engine.alsoRuns(net.t, s, period)]); }
  }
  $("trip").innerHTML = steps.map((s) => chip(stepName(s), lineColour(s), `${s[2]} to ${s[3]}`)).join("") || chip(c.t > 900 ? "No route found" : `Walk all the way, ${c.t} min`, "#56654c");
  const at = (q) => [net.t.x[q] / KX, net.t.y[q] / KY], walk = (a, b) => l(path([[a, b]]), "var(--panel)", 7) + l(path([[a, b]]), "var(--ink)", 3.5, 'stroke-dasharray="0.1 7"'), home = [c.lon, c.lat], end = [T.lon, T.lat];
  if (!drawn) { if (!steps.length && c.t < 900) $("route").innerHTML = walk(home, end); return tags(); }
  let from = home, dotted = "", solid = "";
  drawn.forEach((s, i) => { const way = s.path.map(at), colour = lineColour(steps[i]); dotted += walk(from, way[0]); solid += line(path([way]), colour); from = way.at(-1); const j = (way.length - 1) >> 1, m = way.length % 2 ? way[j] : [(way[j][0] + way[j + 1][0]) / 2, (way[j][1] + way[j + 1][1]) / 2]; TAGS.push([m[0], m[1], stepName(steps[i], 4), colour]); });
  $("route").innerHTML = dotted + walk(from, end) + solid; tags();
}
// Name labels of the drawn trip keep the same size at every zoom, and step aside when they would overlap
function tags() {
  const used = [];
  $("tags").innerHTML = TAGS.map(([x, y, text, colour]) => { const X = px(x) / unit, w = text.length * 7.9 + 24; let Y = py(y) / unit; while (used.some((u) => Math.abs(u[0] - X) < (u[2] + w) / 2 + 4 && Math.abs(u[1] - Y) < 30)) Y += 31; used.push([X, Y, w]); return `<g transform="translate(${X * unit} ${Y * unit}) scale(${unit})"><rect x="${-w / 2}" y="-14" width="${w}" height="28" rx="14" fill="${colour}" stroke="var(--panel)" stroke-width="2.500"/><text y="5" text-anchor="middle" style="fill:${darkText(colour) ? "#1c2e1f" : "#fff"}">${esc(text)}</text></g>`; }).join("");
}

/* Ranking */
const COL = ["Area", "Room estimate", "Cycling", "Transit", "Walking", "Direct lines", "Your 15 minutes", "Match"];
function rowOf(name, C, now) {
  const count = {}; C.forEach((c) => c.l.forEach((l) => { const k = l[1] + "|" + l[0]; count[k] = (count[k] || 0) + 1; }));
  const lines = Object.keys(count).filter((k) => count[k] >= C.length / 2).map((k) => lineName([k.slice(2), +k[0]])).sort((a, b) => a.startsWith("Bus") - b.startsWith("Bus")), r = C.filter((c) => c.rent).map((c) => c.rent), nb = "\u00a0min";
  return { Area: name, "Room estimate": r.length ? money(Math.round(mean(r) / 5) * 5) : "No data", Cycling: Math.round(mean(C.map((c) => c.b))) + nb, Transit: Math.round(mean(C.map((c) => c.t))) + nb, Walking: footText(Math.round(mean(C.map((c) => c.w)))) + nb, "Direct lines": lines.slice(0, 6).join(", ") + (lines.length > 6 ? ` and ${lines.length - 6} more` : "") || "Varies by street", "Your 15 minutes": wants().map((k) => `${label(k)} ${Math.round(mean(C.map((c) => have(c, k))))}`).join(", ") || "Nothing chosen", Match: String(Math.round(mean(C.map((c) => c.s)))), now, s: mean(C.map((c) => c.s)), cells: C };
}
// Whole numbers that add up to the total, and none above its cap
function whole(parts, total, cap = {}) {
  const out = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.floor(v + 1e-9)])); let left = total - Object.values(out).reduce((t, v) => t + v, 0);
  for (const k of Object.keys(parts).sort((a, b) => parts[b] - Math.floor(parts[b] + 1e-9) - (parts[a] - Math.floor(parts[a] + 1e-9)))) if (left > 0 && out[k] < (cap[k] ?? 1e9)) { out[k]++; left--; }
  return out;
}
/* Where the match of an area comes from. Each part is a bar as long as its weight, filled with the points it got */
const WHY = new Set(), PART = { rent: ["Rent", "var(--red)"], bike: ["Cycling", "var(--bike)"], transit: ["Transit", "var(--transit)"], walk: ["Walking", "var(--foot)"], places: ["My places", "var(--main)"] };
function whyRow(r) {
  const w = weights(), keys = Object.keys(PART).filter((k) => ON[k]() && w[k] > 0.5).sort((a, b) => w[b] - w[a]), got = Object.fromEntries(keys.map((k) => [k, mean(r.cells.map((c) => points(c, w)[k]))]));
  const max = whole(Object.fromEntries(keys.map((k) => [k, w[k]])), 100), pts = whole(got, +r.Match, max), most = Math.max(...keys.map((k) => max[k]));
  const min = (f) => Math.round(mean(r.cells.map(f))), all = r.cells.every((c) => c.fm > 0.999);
  const says = { rent: () => `${r["Room estimate"]}, your limit is ${money(S.fr)}`, bike: () => `${min((c) => c.b)} min, your limit is ${S.fb}`, transit: () => `${min((c) => c.t)} min, your limit is ${S.ft}`, walk: () => `${min((c) => c.w)} min, your limit is ${S.fw}`, places: () => (all ? `Everything you asked for within ${S.walk} minutes` : `Some of what you asked for is missing within ${S.walk} minutes`) };
  const icon = (k) => (k == "rent" ? "<b>£</b>" : `<svg viewBox="0 0 24 24" aria-hidden="true">${document.querySelector(`#${{ bike: "d-bike", transit: "d-transit", walk: "d-walk", places: "d-city" }[k]} summary svg`).innerHTML}</svg>`);
  const lost = [...keys].sort((a, b) => max[b] - pts[b] - (max[a] - pts[a]))[0], first = keys.filter((k) => max[k] == most).map((k) => PART[k][0].toLowerCase()), names = first.length > 1 ? first.slice(0, -1).join(", ") + " and " + first.at(-1) : first[0];
  const text = `You gave the most weight to <b>${names}</b>${first.length > 1 ? "" : `, and it gets ${pts[keys[0]]} of its ${max[keys[0]]} points here`}. ${max[lost] - pts[lost] > 0 && lost == keys[0] && first.length == 1 ? "That is also where it loses the most." : max[lost] - pts[lost] > 0 ? `This area loses the most on <b>${PART[lost][0].toLowerCase()}</b>, ${max[lost] - pts[lost]} ${max[lost] - pts[lost] == 1 ? "point" : "points"}.` : "It loses no points."}`;
  return `<tr class="whyrow" data-why="${esc(r.Area)}"><td colspan="${COL.length}"><div class="whyin"><p>${text}</p>
<div class="whybar" role="img" aria-label="${r.Match} points out of 100">${keys.map((k) => `<i style="flex:${max[k]} 1 0;--c:${PART[k][1]};--f:${(100 * pts[k]) / max[k]}%"></i>`).join("")}</div><p class="whysum"><b>${r.Match}</b> points out of 100</p>
<ul>${keys.map((k) => `<li style="--c:${PART[k][1]}"><span class="whyicon">${icon(k)}</span><span class="whytext"><b>${PART[k][0]}</b><small>${says[k]()}</small></span><span class="whytrack"><i style="width:${(100 * max[k]) / most}%;--f:${(100 * pts[k]) / max[k]}%"></i></span><span class="whypts"><b>${pts[k]}</b> of ${max[k]}</span></li>`).join("")}</ul>
<p class="whynote">Longer bars weigh more for you. The solid part is what the area earned: nearly all the points well inside your limit, 80% right at it, and half about 15% over it.${S.useWalk && S.join != "all" ? " Your easiest way to travel also counts for walking." : ""} <button type="button" data-tune>Change the weights</button></p></div></td></tr>`;
}
// Opening or closing one: the rows below slide, and the page is laid out only once
function disaggregate(area) {
  const button = (a) => [...$("rows").querySelectorAll("[data-m]")].find((b) => b.dataset.m == a), row = button(area).closest("tr"), open = !WHY.has(area), below = () => { const all = [...$("rows").children]; return [...all.slice(all.indexOf(row) + 2), $("more")]; };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, time = { duration: 260, easing: "cubic-bezier(.2,.8,.3,1)", fill: "both" }, b = button(area);
  const name = () => { b.setAttribute("aria-expanded", open); b.dataset.tip = open ? "Back to the short view" : "Disaggregate the results"; };
  if (open) { WHY.add(area); row.insertAdjacentHTML("afterend", whyRow(rows.find((r) => r.Area == area))); } else WHY.delete(area);
  name(); const box = row.nextElementSibling, h = box.offsetHeight; if (calm) return open || box.remove();
  const runs = below().map((e) => e.animate({ transform: open ? [`translateY(${-h}px)`, "translateY(0)"] : ["translateY(0)", `translateY(${-h}px)`] }, time));
  runs.push(box.firstElementChild.animate({ clipPath: open ? ["inset(0 0 100% 0 round 14px)", "inset(0 0 0 0 round 14px)"] : ["inset(0 0 0 0 round 14px)", "inset(0 0 100% 0 round 14px)"] }, time));
  setTimeout(() => { if (!open) box.remove(); runs.forEach((r) => r.cancel()); }, 270);
}
function rank() {
  const g = {}; D.cells.filter((c) => c.ok).forEach((c) => (g[c.area] ??= []).push(c));
  rows = Object.entries(g).map(([a, C]) => rowOf(a, C)).sort((a, b) => b.s - a.s);
  const shown = rows.slice(0, showAll ? 999 : 12);
  $("rows").innerHTML = shown.map((r) => `<tr${r.now ? ' class="now"' : !only() && r.Area == BEST?.area ? ' class="best"' : ""}>${COL.map((k) => `<td data-l="${k}">${k == "Area" && !r.now ? `<button data-a="${esc(r[k])}">${esc(r[k])}</button>` : k == "Match" ? `<button type="button" data-m="${esc(r.Area)}" aria-expanded="${WHY.has(r.Area)}" aria-label="Match ${r[k]}, disaggregate the results" data-tip="${WHY.has(r.Area) ? "Back to the short view" : "Disaggregate the results"}">${r[k]}</button>` : esc(r[k])}</td>`).join("")}</tr>${WHY.has(r.Area) ? whyRow(r) : ""}`).join("") || '<tr><td colspan="8">No area fits all of this. Raise your rent or a travel time, or let one thing be missing.</td></tr>';
  $("rankh").textContent = rows.length ? `${rows.length} ${rows.length == 1 ? "area fits" : "areas fit"}, for ${goal()}` : "No area fits yet"; $("amth").textContent = `Within ${S.walk} minutes`;
  $("more").hidden = rows.length <= 12; $("more").textContent = showAll ? "Show the first 12" : `Show all ${rows.length}`;
}
$("rows").onclick = (e) => { const m = e.target.dataset.m; if (m) return disaggregate(m); if ("tune" in e.target.dataset) { if (!S.adv) { advanced(); draw(); } fold($("d-match"), true); return setTimeout(() => $("d-match").scrollIntoView({ block: "center", behavior: "smooth" }), 280); }
  const a = e.target.dataset.a; if (!a) return; pick = D.cells.filter((c) => c.area == a && c.ok).sort((x, y) => y.s - x.s)[0]; Z = { x: (px(pick.x) + px(T.lon)) / 2, y: (py(pick.y) + py(T.lat)) / 2, k: 2.6 }; view(); paint(); detail(); document.querySelector(".map").scrollIntoView({ block: "center" }); };
$("more").onclick = () => { showAll = !showAll; rank(); };

/* Controls */
const seg = (id, options, key) => { $(id).innerHTML = options.map(([v, l, tip]) => `<button class="btn" data-v="${v}" aria-pressed="${S[key] == v}"${tip ? ` data-tip="${tip}" aria-description="${tip}"` : ""}>${l}</button>`).join(""); $(id).onclick = (e) => { const v = e.target.dataset.v; if (v == null) return; S[key] = key == "walk" ? +v : v; if (key == "style") S.show = "bike"; if (key == "time") S.show = "transit"; draw(); $(id).querySelector(`[data-v="${v}"]`).focus(); }; };
// Past the highest typical rent, or past the longest trip, a higher limit adds no new places
function limits() {
  const rent = Math.max(...D.cells.map((c) => c.rent || 0)), trip = Math.max(...D.cells.map((c) => (c.t < 900 ? c.t : 0))), ride = Math.ceil(Math.max(...D.cells.map((c) => (c.b < 900 ? c.b : 0)))), foot = Math.max(...D.cells.map((c) => (c.w < 900 ? c.w : 0)));
  for (const [id, mark] of [["fr", rent], ["ft", trip], ["fb", ride], ["fw", foot]]) { const e = $(id), part = (v) => (v - e.min) / (e.max - e.min); e.style.setProperty("--p", part(S[id])); e.style.setProperty("--m", mark < +e.max ? part(mark) : 2); }
  $("pr").hidden = S.fr <= rent; $("pr").innerHTML = `<b>No area has a ${{ median: "median rent", average: "average rent", low: "lower 25% rent", high: "higher 75% rent" }[S.rb]} above ${money(rent)}</b>, so going higher adds no new areas. Individual listings can still cost more.`;
  $("pt").hidden = S.ft <= trip; $("pt").innerHTML = `<b>No trip to ${esc(goal())} takes longer than ${trip} min</b> on this map, so going higher adds no new areas. On a bad day a single trip can still take longer.`;
}
function controls() {
  seg("rb", Object.entries(RENTS).map(([k, r]) => [k, r[0]]), "rb"); $("rbh").textContent = RENTS[S.rb][2];
  seg("style", [["quiet", "Quiet route", "This option gives the roads often suggested by mapping services, which follow quieter and safer roads at the expense of travel time."], ["direct", "Main roads", "The fastest path, often going through main avenues where there is more contact with cars."]], "style"); seg("time", [["peak", "Peak", "Weekday mornings, 7:30 to 9:30. Buses and trains come most often, but they are at their fullest."], ["off", "Off peak", "Weekday middays, 11:00 to 14:00. Calmer, and the tube is cheaper, but some lines come less often."]], "time"); seg("join", [["either", "Bike | Transit | Walking", "If this is selected, it takes the commute option that best fits your other choices. Only one has to be within its limit."], ["all", "All must fit", "If this is selected, all the commute options you use must fit their limits."]], "join"); seg("walk", D.steps.map((s) => [s, s + " min"]), "walk");
  document.body.classList.toggle("adv", S.adv); $("adv").setAttribute("aria-pressed", S.adv);
  // With fewer than two ways in use nothing is marked, and choosing brings all three back
  if (used().length < 2) for (const b of $("join").children) b.setAttribute("aria-pressed", "false");
  $("join").onclick = (e) => { const v = e.target.dataset.v; if (!v) return; S.join = v; if (used().length < 2) S.useBike = S.useTransit = S.useWalk = true; draw(); $("join").querySelector(`[data-v="${v}"]`).focus(); };
  $("walk").onclick = (e) => { const v = +e.target.dataset.v; if (!v) return; S.walk = v; const text = lower(); if (text) refuse("", text); draw(); $("walk").querySelector(`[data-v="${v}"]`).focus(); };
  $("need").innerHTML = wants().map((k) => needRow(k, S.need[k]) + note(k)).join(""); $("noAdd").innerHTML = wants().includes(NO.k) ? "" : note(NO.k);
  $("add").innerHTML = '<option value="">Choose from the list</option>' + Object.keys(KIND).filter((k) => !(k in S.need) && (!PARKS[k] || (k == "green" && !S.adv))).map((k) => `<option value="${k}">${k == "green" ? "Parks" : KIND[k][0]}</option>`).join("");
  for (const b of $("parks").children) b.setAttribute("aria-pressed", b.dataset.v in S.need);
  $("onePark").innerHTML = '<option value="">No park in particular</option>' + [...new Set(D.parks.filter((p) => p[4] || p[3] > 8).map((p) => p[0]))].sort().map((n) => `<option${n == S.park ? " selected" : ""}>${esc(n)}</option>`).join("");
  const w = weights();
  for (const k in USUAL) { $("w-" + k).value = Math.round(w[k]); $("w-" + k).disabled = !ON[k](); $("wo-" + k).textContent = ON[k]() ? Math.round(w[k]) + "%" : "Not used"; }
  $("presets").innerHTML = Object.entries(PRESET).map(([k, [n, v]]) => `<button class="btn" data-p="${k}" aria-pressed="${Object.keys(v).every((q) => v[q] == S.w[q])}">${n}</button>`).join("");
  if (!$("cares").contains(document.activeElement)) $("cares").innerHTML = wants().map((k) => `<label class="f"><span>${esc(label(k))}</span><output>${["Ignored", "Little", "Little", "Less", "Less", "Normal", "More", "More", "A lot", "A lot", "Most"][care(k)]}</output><input type="range" min="0" max="10" data-c="${k}" value="${care(k)}"></label>`).join("") || '<p class="hint">Choose places under My 15 minute city first.</p>';
  const now = Object.values(PRESET).find(([, v]) => Object.keys(v).every((q) => v[q] == S.w[q])); $("s-match").textContent = `${now ? now[0] : "Your own"}: ${[["rent", "rent"], ["bike", "bike"], ["transit", "transit"], ["walk", "walking"], ["places", "places"]].filter(([k]) => ON[k]()).map(([k, n]) => `${n} ${Math.round(w[k])}`).join(", ")}`;
  $("mode").innerHTML = Object.entries(MODES).map(([k, m]) => `<option value="${k}">${m[0]}</option>`).join(""); $("mode").value = S.mode;
  for (const i of ["fb", "ft", "fr", "fw"]) $(i).value = S[i]; for (const i of ["fd", "fe", "fm", "useBike", "useTransit", "useWalk"]) $(i).checked = S[i];
  $("ob").textContent = S.fb + " min"; $("ot").textContent = S.ft + " min"; $("ow").textContent = S.fw + " min"; $("s-walk").textContent = S.useWalk ? `Up to ${S.fw} min to ${goal()}` : "Not used"; $("or").textContent = money(S.fr); $("amh").textContent = $("toCity").textContent = `My ${S.walk} minute city`;
  $("s-bike").textContent = S.useBike ? `Up to ${S.fb} min, ${S.style == "quiet" ? "quiet route" : "main roads"}${S.fe ? ", electric" : ""}` : "Not used"; $("s-transit").textContent = S.useTransit ? `Up to ${S.ft} min, ${S.time == "peak" ? "peak" : "off peak"}` : "Not used";
  $("s-city").textContent = wants().map((k) => amount(S.need[k], k)).join(", ") || "Nothing chosen yet";
}
$("need").onclick = (e) => { const { k, d } = e.target.dataset; if (!k) return; if (d == "0") { delete S.need[k]; if (k == "mypark") S.park = ""; hush(); draw(); } else step(S.need, k, +d, () => draw(), $("need")); $("need").querySelector(`[data-k=${k}][data-d="${d}"]`)?.focus(); };
$("parks").onclick = (e) => { const v = e.target.dataset.v; if (!v) return; if (v in S.need) delete S.need[v]; else add(S.need, v); draw(); $("parks").querySelector(`[data-v="${v}"]`).focus(); };
$("onePark").onchange = () => { S.park = $("onePark").value; delete S.need.mypark; if (S.park && !add(S.need, "mypark")) S.park = ""; draw(); };
for (const k in USUAL) $("w-" + k).oninput = () => { reweigh(k, Math.min(95, +$("w-" + k).value)); draw(); };
$("presets").onclick = (e) => { const p = e.target.dataset.p; if (p) { S.w = { ...PRESET[p][1] }; draw(); $("presets").querySelector(`[data-p="${p}"]`).focus(); } };
$("cares").oninput = (e) => { const k = e.target.dataset.c; if (!k) return; S.k = { ...S.k, [k]: +e.target.value }; e.target.previousElementSibling.textContent = ["Ignored", "Little", "Little", "Less", "Less", "Normal", "More", "More", "A lot", "A lot", "Most"][S.k[k]]; draw(); };
$("add").onchange = () => { const k = $("add").value; if (KIND[k]) { add(S.need, k); draw(); } };
$("scenes").onclick = async (e) => { const k = e.target.dataset.s; if (!k) return; S.scene = scene() == k ? "" : k; if (S.scene) await placeData().catch(() => say("The dots did not load. The scores still show.")); draw(); view(); };
$("mode").onchange = () => { S.mode = $("mode").value; S.only = { transit: false, bike: false }; S.scene = ""; draw(); view(); };
// Travel time alone: every hexagon keeps its full colour, whatever the rent
for (const [id, k] of [["oTransit", "transit"], ["oBike", "bike"]]) $(id).onchange = () => { S.only = { ...S.only, [k]: $(id).checked }; S.mode = S.only.transit && S.only.bike ? "fastest" : S.only.transit ? "transit" : S.only.bike ? "bike" : "match"; S.scene = ""; draw(); view(); };
/* Dropdowns. The page is laid out once, in its final shape. Then the cards only slide and uncover, which stays smooth in every browser.
   What is below them, on a phone the map, takes its new place at once, behind the cards */
let folding = null;
function fold(card, open) {
  folding?.(); const side = document.querySelector(".side"), shut = open ? [...side.querySelectorAll("details.card[open]")].filter((d) => d != card) : [card];
  const movers = [...side.children].filter((e) => e.offsetParent), top = (e) => e.getBoundingClientRect().top;
  const before = movers.map(top), tall = new Map([card, ...shut].map((d) => [d, d.offsetHeight]));
  if (open) card.open = true;
  // A closing card already takes the height of its title, while its content is still seen below it
  for (const d of shut) { d.classList.add("shutting"); d.style.height = d.firstElementChild.offsetHeight + "px"; }
  const runs = [], play = (e, property, from, to) => runs.push(e.animate({ [property]: [from, to] }, { duration: 260, easing: "cubic-bezier(.2,.8,.3,1)", fill: "both" })), cut = (v) => `inset(0 0 ${v}px 0 round 20px)`;
  folding = () => { folding = null; for (const r of runs) r.cancel(); for (const d of shut) { d.open = false; d.style.height = ""; d.classList.remove("shutting"); } };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return folding();
  const now = movers.map(top); movers.forEach((e, i) => { if (Math.abs(before[i] - now[i]) > 0.5 && Math.min(before[i], now[i]) < innerHeight) play(e, "transform", `translateY(${before[i] - now[i]}px)`, "translateY(0)"); });
  if (open) play(card, "clipPath", cut(card.offsetHeight - tall.get(card)), cut(0));
  for (const d of shut) play(d, "clipPath", cut(d.offsetHeight - tall.get(d)), cut(0));
  const mine = folding, done = () => folding == mine && mine(); Promise.all(runs.map((r) => r.finished)).then(done, () => {}); setTimeout(done, 600);
}
for (const d of document.querySelectorAll("details.card")) { d.removeAttribute("name"); d.firstElementChild.onclick = (e) => { e.preventDefault(); folding?.(); fold(d, !d.open); }; }
$("toCity").onclick = () => { fold($("d-city"), true); $("d-city").querySelector("summary").focus({ preventScroll: true }); setTimeout(() => $("d-city").scrollIntoView({ block: "nearest", behavior: "smooth" }), 280); };
// Opening or changing a way to travel also draws that trip for the selected hexagon
const drawTrip = (k) => { S.show = k; store.set("fml-last-5", S); if (pick) detail(); };
for (const [id, k] of [["d-bike", "bike"], ["d-transit", "transit"], ["d-walk", "walk"]]) $(id).ontoggle = () => $(id).open && setTimeout(() => $(id).open && drawTrip(k), 300);
for (const i of ["fb", "ft", "fr", "fw"]) $(i).oninput = () => { S[i] = +$(i).value; draw(); };
for (const i of ["fd", "fe", "fm", "useBike", "useTransit", "useWalk"]) $(i).onchange = () => { S[i] = $(i).checked; if (i == "useBike" || i == "fe") S.show = "bike"; if (i == "useTransit" || i == "fd") S.show = "transit"; if (i == "useWalk") S.show = S.useWalk ? "walk" : "transit"; draw(); };
// The explanation of the four rents opens by passing over it, with the keyboard or with a tap
const rentTip = (show) => { $("rentTip").hidden = !show; $("rentInfo").setAttribute("aria-expanded", show); };
$("rentInfo").onpointerenter = (e) => { if (e.pointerType == "mouse") rentTip(true); };
$("rentInfo").onpointerleave = (e) => { if (e.pointerType == "mouse") rentTip(false); };
$("rentInfo").onfocus = () => { if ($("rentInfo").matches(":focus-visible")) rentTip(true); };
$("rentInfo").onblur = () => rentTip(false);
$("rentInfo").onclick = (e) => { if (e.pointerType != "mouse") rentTip($("rentTip").hidden); };
addEventListener("keydown", (e) => { if (e.key == "Escape") rentTip(false); });
$("bases").innerHTML = Object.entries(BASES).map(([k, b]) => `<button data-b="${k}"><svg viewBox="0 0 60 38" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${b[1]}</svg>${b[0]}</button>`).join("");
$("bases").onclick = (e) => { const b = e.target.closest("button")?.dataset.b; if (b) { S.base = b; setBase(); store.set("fml-last-5", S); } };
function draw() { controls(); measure(); limits(); roomCard(); paint(); if (S.halls && halls) view(); detail(); rank(); hallList(); store.set("fml-last-5", S); }

/* How many of each amenity can be asked for. "most" comes from the walking network, see analysis/14_most_amenities.py */
const NOUN = { pub: "pubs", cafe: "cafés", green: "parks", park: "parks over 2 hectares", stage: "theatres or music venues", gym: "gyms", doctor: "doctors" };
const SINGLE = { pub: "pub", cafe: "café", green: "park", park: "park over 2 hectares", listed: "historic listed park", stage: "theatre or music venue", climbing: "climbing gym", market: "market" };
const amount = (n, k) => (k == "mypark" ? S.park : `${n} ${n == 1 ? SINGLE[k] || ONE[k].toLowerCase() : NOUN[k] || KIND[k][0].toLowerCase()}`);
const alone = (k) => (k == "mypark" ? 1 : D.most[k][D.steps.indexOf(S.walk)][0]);
// The most that one hexagon with homes has of this kind, next to everything else that was chosen
function together(need, k) {
  const rest = Object.keys(need).filter((q) => q != k); if (S.fm || !rest.length) return alone(k);
  return Math.max(0, ...D.cells.filter((c) => !c.few && rest.every((q) => have(c, q) >= need[q])).map((c) => have(c, k)));
}
let NO = { k: null, text: "" }, noTimer;
const note = (k) => (NO.text && NO.k == k ? `<p class="nomore" role="alert">${esc(NO.text)}</p>` : "");
const hush = () => { clearTimeout(noTimer); NO = { k: null, text: "" }; };
function refuse(k, text, again) { clearTimeout(noTimer); NO = { k, text }; noTimer = setTimeout(() => { hush(); (again || controls)(); }, 7000); }
const why = (need, k, n) => { const all = alone(k), where = `within ${S.walk} minutes on foot`; return n > all ? `No area has ${all ? `more than ${amount(all, k)}` : amount(1, k).replace(/^1/, "a")} ${where}.` : `No area has ${amount(n, k)} together with your other places ${where}. ${together(need, k) ? `The most is ${together(need, k)}.` : ""}`; };
const needRow = (k, n) => `<div class="nrow" data-row="${k}"><span>${esc(label(k))}</span>${k == "mypark" ? "<i></i><i></i><i></i>" : `<button class="btn" data-k="${k}" data-d="-1" aria-label="Fewer ${KIND[k][0]}">−</button><b>${n}</b><button class="btn" data-k="${k}" data-d="1" aria-label="More ${KIND[k][0]}">+</button>`}<button class="btn x" data-k="${k}" data-d="0" aria-label="Remove ${KIND[k][0]}">×</button></div>`;
const shake = (box, k) => box.querySelector(`[data-row="${k}"]`)?.classList.add("shake");
// One more or one less. Past ten it moves by five. At the limit the row shakes and says why
function step(need, k, d, redraw, box) {
  const n = need[k], top = Math.min(alone(k), together(need, k)), by = d > 0 ? (n >= 10 ? 5 : 1) : n > 10 ? 5 : 1; hush();
  if (d > 0 && n >= top) { refuse(k, why(need, k, n + 1), redraw); redraw(); return shake(box, k); }
  need[k] = d > 0 ? Math.min(top, n + by) : Math.max(1, n - by); redraw();
}
// A new kind starts at its usual number, or at the most that exists next to the others
function add(need, k, again) {
  const top = Math.min(alone(k), together(need, k)); hush(); if (!top) { refuse(k, why(need, k, 1), again); return false; }
  need[k] = Math.min(KIND[k][2], top); return true;
}
// A shorter walk reaches fewer places, so numbers that no longer exist come down
function lower() {
  const less = []; for (const k of wants()) { const top = alone(k); if (S.need[k] <= top) continue; if (top) S.need[k] = top; else delete S.need[k]; less.push(top ? amount(top, k) : `no ${NOUN[k] || KIND[k][0].toLowerCase()}`); }
  return less.length ? `Within ${S.walk} minutes the most is ${less.join(" and ")}, so your numbers were lowered.` : "";
}

/* Advanced parameters. Off, the page uses the usual values for everything it hides and remembers the person's own */
const HIDDEN = ["rb", "fd", "w", "k"], FINE = ["park", "listed", "mypark"];
function simple() {
  S.adv = false; const special = Object.fromEntries(FINE.filter((k) => k in S.need).map((k) => [k, S.need[k]]));
  const green = Object.keys(special).length > 0 && !("green" in S.need);
  S.kept ??= { ...Object.fromEntries(HIDDEN.map((k) => [k, S[k]])), special, park: S.park, green };
  for (const k of HIDDEN) S[k] = structuredClone(START[k]); for (const k of FINE) delete S.need[k]; S.park = "";
  // Someone who asked for one kind of park still wants a park
  if (green) S.need.green = 1;
}
function advanced() { const { special, park, green, join, ...own } = S.kept || {}; S.adv = true; Object.assign(S, own); if (green) delete S.need.green; if (special) { S.park = park; Object.assign(S.need, special); } delete S.kept; }
$("adv").onclick = () => { S.adv ? simple() : advanced(); if (!S.adv) $("d-match").open = false; draw(); };

/* Quick survey: three questions, one at a time. Nothing changes on the map until the last button */
const ASK = { useBike: ["Bike", "fb"], useTransit: ["Bus, train or tube", "ft"], useWalk: ["On foot", "fw"] };
// The order of the amenities in the survey
const GROUPS = {
  "Food and drink": ["coffee", "cafe", "pub", "restaurant", "bakery"],
  "Culture": ["library", "books", "cinema", "stage", "museum", "records"],
  "Green and sport": ["green", "climbing", "gym", "pool"],
  "Daily life": ["supermarket", "market", "vintage", "bike", "pharmacy", "doctor"],
};
const itemName = (k) => ({ green: "Parks", cafe: "Any café" })[k] || KIND[k][0];
const item = (k) => `<div class="item${Q.need[k] ? " on" : ""}" data-row="${k}"><svg viewBox="0 0 16 16" aria-hidden="true">${DRAW[ICON[k]]}</svg><span>${esc(itemName(k))}</span><span><button type="button" class="btn" data-k="${k}" data-d="-1" aria-label="Fewer ${itemName(k)}">−</button><b>${Q.need[k] || 0}</b><button type="button" class="btn" data-k="${k}" data-d="1" aria-label="More ${itemName(k)}">+</button></span></div>${note(k)}`;
// In the survey every kind starts at zero, and going below one takes it out
function count(k, d) {
  if (Q.need[k] > 1 || (Q.need[k] && d > 0)) return step(Q.need, k, d, survey, $("survey"));
  if (d < 0) { delete Q.need[k]; hush(); return survey(); }
  const fits = add(Q.need, k, () => { if (Q?.at == 2) survey(); }); if (fits) Q.need[k] = 1;
  survey(); if (!fits) shake($("survey"), k);
}
let Q = null;
// To the next or the last question: the new one slides in from its side, and the box grows or shrinks to its size
function turn(way) {
  const box = $("survey"), from = box.offsetHeight; Q.at += way; hush(); survey(); box.scrollTop = 0; const sheet = box.firstElementChild; sheet.style.setProperty("--from", way * 70 + "px"); sheet.classList.add("turn");
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) box.animate([{ height: from + "px" }, { height: box.offsetHeight + "px" }], { duration: 300, easing: "cubic-bezier(.3,.9,.3,1)" });
}
function survey() {
  const box = $("survey"), last = Q.at == 2;
  const body = [
    () => `<h2 id="askH">What rent are you looking for?</h2><p class="hint">A month, for a room in a shared home, bills included.</p><output class="big">${money(Q.fr)}</output><input type="range" class="wide" data-r="fr" min="650" max="2100" step="10" value="${Q.fr}" style="--p:${(Q.fr - 650) / 1450}" aria-label="Rent a month">`,
    () => `<h2 id="askH">How long to get to ${esc(goal())}?</h2><p class="hint">Tick what you would use. Grey ones are not counted.</p>${Object.entries(ASK).map(([k, [name, v]]) => `<div class="way${Q[k] ? "" : " grey"}" data-way="${k}"><label><input type="checkbox" data-w="${k}"${Q[k] ? " checked" : ""}>${name}</label><output>${Q[k] ? Q[v] + " min" : "Not counted"}</output><input type="range" data-r="${v}" data-of="${k}" min="${$(v).min}" max="${$(v).max}" value="${Q[v]}" style="--p:${(Q[v] - $(v).min) / ($(v).max - $(v).min)}" aria-label="${name}, minutes at most"></div>`).join("")}`,
    () => `<h2 id="askH">What do you value around your home?</h2><p class="hint">Choose what you care about most, and how many within ${S.walk} minutes on foot.</p><div class="pick">${Object.entries(GROUPS).map(([name, kinds]) => `<h3>${name}</h3><div>${kinds.map(item).join("")}</div>`).join("")}</div>`,
  ][Q.at]();
  box.innerHTML = `<div class="sheet"><button type="button" class="close" data-go="close" aria-label="Close">×</button><small>${Q.at + 1} of 3</small>${body}<div class="next">${Q.at ? '<button type="button" class="btn" data-go="back">Back</button>' : "<span></span>"}<button type="button" class="btn go" data-go="${last ? "done" : "next"}">${last ? "Show my areas" : "Next"}</button></div></div>`;
}
$("askOpen").onclick = () => {
  hush(); const first = !S.asked; Q = { at: 0, fr: S.fr, fb: S.fb, ft: S.ft, fw: S.fw, useBike: !first && S.useBike, useTransit: !first && S.useTransit, useWalk: !first && S.useWalk, need: first ? {} : Object.fromEntries(Object.entries(S.need).filter(([k]) => !FINE.includes(k))) };
  survey(); $("survey").showModal();
};
$("survey").oninput = (e) => {
  const { r, of, w } = e.target.dataset, row = e.target.closest(".way");
  if (w) { Q[w] = e.target.checked; survey(); $("survey").querySelector(`[data-w="${w}"]`).focus(); return; }
  if (!r) return; Q[r] = +e.target.value; e.target.style.setProperty("--p", (Q[r] - e.target.min) / (e.target.max - e.target.min));
  // Moving a grey slider also ticks it
  if (row) { Q[of] = true; row.classList.remove("grey"); row.querySelector("[data-w]").checked = true; row.querySelector("output").textContent = Q[r] + " min"; } else $("survey").querySelector(".big").textContent = money(Q[r]);
};
// A press that starts on a slider and ends outside the box is not a press outside
let outside = false; $("survey").onpointerdown = (e) => { outside = e.target == $("survey"); };
$("survey").onclick = (e) => {
  if (e.target == $("survey")) return outside && $("survey").close();
  const { go, k, d } = e.target.dataset;
  if (k) { count(k, +d); return $("survey").querySelector(`[data-k="${k}"][data-d="${d}"]`).focus({ preventScroll: true }); }
  if (go == "close") return $("survey").close();
  if (go == "next" || go == "back") { turn(go == "next" ? 1 : -1); return $("survey").querySelector(".go").focus(); }
  if (go != "done") return;
  const { at, need, ...own } = Q; Object.assign(S, own, { need: { ...need, ...Object.fromEntries(Object.entries(S.need).filter(([k]) => S.adv && FINE.includes(k))) }, asked: true, join: "either", mode: "match", scene: "", only: { transit: false, bike: false } });
  S.show = S.useTransit ? "transit" : S.useBike ? "bike" : S.useWalk ? "walk" : "transit"; $("survey").close(); tab("map"); pick = null; draw(); view();
};
$("survey").addEventListener("close", () => { Q = null; hush(); controls(); });

/* One listing, sent by the Chrome side panel. The panel has a #room card, the public page does not */
// The Thames is the widest water on the map. Hexagons on the other bank are not neighbours
let thames;
function acrossRiver(a, b) {
  thames ??= B.water.reduce((x, y) => { const wide = (r) => Math.max(...r.map((p) => p[0])) - Math.min(...r.map((p) => p[0])); return wide(x) > wide(y) ? x : y; });
  const wet = (x, y) => { let odd = false; for (let i = 0, j = thames.length - 1; i < thames.length; j = i++) { const [p, q] = thames[i], [r, s] = thames[j]; if (q > y != s > y && x < ((r - p) * (y - q)) / (s - q) + p) odd = !odd; } return odd; };
  return [0.2, 0.35, 0.5, 0.65, 0.8].some((f) => wet(a.lon + (b.lon - a.lon) * f, a.lat + (b.lat - a.lat) * f));
}
function showRoom() {
  const info = ASKED, middle = (c) => Math.hypot((c.y - info.lat) * KY, (c.x - info.lon) * KX);
  if (!info?.lat || !nearestCell(info)) { ROOM = null; pick = null; roomCard(); paint(); detail(); view(); return; }
  // The pin of a listing can be some hundred metres off, so the neighbours count too
  const near = D.cells.filter((c) => middle(c) < 420).sort((a, b) => middle(a) - middle(b)), first = near[0] || nearestCell(info), cells = [first, ...near.filter((c) => c != first && !c.few && !acrossRiver(info, c))];
  ROOM = { info, cells }; hall = null; pick = first; Z = { x: (px(info.lon) + px(T.lon)) / 2, y: (py(info.lat) + py(T.lat)) / 2, k: Math.max(1.3, Math.min(4.5, 1000 / Math.max(200, Math.hypot(px(info.lon) - px(T.lon), py(info.lat) - py(T.lat))))) };
  roomCard(); view(); paint(); detail();
}
function roomCard() {
  const box = $("room"); if (!box) return;
  if (!ROOM) { box.innerHTML = ASKED?.lat ? "<h2>Outside this map</h2><p>This room is outside the area the map covers.</p>" : `<h2>${ASKED ? "No place found" : "Choose a room on SpareRoom"}</h2><p>${ASKED ? "This page does not say where the room is." : "Open a room, or click a pin on their map. Its commute, rent and surroundings appear here. If nothing happens, reload that page once."}</p>`; return; }
  const { info, cells } = ROOM, c = cells[0], span = (f) => { const v = cells.map(f).filter((x) => x < 900).map(Math.round), a = Math.min(...v), b = Math.max(...v); return !v.length ? "90+" : a == b ? a : `${a} to ${b}`; };
  const cost = info.rents?.length ? Math.min(...info.rents) : null, top = cost && Math.max(...info.rents), typical = mean(cells.map((q) => q.mid)), at = [0, 1, 2, 3].map((i) => mean(cells.map((q) => q.box[i])));
  const place = cost < at[0] ? "cheaper than 9 in 10 rooms here" : cost < at[1] ? "in the cheapest quarter here" : cost <= at[2] ? "in the usual range here" : cost <= at[3] ? "in the dearest quarter here" : "dearer than 9 in 10 rooms here", gap = Math.round(cost - typical);
  const trip = tripFits(used().map((k) => cells.some(WAYS[k]))), missing = wants().filter((k) => have(c, k) < S.need[k]);
  const line = (ok, t) => `<li class="${ok ? "yes" : "no"}">${t}</li>`, score = Math.round(mean(cells.map((q) => match({ ...q, rent: cost || q.rent }, weights()))));
  box.innerHTML = `<h2>${esc(info.title || "This room")}</h2><p class="hint">${esc([info.area, info.district].filter(Boolean).join(", ") || c.area)}, to ${esc(goal())}</p>
<div class="trio"><div><b>${cost ? money(cost) : "?"}</b>${top > cost ? `to ${money(top)} a month` : "a month"}</div><div><b>${span((q) => q.t)}</b>min transit</div><div><b>${span((q) => q.b)}</b>min by bike</div></div>
<ul>${cost ? line(cost <= S.fr, `${cost <= S.fr ? "Within" : "Above"} your limit of ${money(S.fr)}`) + line(cost <= at[2], `${gap ? `${money(Math.abs(gap))} ${gap > 0 ? "above" : "below"}` : "At"} the typical ${money(typical)}, ${place}`) : ""}${info.bills === false ? line(false, "Bills are not included, and the typical rent includes them") : ""}${c.alone[1] ? line(false, `The trip depends on one bus, the ${esc(c.alone[1])}, about every ${c.alone[2]} min, so ${c.alone[0]} min are added`) : ""}${line(trip, trip ? "The trip fits your limits" : "The trip is longer than your limits, or has no backup line")}${wants().length ? line(!missing.length, missing.length ? `Too few within ${S.walk} minutes: ${esc(missing.map((k) => label(k).toLowerCase()).join(", "))}` : `Everything you chose is within ${S.walk} minutes`) : ""}</ul>
<p class="score"><b>${score}</b> out of 100, your match${cost ? " with this price" : ""}</p><p class="hint">A listing's pin can be a few hundred metres off, so times cover ${cells.length} ${cells.length == 1 ? "hexagon" : "hexagons"} around it. The details below are for the closest one.${info.note ? " " + esc(info.note) : ""}</p>`;
}
window.fml = { room: (info) => { ASKED = info; if (T) showRoom(); } };

/* Light and dark. The page starts light and remembers the choice */
// Colours of the hexagons, remembered like the light and dark choice
const RAMPS = { sunset: "Sunset", green: "Green", ocean: "Ocean", plum: "Plum", contrast: "High contrast" };
const showRamp = () => { const now = document.documentElement.dataset.ramp || "sunset"; $("ramps").innerHTML = Object.entries(RAMPS).map(([k, n]) => `<button data-ramp="${k}" aria-pressed="${k == now}" aria-label="${n}" title="${n}"></button>`).join(""); };
$("ramps").onclick = (e) => { const k = e.target.dataset.ramp; if (!k) return; document.documentElement.dataset.ramp = k; try { localStorage.setItem("fml-ramp", k); } catch {} showRamp(); $("ramps").querySelector(`[data-ramp="${k}"]`).focus(); };
showRamp();
const showLook = () => $("look").setAttribute("aria-checked", document.documentElement.dataset.look == "dark");
$("look").onclick = () => {
  const page = document.documentElement, change = () => { if (page.dataset.look == "dark") delete page.dataset.look; else page.dataset.look = "dark"; showLook(); view(); };
  try { localStorage.setItem("fml-look", page.dataset.look == "dark" ? "light" : "dark"); } catch {}
  $("look").classList.add("moved");
  document.getElementById("band")?.remove();
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  $("look").classList.add("veiled"); setTimeout(() => $("look").classList.remove("veiled"), 1900);
  // The band is part of the new look, right behind the edge that uncovers it. Into the dark it goes from the top left corner to the bottom right, and back the other way. x is where the diagonal meets the top edge
  const dark = page.dataset.look != "dark", time = { duration: 1000, easing: "ease-in-out", fill: "both" }, band = document.createElement("div"); band.id = "band";
  band.innerHTML = `<svg viewBox="0 0 640 360" preserveAspectRatio="none" aria-hidden="true"><g>${["#7a1f4b", "#c8475a", "#f0955c", "#f5c800"].map((c, i) => { const x = (i - 2) * 30; return `<path d="M${x + 640}-360H${x + 670.5}L${x - 609.5} 360H${x - 640}z" fill="${c}"/>`; }).join("")}</g></svg>`;
  const left = (x) => `polygon(-300% -100%, ${(x + 640) / 6.4}% -100%, ${(x - 640) / 6.4}% 100%, -300% 100%)`, right = (x) => `polygon(${(x + 640) / 6.4}% -100%, 500% -100%, 500% 100%, ${(x - 640) / 6.4}% 100%)`, ends = dark ? [-90, 1370] : [1370, -90];
  const veil = document.startViewTransition(() => { change(); document.body.append(band); });
  veil.ready.then(() => {
    page.animate({ clipPath: ends.map((x) => (dark ? left(x + 60) : right(x - 60))) }, { ...time, pseudoElement: "::view-transition-new(root)" });
    band.querySelector("g").animate({ transform: ends.map((x) => `translate(${x}px, 0)`) }, time);
  }).catch(() => {});
  veil.finished.catch(() => {}).then(() => band.remove());
};
showLook();

/* Tabs */
const TABS = { map: "map", pay: "what-i-pay", how: "how-it-works", contact: "contact" };
function tab(t, keep) {
  const all = Object.keys(TABS), from = all.find((k) => !$(k + "-page").hidden);
  for (const k in TABS) { $("tab-" + k).setAttribute("aria-selected", k == t); $("tab-" + k).tabIndex = k == t ? 0 : -1; $(k + "-page").hidden = k != t; }
  document.querySelector(".where").style.visibility = t == "map" ? "" : "hidden"; if (!keep) { history.replaceState(null, "", "#" + (t == "map" ? (S.place ? "map" : S.uni) : TABS[t])); scrollTo(0, 0); }
  // The new page slides in from the side of its button
  if (from != t) { const page = $(t + "-page"); page.style.setProperty("--from", (all.indexOf(t) > all.indexOf(from) ? 60 : -60) + "px"); page.classList.remove("enter"); void page.offsetWidth; page.classList.add("enter"); }
  if (t == "map") view(); if (t == "pay") pays.show();
}
for (const k in TABS) { $("tab-" + k).onclick = () => tab(k); $("tab-" + k).onkeydown = (e) => { const all = Object.keys(TABS), n = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (n) { const t = all[(all.indexOf(k) + n + all.length) % all.length]; tab(t); $("tab-" + t).focus(); } }; }
document.querySelectorAll("[data-how]").forEach((b) => (b.onclick = () => { tab("how"); $(b.dataset.how).scrollIntoView({ block: "center" }); }));

/* Contact. The page has no server for mail, so it prepares the message in the person's own mail */
const MAIL = "fifteenminutes0015@gmail.com";
const letter = () => { const name = $("cName").value.trim(), about = $("cAbout").value; return { subject: `15' London: ${about}`, body: $("cText").value.trim() + (name ? `\n\n${name}` : "") }; };
const written = () => { const ok = $("cText").value.trim().length > 0; $("cMsg").textContent = ok ? "" : "Please write a message first."; if (!ok) $("cText").focus(); return ok; };
$("contactForm").onsubmit = (e) => { e.preventDefault(); if (!written()) return; const m = letter(); location.href = `mailto:${MAIL}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`; $("cMsg").textContent = "Your mail app should open now. If nothing happens, use Gmail or copy the address."; };
$("cGmail").onclick = () => { if (!written()) return; const m = letter(); window.open(`https://mail.google.com/mail/?view=cm&to=${MAIL}&su=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`, "_blank", "noopener"); };
$("cCopy").onclick = async () => { try { await navigator.clipboard.writeText(MAIL); $("cMsg").textContent = "Address copied."; } catch { $("cMsg").textContent = "Please copy it by hand: " + MAIL; } };
$("toContact").onclick = () => tab("contact");

/* Destination and search */
async function goTo(first) {
  const known = !S.place; say(known ? "Loading " + goal() : "Working out every journey to " + S.place.name);
  try {
    if (known) T = Engine.grow(await load("to/" + S.uni));
    else { const n = await engine(); await new Promise((r) => setTimeout(r, 30)); T = Engine.everything(n.t, n.c, n.w, S.place.lat, S.place.lon); }
  } catch { if (!T && !known) { S.place = null; return goTo(first); } return say("Those travel times did not load. Check your connection and try again."); }
  say(""); $("uni").options[0].textContent = S.place ? S.place.name : "Another place"; $("uni").value = S.place ? "other" : S.uni; if (known) $("destBox").hidden = true;
  if (!first && !$("map-page").hidden) history.replaceState(null, "", "#" + (known ? S.uni : "map"));
  measure(); if (first) base(); pick = hall = null; Z = { x: px(T.lon), y: py(T.lat), k: 1.8 }; draw(); setBase(); if (ASKED) showRoom();
}
const nearestCell = (p) => { const c = D.cells.reduce((a, b) => (metres(a, p) < metres(b, p) ? a : b)); return metres(c, p) < 900 ? c : null; };
const flat = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’.]/g, "").replace(/\s+/g, " ").trim();
const FULL = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;
async function look(q) {
  const code = q.toUpperCase().replace(/\s/g, "");
  if (FULL.test(code)) {
    try { const r = await fetch("https://api.postcodes.io/postcodes/" + code, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()); if (r.result) return [[r.result.postcode, r.result.latitude, r.result.longitude]]; } catch {}
    const p = await placeData(), s = code.slice(0, -3) + " " + code.at(-3); if (p.sectors[s]) return [[`${s} area`, ...p.sectors[s]]];
  }
  const p = await placeData(), f = flat(q), out = [];
  if (!p.flat) p.flat = p.index.map((r) => flat(r[0]));
  for (const test of [(s) => s.startsWith(f), (s) => s.includes(" " + f), (s) => s.includes(f)]) for (let i = 0; i < p.flat.length && out.length < 7; i++) if (test(p.flat[i]) && !out.some((r) => r[0] == p.index[i][0])) out.push(p.index[i]);
  if (out.length < 7 && f.length > 3) for (const r of p.places) { if (out.length >= 7) break; if (flat(r[1]).startsWith(f)) out.push([r[1], r[2], r[3]]); }
  return out;
}
function finder(id, choose, clear) {
  const input = $(id), list = $(id + "L"); let turn = 0, found = [];
  input.oninput = async () => {
    const q = input.value.trim(), me = ++turn; if (q.length < 3) { list.hidden = true; if (!q) clear?.(); return; }
    if (!places) { list.hidden = false; list.innerHTML = "<p>Loading street names</p>"; }
    try { found = await look(q); } catch { if (me == turn) list.innerHTML = "<p>Street names did not load. Try again.</p>"; return; } if (me != turn) return;
    list.hidden = false; list.innerHTML = found.map((r, i) => `<button type="button" data-i="${i}">${esc(r[0])}</button>`).join("") || "<p>Nothing found in London. Try the street name without the number.</p>";
  };
  const take = (r) => { list.hidden = true; input.value = r[0]; choose({ name: r[0], lat: r[1], lon: r[2] }); };
  list.onclick = (e) => { const r = found[e.target.dataset.i]; if (r) take(r); };
  input.onkeydown = (e) => { if (e.key == "Enter" && found[0] && !list.hidden) take(found[0]); if (e.key == "Escape") list.hidden = true; if (e.key == "ArrowDown") { e.preventDefault(); list.querySelector("button")?.focus(); } };
  list.onkeydown = (e) => { const b = document.activeElement; if (e.key == "ArrowDown") { e.preventDefault(); b.nextElementSibling?.focus(); } if (e.key == "ArrowUp") { e.preventDefault(); (b.previousElementSibling || input).focus(); } if (e.key == "Escape") { list.hidden = true; input.focus(); } };
  input.closest(".find").addEventListener("focusout", (e) => { if (!input.closest(".find").contains(e.relatedTarget)) setTimeout(() => (list.hidden = true), 150); });
}
finder("dest", (p) => { if (!nearestCell(p)) return say("That place is outside the area this map covers."); S.place = p; goTo(); });
$("uni").onchange = () => { const v = $("uni").value; if (v == "other") { $("destBox").hidden = false; $("dest").value = ""; return $("dest").focus(); } S.uni = v; S.place = null; goTo(); };

/* The search opens as it was left. Only this browser keeps it */
function open(s) {
  S = { ...structuredClone(START), ...structuredClone(s) }; if (!RENTS[S.rb]) S.rb = "median";
  // Searches saved in the first version chose one way to travel
  if (S.by) { S.useBike = S.by != "transit"; S.useTransit = S.by != "bike"; S.join = "all"; delete S.by; }
  S.need = Object.fromEntries(Object.entries(S.need).filter(([k]) => KIND[k])); if (!MODES[S.mode]) S.mode = "match"; if (!BASES[S.base]) S.base = "soft"; if (!D.universities.some((u) => u[0] == S.uni)) S.uni = "lse"; if (S.need.mypark && !D.parks.some((p) => p[0] == S.park)) { delete S.need.mypark; S.park = ""; } S.fr = Math.min(S.fr, +$("fr").max); delete S.home; if (!S.adv) simple(); lower();
}

/* What I pay. The public site uses Supabase, the Claude preview uses the artifact's own database */
const pays = (() => {
  const conf = window.FML_CONFIG || {}, quantile = (a, q) => { const i = (a.length - 1) * q, l = Math.floor(i); return a[l] + (a[Math.min(l + 1, a.length - 1)] - a[l]) * (i - l); };
  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error("slow")), ms))]);
  let db = null, state = "wait";
  const call = async (name, body) => { const r = await fetch(`${conf.supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: conf.supabaseKey, "Content-Type": "application/json" }, body: JSON.stringify(body || {}) }); if (!r.ok) throw Error(name); return r.status == 204 ? null : r.json().catch(() => null); };
  const remote = conf.supabaseUrl && conf.supabaseKey;
  const summary = (list) => { const g = {}; for (const p of list) { const r = +p.rent; if (!/^[A-Z]{1,2}\d[A-Z\d]? \d$/.test(p.sector) || !(r >= 200 && r <= 5000)) continue; const k = p.sector.split(" ")[0] + "|" + (p.kind == "studio" ? "studio" : "room"); (g[k] ??= []).push(r); } return Object.entries(g).filter(([, a]) => a.length >= 3).map(([k, a]) => { a.sort((x, y) => x - y); const [district, group] = k.split("|"); return { district, group, n: a.length, low: quantile(a, 0.25), median: quantile(a, 0.5), high: quantile(a, 0.75) }; }); };
  async function refresh() {
    let list, total = null;
    if (remote) list = await call("pay_summary"); else { const docs = (await within(db.collection("pays").limit(1000).get(), 10000)).docs.map((d) => d.data()); total = docs.length; list = summary(docs); }
    PAID = {}; for (const r of list) (PAID[r.district] ??= {})[r.group] = r;
    render(list, total); if (pick) detail();
  }
  function render(list, total) {
    const rooms = list.filter((r) => r.group == "room").sort((a, b) => b.n - a.n), all = [...rooms, ...list.filter((r) => r.group == "studio")], top = Math.max(1500, ...all.map((r) => +r.high)), at = (v) => clamp((v - 300) / (top - 300)) * 100;
    const guess = (d) => { const c = D.cells.filter((c) => (c.district == d || plain(c.district) == d) && c.mid); return c.length ? mean(c.map((c) => c.mid)) : null; };
    $("payN").textContent = all.length ? `The green band is the middle half of answers, the dark line is the median${rooms.length ? ", and the red dot is our estimate for a room" : ""}.` : total ? `${total} ${total == 1 ? "answer" : "answers"} so far. A district appears here once three people have shared.` : "No district has three answers yet. Yours could be the first.";
    $("payRows").innerHTML = all.map((r) => { const e = r.group == "room" ? guess(r.district) : null; return `<div class="bar"><b>${esc(r.district)}</b><div class="track"><i style="left:${at(r.low)}%;width:${Math.max(2, at(r.high) - at(r.low))}%"></i><u style="left:${at(r.median)}%"></u>${e ? `<s style="left:${at(e)}%"></s>` : ""}</div><b>${money(r.median)}</b><small>${r.group == "studio" ? "Studios, " : ""}${+r.n} answers${e ? `, our estimate is ${money(e)}` : ""}</small></div>`; }).join("");
  }
  const mine = () => store.get("fml-mine");
  function ready(on, text) { state = on ? "on" : "off"; $("pSend").disabled = !on; if (text) $("payN").textContent = text; $("pUndo").hidden = !on || !mine(); }
  async function start() {
    const year = new Date().getFullYear(); $("pSince").innerHTML = Array.from({ length: year - 2014 }, (_, i) => `<option>${year - i}</option>`).join(""); $("pSend").disabled = true;
    try { if (!remote) db = window.claude?.use ? await within(window.claude.use("db"), 70000) : null; if (!remote && !db) return ready(false, "The shared list is not connected here yet, so answers cannot be saved."); await refresh(); ready(true); } catch { ready(false, "The shared list did not answer. Reload the page to try again."); }
  }
  $("payForm").onsubmit = async (e) => {
    e.preventDefault(); if (state != "on") return;
    const code = $("pPost").value.toUpperCase().replace(/\s/g, ""), rent = Math.round(+$("pRent").value), msg = (t) => ($("payMsg").textContent = t);
    if (!FULL.test(code)) return msg("Please type the full postcode, such as SE15 6NP."); const sector = code.slice(0, -3) + " " + code.at(-3);
    try { if (!(await placeData()).sectors[sector]) return msg("That postcode is not in the area this map covers."); } catch {}
    if (!(rent >= 200 && rent <= 5000)) return msg("Please check the rent. It should be your share for one month.");
    const id = crypto.randomUUID(), row = { sector, rent, kind: $("pKind").value, bills: $("pBills").value == "yes", since: +$("pSince").value }; $("pSend").disabled = true; msg("Saving");
    try {
      if (remote) await call("add_pay", { p_id: id, p_sector: sector, p_rent: rent, p_kind: row.kind, p_bills: row.bills, p_since: row.since }); else await within(db.doc("pays/" + id).set(row), 10000);
      store.set("fml-mine", id); $("payForm").reset(); msg(`Thank you. Added to ${sector.split(" ")[0]}.`);
    } catch { msg("That was not saved. You may only have permission to look, or the connection failed."); }
    ready(true); refresh().catch(() => {});
  };
  $("pUndo").onclick = async () => { const id = mine(); if (!id) return; try { if (remote) await call("remove_pay", { p_id: id }); else await within(db.doc("pays/" + id).delete(), 10000); store.set("fml-mine", null); $("payMsg").textContent = "Your entry is gone."; } catch { $("payMsg").textContent = "It could not be removed. Try again."; } ready(true); refresh().catch(() => {}); };
  return { start, show: () => state == "on" && refresh().catch(() => {}) };
})();

(async () => {
  try { [D, B] = await Promise.all([load("cells"), load("base")]); } catch { return say("The map data did not load. Reload the page to try again."); }
  D.cells.forEach((c, i) => (c.i = i));
  document.body.insertAdjacentHTML("beforeend", '<i id="inkProbe" style="color:var(--mut);position:absolute" aria-hidden="true"></i>');
  $("uni").innerHTML = '<option value="other">Another place</option>' + D.universities.map((u) => `<option value="${esc(u[0])}">${esc(u[1])}</option>`).join("");
  // The first visit after an update keeps only the person's own choices
  const last = store.get("fml-last-5"), older = store.get("fml-last-4") || store.get("fml-last-3") || store.get("fml-last-2"), usual = older && /^{"coffee":[35],"pub":3,"library":1}$/.test(JSON.stringify(older.need));
  const keep = older && Object.fromEntries(["uni", "place", "fr", "need", "walk", "halls"].filter((k) => k in older && !(k == "need" && usual)).map((k) => [k, older[k]]));
  // Searches from before 26 December 2026: what was never changed gets the new usual values, and walking gets a weight
  if (last && !last.v) {
    const old = (w) => ['{"transit":45,"rent":35,"bike":10,"places":10}', '{"transit":10,"rent":45,"bike":35,"places":10}'].includes(JSON.stringify(w)) ? { ...USUAL } : w && { ...w, walk: USUAL.walk };
    last.w = old(last.w) || { ...USUAL }; if (last.kept?.w) last.kept.w = old(last.kept.w); last.v = 6;
    if (!last.asked) { if (JSON.stringify(last.need) == '{"coffee":5,"pub":3,"library":1}') last.need = { ...START.need }; if (last.fw == 30) last.useWalk = false; }
  }
  $("mostText").textContent = `Within 15 minutes the most is ${["climbing", "pool", "market", "library", "cinema", "supermarket", "doctor"].map((k) => `${amount(D.most[k][2][0], k)} (${D.most[k][2][1]})`).join(", ")}.`;
  open(last || { ...START, ...keep });
  if (S.halls) hallData().then(() => { hallList(); view(); }).catch(() => {});
  const read = () => location.hash.slice(1), isUni = (t) => D.universities.some((u) => u[0] == t), named = (t) => Object.keys(TABS).find((k) => TABS[k] == t); if (isUni(read())) { S.uni = read(); S.place = null; }
  await goTo(true); if (named(read())) tab(named(read()), true);
  const watch = new ResizeObserver(view); watch.observe($("map"));
  const zoom = (f) => { Z.k = Math.max(1, Math.min(10, Z.k * f)); view(); }; $("zin").onclick = () => zoom(1.5); $("zout").onclick = () => zoom(1 / 1.5);
  let p = null; const m = $("map");
  m.onpointerdown = $("over").onpointerdown = (e) => { p = [e.clientX, e.clientY, Z.x, Z.y]; moved = false; };
  addEventListener("pointermove", (e) => { if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (Math.hypot(dx, dy) > 6) moved = true; if (moved && (Z.k > 1.7 || e.pointerType == "mouse")) { Z.x = Math.max(-1300, Math.min(1300, p[2] - dx * unit)); Z.y = Math.max(-1200, Math.min(1200, p[3] - dy * unit)); view(); } });
  addEventListener("pointerup", () => (p = null)); addEventListener("hashchange", () => { const t = read(); if (named(t)) tab(named(t), true); else if (isUni(t)) { tab("map", true); if (t != S.uni || S.place) { S.uni = t; S.place = null; goTo(); } } });
  addEventListener("claude:export", (e) => e.detail.setRows("#rows", rows.map(({ now, s, cells, ...r }) => r)));
  pays.start(); setPeek();
  // The logo stays for two seconds, or until the map is ready
  setTimeout(() => { $("load").classList.add("done"); document.dispatchEvent(new Event("fml:ready")); }, Math.max(0, 2000 - performance.now()));
  // The rest arrives quietly, so a custom address and the drawn route are ready when wanted
  placeData().then(() => pick && detail()).catch(() => {}); engine().then(() => pick && detail()).catch(() => {});
})();
}
