// Purpose: travel times to any point in London, computed in the browser (or in Node for the presets)
// Transit: optimal strategies (Spiess and Florian 1989), so several lines at one stop share the wait
// Cycling: shortest path backwards from the destination, with speeds estimated from hire bike trips
(function (root) {
  const M_LON = 69300, M_LAT = 111320;
  const SET = { walk: 70, stopDetour: 1.35, busBuffer: 1, railIn: 4, railOut: 3, transfer: 300, railTransfer: 450, destBus: 800, destRail: 1500, lock: 2 };

  function unpack(p) {
    const s = atob(p.data), b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return new { uint8: Uint8Array, uint16: Uint16Array, uint32: Uint32Array }[p.type](b.buffer);
  }
  function heap() {
    const k = [], v = [];
    return {
      get size() { return k.length; },
      push(key, val) {
        let i = k.length; k.push(key); v.push(val);
        while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
        k[i] = key; v[i] = val;
      },
      pop() {
        const out = [k[0], v[0]], key = k.pop(), val = v.pop(), n = k.length;
        if (n) {
          let i = 0;
          for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; }
          k[i] = key; v[i] = val;
        }
        return out;
      },
    };
  }
  // Average wait for a combined frequency. People time their arrival when trains are rare
  const wait = (rate) => { const h = 60 / rate; return h <= 12 ? h / 2 : 6 + (h - 12) * 0.2; };

  function loadTransit(raw) {
    const t = { ...raw };
    for (const f of ["lat", "lon", "mode", "start", "stops", "ride_peak", "ride_offpeak", "access_start", "access_stop", "access_metres"]) t[f] = unpack(raw[f]);
    const [s, n, w, e] = raw.box, N = t.lat.length;
    t.x = Float64Array.from(t.lon, (v) => (w + (v / 65535) * (e - w)) * M_LON);
    t.y = Float64Array.from(t.lat, (v) => (s + (v / 65535) * (n - s)) * M_LAT);
    t.lineOf = new Uint16Array(t.stops.length);
    for (let p = 0; p < t.line.length; p++) t.lineOf.fill(p, t.start[p], t.start[p + 1]);
    // Stops grouped in squares, to find interchanges
    const size = 450, grid = new Map(), key = (x, y) => Math.floor(x / size) + "|" + Math.floor(y / size);
    for (let i = 0; i < N; i++) { const k = key(t.x[i], t.y[i]); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
    t.near = (x, y, r) => {
      const out = [], a = Math.ceil(r / size), cx = Math.floor(x / size), cy = Math.floor(y / size);
      for (let i = -a; i <= a; i++) for (let j = -a; j <= a; j++) for (const q of grid.get(cx + i + "|" + (cy + j)) || []) { const d = Math.hypot(t.x[q] - x, t.y[q] - y); if (d <= r) out.push([q, d]); }
      return out;
    };
    const count = new Uint32Array(N + 1);
    for (const q of t.stops) count[q + 1]++;
    for (let i = 0; i < N; i++) count[i + 1] += count[i];
    t.at = new Uint32Array(t.stops.length); t.atStart = count.slice();
    const fill = count.slice(); t.stops.forEach((q, i) => (t.at[fill[q]++] = i));
    return t;
  }

  // Door to door minutes from every hexagon to a point. period is "peak" or "offpeak". skip is a bus line that does not run
  function transitTo(t, lat, lon, period, skip) {
    const N = t.lat.length, P = t.stops.length, rate = t["rate_" + period], ride = t["ride_" + period];
    const X = lon * M_LON, Y = lat * M_LAT;
    const street = new Float32Array(N).fill(1e9), board = new Float32Array(P).fill(1e9), done = new Uint8Array(N), doneBoard = new Uint8Array(P);
    const rateSum = new Float32Array(N), timeSum = new Float32Array(N), next = new Int32Array(N).fill(-1), via = new Int32Array(N).fill(-1);
    const H = heap();
    const relax = (q, v, to, line) => { if (v < street[q] - 1e-4) { street[q] = v; next[q] = to; via[q] = line; H.push(v, q); } };
    for (const [q, d] of t.near(X, Y, SET.destRail)) if (t.mode[q] || d <= SET.destBus) relax(q, (d * SET.stopDetour) / SET.walk, -2, -1);
    while (H.size) {
      const [v, id] = H.pop();
      if (id < N) {
        if (done[id] || v > street[id] + 1e-4) continue;
        done[id] = 1;
        // Getting off here from any vehicle
        for (let i = t.atStart[id]; i < t.atStart[id + 1]; i++) {
          const p = t.at[i], line = t.lineOf[p], u = v + (t.line_mode[line] ? SET.railOut : 0);
          if (p > t.start[line] && u < board[p]) { board[p] = u; H.push(u, N + p); }
        }
        // Walking here from a nearby stop
        for (const [q, d] of t.near(t.x[id], t.y[id], t.mode[id] ? SET.railTransfer : SET.transfer)) if (!done[q]) relax(q, v + (d * SET.stopDetour) / SET.walk + 0.2, id, -1);
      } else {
        const p = id - N;
        if (doneBoard[p] || v > board[p] + 1e-4) continue;
        doneBoard[p] = 1;
        const line = t.lineOf[p], q = t.stops[p], f = rate[line];
        if (p > t.start[line]) { const u = v + ride[p - 1] / 10; if (u < board[p - 1]) { board[p - 1] = u; H.push(u, N + p - 1); } }
        // Getting on here: join the set of useful lines at this stop
        if (f > 0 && !(skip && t.line_mode[line] == 0 && t.line[line] == skip) && !done[q] && p < t.start[line + 1] - 1) {
          const u = v + (t.line_mode[line] ? SET.railIn : SET.busBuffer);
          if (u < street[q]) {
            const r = rateSum[q] + f, s = timeSum[q] + f * u, total = wait(r) + s / r;
            if (total < street[q] - 1e-4) {
              if (!rateSum[q]) { next[q] = p; }
              rateSum[q] = r; timeSum[q] = s;
              const first = via[q] < 0 ? line : via[q];
              const target = next[q] >= 0 && via[q] >= 0 ? next[q] : p;
              street[q] = total; via[q] = first; next[q] = target; H.push(total, q);
            }
          }
        }
      }
    }
    const C = t.access_start.length - 1, minutes = new Float32Array(C), start = new Int32Array(C).fill(-1);
    for (let c = 0; c < C; c++) {
      let best = 1e9;
      for (let i = t.access_start[c]; i < t.access_start[c + 1]; i++) { const q = t.access_stop[i], v = t.access_metres[i] / SET.walk + street[q]; if (v < best) { best = v; start[c] = q; } }
      minutes[c] = best;
    }
    return { minutes, start, street, next, via, board, period };
  }
  // Text for the best trip from a hexagon: which lines, where to change
  function transitSteps(t, r, cell) {
    let q = r.start[cell]; const steps = [];
    if (q < 0) return steps;
    for (let guard = 0; guard < 12 && q >= 0; guard++) {
      const line = r.via[q], to = r.next[q];
      if (line < 0) { if (to < 0) break; q = to; continue; }
      let p = to; const from = q;
      while (p < t.start[line + 1] - 1 && r.board[p] < r.street[t.stops[p]] + (t.line_mode[line] ? SET.railOut : 0) - 0.05) p++;
      q = t.stops[p];
      steps.push({ line: t.line[line], mode: t.line_mode[line], from: t.names[from], to: t.names[q], a: from, b: q, path: Array.from(t.stops.subarray(to, p + 1)) });
    }
    return steps;
  }
  // Other lines from the same stop that also stop close to where this step ends, without a much longer ride
  function alsoRuns(t, s, period) {
    const ride = t["ride_" + period], rate = t["rate_" + period], seen = (t.also ||= new Map()), key = s.a + "|" + s.b + "|" + s.line + "|" + period;
    if (seen.has(key)) return seen.get(key);
    const found = {}, end = new Set(t.near(t.x[s.b], t.y[s.b], s.mode ? 200 : 120).map((q) => q[0]));
    for (let j = t.atStart[s.a]; j < t.atStart[s.a + 1]; j++) {
      const p = t.at[j], line = t.lineOf[p]; if (rate[line] < 1) continue;
      for (let i = p, m = 0; i < t.start[line + 1] - 1; ) { m += ride[i++] / 10; if (end.has(t.stops[i])) { found[t.line[line]] = Math.min(found[t.line[line]] ?? 1e9, m); break; } }
    }
    const best = found[s.line] ?? Math.min(...Object.values(found)), out = Object.keys(found).filter((l) => l != s.line && found[l] <= best + 4).sort((a, b) => found[a] - found[b]).slice(0, 5);
    seen.set(key, out); return out;
  }
  // Extra minutes for a trip that depends on a single bus line. One missing bus costs a whole gap, so plan for the full
  // gap between buses and not for the average wait, which is half of it. Returns the minutes, the weakest line and its gap
  function lonely(t, steps, period) {
    const rate = t["rate_" + period]; let extra = 0, line = null, gap = 0;
    for (const s of steps) {
      if (s.mode || alsoRuns(t, s, period).length) continue;
      let hourly = 0; const seen = new Set();
      for (let j = t.atStart[s.a]; j < t.atStart[s.a + 1]; j++) { const p = t.at[j], l = t.lineOf[p]; if (t.line[l] != s.line || seen.has(l)) continue; for (let i = p + 1; i < t.start[l + 1]; i++) if (t.stops[i] == s.b) { hourly += rate[l]; seen.add(l); break; } }
      const minutes = 60 / Math.max(hourly, 1);
      extra += Math.min(minutes / 2, 10); if (minutes > gap) { gap = minutes; line = s.line; }
    }
    return [Math.round(Math.min(extra, 15)), line, Math.round(gap)];
  }
  // Lines that go from near a hexagon to near the destination without a change
  function directLines(t, lat, lon, period, busWalk, railWalk) {
    const near = new Uint8Array(t.lat.length), rate = t["rate_" + period], C = t.access_start.length - 1;
    for (const [q, d] of t.near(lon * M_LON, lat * M_LAT, 950)) near[q] = d <= (t.mode[q] ? 950 : 560) ? 1 : 0;
    const good = new Uint8Array(t.stops.length);
    for (let p = 0; p < t.line.length; p++) { let ok = 0; if (rate[p] >= 0.9) for (let i = t.start[p + 1] - 1; i >= t.start[p]; i--) { if (ok) good[i] = 1; if (near[t.stops[i]]) ok = 1; } }
    const out = [];
    for (let c = 0; c < C; c++) {
      const found = {};
      for (let i = t.access_start[c]; i < t.access_start[c + 1]; i++) {
        const q = t.access_stop[i], d = t.access_metres[i];
        for (let j = t.atStart[q]; j < t.atStart[q + 1]; j++) {
          const p = t.at[j], line = t.lineOf[p], m = t.line_mode[line];
          if (!good[p] || d > (m ? railWalk : busWalk)) continue;
          const f = (found[t.line[line]] ||= { m, d: 1e9, by: {} });
          f.d = Math.min(f.d, d); (f.by[q] ||= new Set()).add(line);
        }
      }
      out.push(Object.entries(found).map(([n, f]) => [n, f.m, Math.round(f.d / SET.walk), Math.round(Math.max(...Object.values(f.by).map((s) => [...s].reduce((a, l) => a + rate[l], 0))) * 10) / 10]).filter((l) => l[3] >= 2).sort((a, b) => b[1] - a[1] || a[2] - b[2]));
    }
    return out;
  }

  function loadCycle(raw) {
    const c = { parameters: raw.parameters };
    for (const f of ["lat", "lon", "mid_lat", "mid_lon", "start", "from", "metres", "kind", "signals", "rise", "cell_node"]) c[f] = unpack(raw[f]);
    const [s, n, w, e] = raw.box, la = (v) => s + (v / 65535) * (n - s), lo = (v) => w + (v / 65535) * (e - w);
    c.la = la; c.lo = lo;
    c.x = Float64Array.from(c.lon, (v) => lo(v) * M_LON); c.y = Float64Array.from(c.lat, (v) => la(v) * M_LAT);
    const L = c.metres.length, m = raw.parameters.minutes, a = raw.parameters.avoidance;
    c.minutes = new Float32Array(L); c.quiet = new Float32Array(L);
    for (let i = 0; i < L; i++) { const ride = (c.metres[i] / 1000) * m[c.kind[i]], extra = c.signals[i] * m[5] + c.rise[i] * m[6]; c.minutes[i] = ride + extra; c.quiet[i] = ride * a[c.kind[i]] + extra; }
    return c;
  }
  // Ride minutes from every hexagon to a point. style is "direct" or "quiet". Unlocking and locking are included
  function cycleTo(c, lat, lon, style) {
    const N = c.lat.length, cost = style == "quiet" ? c.quiet : c.minutes, X = lon * M_LON, Y = lat * M_LAT;
    let end = 0, gap = 1e18;
    for (let i = 0; i < N; i++) { const d = (c.x[i] - X) ** 2 + (c.y[i] - Y) ** 2; if (d < gap) { gap = d; end = i; } }
    const D = new Float32Array(N).fill(1e9), time = new Float32Array(N), km = new Float32Array(N), link = new Int32Array(N).fill(-1), toward = new Int32Array(N).fill(-1), done = new Uint8Array(N), H = heap();
    D[end] = 0; H.push(0, end);
    while (H.size) {
      const [v, q] = H.pop();
      if (done[q]) continue;
      done[q] = 1;
      for (let i = c.start[q]; i < c.start[q + 1]; i++) { const p = c.from[i], u = v + cost[i]; if (u < D[p]) { D[p] = u; time[p] = time[q] + c.minutes[i]; km[p] = km[q] + c.metres[i] / 1000; link[p] = i; toward[p] = q; H.push(u, p); } }
    }
    const base = c.parameters.overhead + SET.lock;
    return { minutes: Float32Array.from(c.cell_node, (q) => (D[q] < 1e8 ? time[q] + base : 1e9)), km: Float32Array.from(c.cell_node, (q) => km[q]), link, toward };
  }
  function cyclePath(c, r, cell) {
    let q = c.cell_node[cell]; const out = [[c.lo(c.lon[q]), c.la(c.lat[q])]];
    while (r.toward[q] >= 0) { const i = r.link[q]; out.push([c.lo(c.mid_lon[i]), c.la(c.mid_lat[i])]); q = r.toward[q]; out.push([c.lo(c.lon[q]), c.la(c.lat[q])]); }
    return out;
  }
  // Walking: every street and path, the same both ways. Links are stored once, sorted by their first point
  function loadWalk(raw) {
    const w = {}; for (const f of ["lat", "lon", "count", "to", "metres", "cell_node"]) w[f] = unpack(raw[f]);
    const [s, n, a, e] = raw.box, N = w.lat.length, L = w.to.length;
    w.lonOf = Float64Array.from(w.lon, (v) => a + (v / 65535) * (e - a)); w.latOf = Float64Array.from(w.lat, (v) => s + (v / 65535) * (n - s));
    const from = new Uint32Array(L), size = new Uint32Array(N + 1);
    for (let q = 0, i = 0; q < N; q++) for (let k = 0; k < w.count[q]; k++, i++) { from[i] = q; size[q + 1]++; size[w.to[i] + 1]++; }
    for (let q = 0; q < N; q++) size[q + 1] += size[q];
    w.start = size; w.other = new Uint32Array(2 * L); w.length = new Uint16Array(2 * L); const fill = size.slice();
    for (let i = 0; i < L; i++) { let j = fill[from[i]]++; w.other[j] = w.to[i]; w.length[j] = w.metres[i]; j = fill[w.to[i]]++; w.other[j] = from[i]; w.length[j] = w.metres[i]; }
    return w;
  }
  // Minutes on foot from every hexagon to a point, at the same 75 metres a minute as the walks to amenities
  function walkTo(w, lat, lon) {
    const N = w.lat.length, D = new Float32Array(N).fill(1e9), toward = new Int32Array(N).fill(-1), done = new Uint8Array(N), H = heap(); let end = 0, gap = 1e18;
    for (let i = 0; i < N; i++) { const d = ((w.lonOf[i] - lon) * M_LON) ** 2 + ((w.latOf[i] - lat) * M_LAT) ** 2; if (d < gap) { gap = d; end = i; } }
    D[end] = Math.sqrt(gap); H.push(D[end], end);
    while (H.size) { const [v, q] = H.pop(); if (done[q]) continue; done[q] = 1; for (let i = w.start[q]; i < w.start[q + 1]; i++) { const p = w.other[i], u = v + w.length[i]; if (u < D[p]) { D[p] = u; toward[p] = q; H.push(u, p); } } }
    return { minutes: Float32Array.from(w.cell_node, (q) => (D[q] < 1e8 ? D[q] / 75 : 1e9)), toward };
  }
  function walkPath(w, r, cell) { const out = []; for (let q = w.cell_node[cell]; q >= 0; q = r.toward[q]) out.push([w.lonOf[q], w.latOf[q]]); return out; }
  // One result for the page: every measure, for every hexagon
  function everything(t, c, w, lat, lon) {
    const whole = (a) => Array.from(a, (v) => (v < 1e8 ? Math.round(v) : null)), tenth = (a) => Array.from(a, (v) => Math.round(v * 10) / 10);
    const peak = transitTo(t, lat, lon, "peak"), off = transitTo(t, lat, lon, "offpeak");
    for (const r of [peak, off]) for (let i = 0; i < r.minutes.length; i++) {
      const x = c.x[c.cell_node[i]], y = c.y[c.cell_node[i]], onFoot = (Math.hypot(x - lon * M_LON, y - lat * M_LAT) * SET.stopDetour) / SET.walk;
      // A few hexagons have no stop close by: take the nearest one, however far
      if (r.minutes[i] > 1e8) for (const [q, d] of t.near(x, y, 3000)) { const v = (d * SET.stopDetour) / SET.walk + r.street[q]; if (v < r.minutes[i]) { r.minutes[i] = v; r.start[i] = q; } }
      if (onFoot < r.minutes[i]) { r.minutes[i] = onFoot; r.start[i] = -1; }
    }
    const quiet = cycleTo(c, lat, lon, "quiet"), direct = cycleTo(c, lat, lon, "direct");
    const steps = Array.from(peak.minutes, (_, i) => transitSteps(t, peak, i).map((s) => [s.line, s.mode, s.from, s.to, alsoRuns(t, s, "peak")]));
    const alone = (r, period) => Array.from(r.minutes, (_, i) => lonely(t, transitSteps(t, r, i), period));
    return { lat, lon, walk: whole(walkTo(w, lat, lon).minutes), alone: alone(peak, "peak"), aloneOff: alone(off, "offpeak"), peak: whole(peak.minutes), off: whole(off.minutes), quiet: tenth(quiet.minutes), direct: tenth(direct.minutes), km: tenth(quiet.km), kmd: tenth(direct.km), steps, lines: directLines(t, lat, lon, "peak", 600, 1125) };
  }
  // Presets repeat the same line and stop names thousands of times, so they are stored once and numbered
  function shrink(r) {
    const words = [], at = new Map(), n = (w) => { if (!at.has(w)) at.set(w, words.push(w) - 1); return at.get(w); };
    return { ...r, steps: r.steps.map((a) => a.map(([l, m, f, t, o]) => [n(l), m, n(f), n(t), o.map(n)])), lines: r.lines.map((a) => a.map(([l, ...x]) => [n(l), ...x])), words };
  }
  function grow(r) {
    const w = r.words; if (!w) return r;
    return { ...r, steps: r.steps.map((a) => a.map(([l, m, f, t, o]) => [w[l], m, w[f], w[t], o.map((x) => w[x])])), lines: r.lines.map((a) => a.map(([l, ...x]) => [w[l], ...x])) };
  }
  const api = { everything, shrink, grow, alsoRuns, lonely, SET, loadTransit, transitTo, transitSteps, directLines, loadCycle, cycleTo, cyclePath, loadWalk, walkTo, walkPath, wait };
  if (typeof module != "undefined") module.exports = api; else root.Engine = api;
})(typeof self != "undefined" ? self : this);
