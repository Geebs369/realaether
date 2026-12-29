/* Sky Companion — vanilla client-side PWA. No backend. */
(function () {
  "use strict";

  var STORAGE_LOC = "skycompanion.location";
  var STORAGE_ALERTS = "skycompanion.alerts";
  var STORAGE_NOTIFIED = "skycompanion.notified";

  var URLS = {
    kp1m: "https://services.swpc.noaa.gov/json/planetary_k_index_1m.json",
    kp3h: "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json",
    kpForecast: "https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json",
    windSpeed: "https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json",
    windMag: "https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json",
    flux: "https://services.swpc.noaa.gov/products/summary/10cm-flux.json",
    flares: "https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json",
    xrays: "https://services.swpc.noaa.gov/json/goes/primary/xrays-6-hour.json",
    ovation: "https://services.swpc.noaa.gov/json/ovation_aurora_latest.json",
    cad: "https://ssd-api.jpl.nasa.gov/cad.api?date-min=now&date-max=%2B60&dist-max=0.05&sort=date&fullname=true",
    flybys: "./data/flybys.json",
    impactUpcoming: "../impact/data/upcoming.json",
    quakes: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson",
    tle: "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=tle",
    tleFallback: "https://tle.ivanstanojevic.me/api/tle/25544",
    outlook27: "https://services.swpc.noaa.gov/text/27-day-outlook.txt",
    issNow: "https://api.wheretheiss.at/v1/satellites/25544",
    geo: "https://geocoding-api.open-meteo.com/v1/search",
    protons: "https://services.swpc.noaa.gov/json/goes/primary/integral-protons-6-hour.json"
  };

  var SOURCES_HTML =
    'NOAA SWPC (Kp, solar wind summaries, 10.7 cm flux, GOES X-rays, OVATION) · ' +
    'RealAether NEO tracker (same-origin flybys) · ' +
    'Celestrak / satellite.js (ISS passes) · Where The ISS At (position fallback) · ' +
    'USGS M4.5+ earthquakes · Open-Meteo geocoding and forecast model (temperature inversions) · ' +
    'GOES proton flux (NOAA SWPC) · moon phase and twilight computed on-device.';

  var DEFAULT_ALERTS = { kp: 5, flare: "M", aurora: 25, quake: 6, iss: true, notify: false };

  var state = {
    location: null,
    alerts: loadAlerts(),
    data: {},
    errors: {},
    updatedAt: null,
    loading: false
  };

  function $(id) { return document.getElementById(id); }
  function on(el, ev, fn) { if (el) el.addEventListener(ev, fn); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function loadLoc() {
    try {
      var raw = localStorage.getItem(STORAGE_LOC);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (typeof o.lat !== "number" || typeof o.lon !== "number") return null;
      if (o.lat < -90 || o.lat > 90 || o.lon < -180 || o.lon > 180) return null;
      return o;
    } catch (e) { return null; }
  }

  function saveLoc(loc) {
    state.location = loc;
    if (!loc) localStorage.removeItem(STORAGE_LOC);
    else localStorage.setItem(STORAGE_LOC, JSON.stringify(loc));
    syncLocChip();
  }

  function loadAlerts() {
    try {
      return Object.assign({}, DEFAULT_ALERTS, JSON.parse(localStorage.getItem(STORAGE_ALERTS) || "{}"));
    } catch (e) { return Object.assign({}, DEFAULT_ALERTS); }
  }

  function saveAlerts() {
    var a = {
      kp: +$("th-kp").value,
      flare: $("th-flare").value,
      aurora: +$("th-aurora").value,
      quake: +$("th-quake").value,
      iss: $("th-iss").checked,
      notify: $("th-notify").checked
    };
    state.alerts = a;
    localStorage.setItem(STORAGE_ALERTS, JSON.stringify(a));
    $("alert-status").textContent = "Thresholds saved on this device.";
    maybeNotify(true);
  }

  function tzOf() {
    return (state.location && state.location.tz) || undefined;
  }

  function fmtTime(date, opts) {
    if (!date) return "—";
    var o = Object.assign({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }, opts || {});
    if (tzOf()) o.timeZone = tzOf();
    try { return new Intl.DateTimeFormat(undefined, o).format(date); }
    catch (e) { return date.toLocaleString(); }
  }

  function fmtClock(date) {
    return fmtTime(date, { month: undefined, day: undefined, hour: "numeric", minute: "2-digit" });
  }

  function relTime(date) {
    if (!date) return "";
    var s = Math.round((date.getTime() - Date.now()) / 1000);
    if (Math.abs(s) < 10) return "just now";
    var past = s <= 0;
    s = Math.abs(s);
    var t;
    if (s < 90) t = s + "s";
    else if (s < 90 * 60) t = Math.round(s / 60) + " min";
    else if (s < 36 * 3600) t = (Math.floor(s / 3600) + "h " + Math.round((s % 3600) / 60) + "m");
    else t = Math.round(s / 86400) + "d";
    return past ? t + " ago" : "in " + t;
  }

  function parseWhen(v) {
    if (v == null) return null;
    if (typeof v === "number") return new Date(v < 1e12 ? v * 1000 : v);
    var s = String(v).trim();
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) && s.indexOf("T") < 0) s = s.replace(" ", "T") + "Z";
    if (/^\d{4}-\d{2}-\d{2}T/.test(s) && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) s += "Z";
    var d = new Date(s);
    return isNaN(d) ? null : d;
  }

  function asRows(data) {
    if (!Array.isArray(data) || !data.length) return [];
    if (Array.isArray(data[0])) {
      var keys = data[0];
      return data.slice(1).map(function (r) {
        var o = {};
        keys.forEach(function (k, i) { o[k] = r[i]; });
        return o;
      });
    }
    return data;
  }

  function last(arr) { return arr && arr.length ? arr[arr.length - 1] : null; }

  function num(v) {
    if (v == null || v === "") return null;
    var n = +v;
    return isFinite(n) ? n : null;
  }

  function fetchJson(url, timeout) {
    return fetchText(url, timeout).then(function (t) { return JSON.parse(t); });
  }

  function fetchText(url, timeout) {
    var ctrl = new AbortController();
    var to = setTimeout(function () { ctrl.abort(); }, timeout || 18000);
    return fetch(url, { signal: ctrl.signal, cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .finally(function () { clearTimeout(to); });
  }

  function settled(name, promise) {
    return promise.then(function (v) {
      state.data[name] = v;
      delete state.errors[name];
      return v;
    }, function (err) {
      state.errors[name] = err && err.message ? err.message : String(err);
      return null;
    });
  }

  /* ---------- domain helpers ---------- */

  function kpValue(row) {
    if (!row) return null;
    return num(row.estimated_kp != null ? row.estimated_kp : (row.Kp != null ? row.Kp : (row.kp != null ? row.kp : row.kp_index)));
  }

  function gScale(kp) {
    if (kp == null) return "—";
    if (kp >= 9) return "G5 extreme";
    if (kp >= 8) return "G4 severe";
    if (kp >= 7) return "G3 strong";
    if (kp >= 6) return "G2 moderate";
    if (kp >= 5) return "G1 minor storm";
    if (kp >= 4) return "Active";
    if (kp >= 3) return "Unsettled";
    return "Quiet";
  }

  function kpClass(kp) {
    if (kp == null) return "";
    if (kp >= 5) return "storm";
    if (kp >= 4) return "watch";
    return "quiet";
  }

  function fluxToClass(f) {
    if (f == null || f < 0) return null;
    var bands = [["X", 1e-4], ["M", 1e-5], ["C", 1e-6], ["B", 1e-7], ["A", 1e-8]];
    for (var i = 0; i < bands.length; i++) {
      if (f >= bands[i][1]) {
        var n = f / bands[i][1];
        return bands[i][0] + n.toFixed(n >= 10 ? 0 : 1);
      }
    }
    return "A0.0";
  }

  function flareRank(cls) {
    if (!cls) return 0;
    var s = String(cls).trim().toUpperCase();
    var L = s.charAt(0);
    var n = parseFloat(s.slice(1));
    if (!isFinite(n)) n = 0;
    var base = { A: 0, B: 1, C: 2, M: 3, X: 4 }[L];
    if (base == null) return 0;
    return base + Math.min(n, 9.9) / 10;
  }

  function bandLabel(score) {
    if (score >= 3.5) return "excellent";
    if (score >= 2.5) return "good";
    if (score >= 1.5) return "fair";
    if (score >= 0.5) return "poor";
    return "closed";
  }

  function estimateBands(sfi, kp, flareCls, vhf) {
    sfi = sfi == null ? 70 : sfi;
    kp = kp == null ? 2 : kp;
    var sfiAdj = sfi >= 180 ? 1.2 : sfi >= 150 ? 0.8 : sfi >= 120 ? 0.4 : sfi >= 90 ? 0 : sfi >= 70 ? -0.4 : -1;
    var kpAdj = kp >= 7 ? -2 : kp >= 5 ? -1.4 : kp >= 4 ? -0.6 : 0;
    var defs = [
      { name: "80m - Ham", day: 1.2, night: 3.2 },
      { name: "40m - Ham", day: 2.0, night: 3.6 },
      { name: "20m - Ham", day: 3.2, night: 3.0 },
      { name: "15m - Ham", day: sfi >= 90 ? 3.0 : 2.0, night: sfi >= 130 ? 2.0 : 0.8 },
      /* 11m CB (26.965–27.405 MHz) sits between 15m and 10m: thresholds and base
         scores are set halfway between the 15m and 10m rows, same adjustments. */
      { name: "11m - CB", day: sfi >= 120 ? 3.1 : sfi >= 90 ? 2.5 : 1.4, night: sfi >= 160 ? 1.75 : sfi >= 145 ? 1.1 : 0.5 },
      { name: "10m - Ham", day: sfi >= 120 ? 3.2 : sfi >= 90 ? 2.0 : 0.8, night: sfi >= 160 ? 1.5 : 0.2 }
    ];
    var out = defs.map(function (b) {
      var day = Math.max(0, Math.min(4, b.day + sfiAdj + kpAdj));
      var night = Math.max(0, Math.min(4, b.night + sfiAdj * 0.5 + kpAdj));
      if (flareRank(flareCls) >= 3.5) day = Math.max(0, day - 2); /* M5+ dayside absorption */
      if (flareRank(flareCls) >= 4) day = 0;
      return { name: b.name, day: day, night: night, dayL: bandLabel(day), nightL: bandLabel(night) };
    });
    /* VHF/UHF are mostly line of sight and are not scored with the HF formula.
       Only honest, modest notes from Kp: a geomagnetic storm (Kp >= 5) can bring
       auroral propagation on 2m at higher latitudes; UHF aurora is rare, so 70cm
       stays "line of sight". These rows are never labelled "closed". */
    /* vhf (optional) carries labels from vhfFactors(); without it, the original Kp-only rule applies. */
    var aurora = kp >= 5;
    var twoM = aurora ? "aurora possible" : "line of sight";
    var v = vhf || { twoM: { dayL: twoM, nightL: twoM }, uhf: { dayL: "line of sight", nightL: "line of sight" } };
    out.push({ name: "2m - VHF Ham", dayL: v.twoM.dayL, nightL: v.twoM.nightL, los: true });
    out.push({ name: "70cm - UHF Ham / GMRS", dayL: v.uhf.dayL, nightL: v.uhf.nightL, los: true });
    return out;
  }

  /* Long two-word labels may break after the first word on narrow screens. */
  function pillText(label) {
    var t = String(label);
    var i = t.indexOf(" ");
    if (i < 0 || t.indexOf(" ", i + 1) >= 0) return esc(t);
    return esc(t.slice(0, i + 1)) + "<wbr>" + esc(t.slice(i + 1));
  }

  function pillClass(label) {
    return String(label).replace(/\s+/g, "-");
  }

  function wrapLon(lon) {
    return ((lon % 360) + 360) % 360;
  }

  function ovationAt(grid, lon, lat) {
    if (!grid || !grid.length) return null;
    var L = Math.round(wrapLon(lon));
    if (L === 360) L = 0;
    var B = Math.max(-90, Math.min(90, Math.round(lat)));
    var hit = null, maxAtLon = 0, maxLat = null;
    for (var i = 0; i < grid.length; i++) {
      var p = grid[i];
      if (!p || p.length < 3) continue;
      if (p[0] === L) {
        if (p[2] > maxAtLon) { maxAtLon = p[2]; maxLat = p[1]; }
        if (p[1] === B) hit = p[2];
      }
    }
    return { value: hit, maxAtLon: maxAtLon, maxLat: maxLat };
  }

  /* Rough Kp/latitude fallback if OVATION is missing. */
  function auroraFromKp(lat, kp) {
    if (lat == null || kp == null) return null;
    var edge = 67.5 - 2.0 * kp; /* equatorward oval, geographic approx */
    var ml = Math.abs(lat);
    if (ml >= edge + 3) return { pct: Math.min(90, 40 + (ml - edge) * 6 + kp * 4), via: "kp" };
    if (ml >= edge) return { pct: Math.min(70, 20 + (ml - edge) * 8 + kp * 3), via: "kp" };
    if (ml >= edge - 6) return { pct: Math.max(2, 12 - (edge - ml) * 2 + kp), via: "kp" };
    return { pct: Math.max(0, Math.round(kp)), via: "kp" };
  }

  function padTle(line) {
    var l = String(line).replace(/\r/g, "").trimEnd();
    if (l.length < 69) l = (l + "                                                                   ").slice(0, 69);
    return l;
  }

  function parseTle(text) {
    var lines = String(text).replace(/\r/g, "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    var l1 = lines.find(function (l) { return /^1 25544/.test(l); });
    var l2 = lines.find(function (l) { return /^2 25544/.test(l); });
    if (l1 && l2) return { name: "ISS (ZARYA)", line1: padTle(l1), line2: padTle(l2) };
    return null;
  }

  function satSunlit(eci, date) {
    if (!window.Astro || !eci) return null;
    var sun = Astro.sunEciKm(date);
    var su = Math.sqrt(sun.x * sun.x + sun.y * sun.y + sun.z * sun.z) || 1;
    var ux = sun.x / su, uy = sun.y / su, uz = sun.z / su;
    var proj = eci.x * ux + eci.y * uy + eci.z * uz;
    if (proj > 0) return true;
    var peri2 = eci.x * eci.x + eci.y * eci.y + eci.z * eci.z - proj * proj;
    var Re = 6378.137;
    return peri2 > Re * Re;
  }

  function issPasses(tle, lat, lon) {
    if (!window.satellite || !tle || lat == null || lon == null) return [];
    var satrec = satellite.twoline2satrec(tle.line1, tle.line2);
    var observer = {
      longitude: satellite.degreesToRadians(lon),
      latitude: satellite.degreesToRadians(lat),
      height: 0.05
    };
    var start = Date.now();
    var end = start + 36 * 3600 * 1000;
    var step = 30 * 1000;
    var passes = [];
    var cur = null;
    var minEl = 10 * Math.PI / 180;
    for (var t = start; t <= end; t += step) {
      var date = new Date(t);
      var pv = satellite.propagate(satrec, date);
      if (!pv || !pv.position) continue;
      var gmst = satellite.gstime(date);
      var ecf = satellite.eciToEcf(pv.position, gmst);
      var look = satellite.ecfToLookAngles(observer, ecf);
      var el = look.elevation;
      var vis = (window.Astro && Astro.isNight(date, lat, lon, -6) && satSunlit(pv.position, date));
      if (el >= minEl) {
        if (!cur) {
          cur = { aos: date, aosEl: el, maxEl: el, maxAt: date, los: date, azAos: look.azimuth, visible: !!vis };
        } else {
          cur.los = date;
          if (el > cur.maxEl) { cur.maxEl = el; cur.maxAt = date; cur.azMax = look.azimuth; }
          cur.visible = cur.visible || !!vis;
        }
      } else if (cur) {
        cur.maxElDeg = cur.maxEl * 180 / Math.PI;
        cur.azAosDeg = (cur.azAos || 0) * 180 / Math.PI;
        passes.push(cur);
        cur = null;
        if (passes.length >= 8) break;
      }
    }
    if (cur && passes.length < 8) {
      cur.maxElDeg = cur.maxEl * 180 / Math.PI;
      passes.push(cur);
    }
    return passes;
  }

  function paintMoonFace(el, phase) {
    if (!el || !phase) return;
    el.className = "moon-face";
    var pct = phase.percent;
    if (pct <= 5) el.classList.add("new");
    else if (pct >= 95) el.classList.add("full");
    /* waxing: shadow on the left; waning: shadow on the right, approx with inset */
    var shift = Math.round((50 - pct / 2));
    if (phase.waxing) {
      el.style.boxShadow = "inset " + (-Math.round(28 * (1 - pct / 100))) + "px 0 0 0 #0a0d1b, 0 0 0 2px #d4af37aa";
    } else {
      el.style.boxShadow = "inset " + Math.round(28 * (1 - pct / 100)) + "px 0 0 0 #0a0d1b, 0 0 0 2px #d4af37aa";
    }
    if (pct <= 5 || pct >= 95) el.style.boxShadow = "";
  }

  /* ---------- 2m VHF and 70cm / GMRS factors ----------
     2m and 70cm are mostly line of sight. These checks add a few well-known
     effects that can help or hurt reception and transmission, using public data
     the browser can fetch directly. They are rough estimates, never mark these
     rows "closed", and fall back to the plain Kp rule when data is missing.
       - Temperature inversion (Open-Meteo model profile): warm air over cooler
         air bends VHF/UHF signals back down, so range can be longer than usual
         ("ducting possible"). Needs a location.
       - Geomagnetic storm (Kp): auroral absorption and aurora scatter on 2m,
         mainly at higher latitudes. With a location, the threshold rises as
         latitude falls; without one, the original Kp >= 5 rule is kept.
       - Solar proton event (GOES >= 10 MeV protons >= 10 pfu): polar cap
         absorption, which matters for paths over the polar regions.
       - Strong X-ray flare (GOES M5 or stronger) while the Sun is up: solar
         radio bursts sometimes raise the noise floor for antennas pointed near
         the Sun. Only a rough proxy; shown as a note, not a pill. */

  var DUCT_LEVELS = [1000, 975, 950, 925, 900, 850, 800, 750, 700, 650, 600];
  var DUCT_MIN_C = 4;      /* warming with height, deg C, to call an inversion marked */
  var DUCT_HALF_SHARE = 0.34; /* share of a forecast half-day that must be inverted */

  function weatherUrl(loc) {
    var vars = ["temperature_2m", "surface_pressure"];
    DUCT_LEVELS.forEach(function (p) { vars.push("temperature_" + p + "hPa", "geopotential_height_" + p + "hPa"); });
    return "https://api.open-meteo.com/v1/forecast?latitude=" + loc.lat.toFixed(3) +
      "&longitude=" + loc.lon.toFixed(3) + "&hourly=" + vars.join(",") +
      "&forecast_days=7&past_days=1&timezone=UTC";
  }

  function loadWeatherProfile(loc) {
    if (!loc) return Promise.resolve(null);
    return fetchJson(weatherUrl(loc), 15000).then(function (j) {
      if (!j || !j.hourly || !Array.isArray(j.hourly.time)) throw new Error("weather profile missing");
      j._key = loc.lat.toFixed(3) + "," + loc.lon.toFixed(3);
      return j;
    });
  }

  /* Largest warming with height (deg C) between 2 m and ~1.6 km above ground. */
  function inversionAt(w, i) {
    var h = w.hourly;
    var t2 = num(h.temperature_2m && h.temperature_2m[i]);
    if (t2 == null) return null;
    var elev = num(w.elevation) || 0;
    var pts = [{ z: 2, t: t2 }];
    DUCT_LEVELS.forEach(function (p) {
      var z = num(h["geopotential_height_" + p + "hPa"] && h["geopotential_height_" + p + "hPa"][i]);
      var t = num(h["temperature_" + p + "hPa"] && h["temperature_" + p + "hPa"][i]);
      if (z == null || t == null) return;
      var agl = z - elev;
      if (agl < 40 || agl > 1600) return; /* skip levels under the ground or too high */
      pts.push({ z: agl, t: t });
    });
    if (pts.length < 2) return null;
    pts.sort(function (a, b) { return a.z - b.z; });
    var best = 0;
    for (var a = 0; a < pts.length; a++) {
      for (var b = a + 1; b < pts.length; b++) best = Math.max(best, pts[b].t - pts[a].t);
    }
    return best;
  }

  function weatherIndexAt(w, date) {
    var times = w.hourly.time;
    var best = -1, bestDiff = Infinity;
    for (var i = 0; i < times.length; i++) {
      var t = parseWhen(times[i]);
      if (!t) continue;
      var diff = Math.abs(t - date);
      if (diff < bestDiff) { bestDiff = diff; best = i; }
    }
    return bestDiff <= 90 * 60 * 1000 ? best : -1;
  }

  function proton10(rows) {
    if (!Array.isArray(rows)) return null;
    for (var i = rows.length - 1; i >= 0; i--) {
      if (rows[i] && rows[i].energy === ">=10 MeV") {
        var t = parseWhen(rows[i].time_tag);
        if (t && Date.now() - t.getTime() > 6 * 3600 * 1000) return null;
        return num(rows[i].flux);
      }
    }
    return null;
  }

  function sunUp(date, loc) {
    if (loc && window.Astro && Astro.sunAlt) return Astro.sunAlt(date, loc.lat, loc.lon) > 0;
    var hr = date.getHours();
    return hr >= 6 && hr < 18;
  }

  /* Minimum Kp for "aurora possible" on 2m. Unset location keeps the old Kp >= 5 rule. */
  function auroraKpMin(loc) {
    if (!loc) return 5;
    var a = Math.abs(loc.lat);
    if (a >= 55) return 4;
    if (a >= 45) return 5;
    if (a >= 40) return 6;
    if (a >= 35) return 7;
    if (a >= 30) return 8;
    return 9;
  }

  function polarRelevant(loc) {
    return !loc || Math.abs(loc.lat) >= 55;
  }

  function vhfFactors(ctx) {
    var loc = ctx.loc, kp = ctx.kp, now = ctx.now;
    var kpMin = auroraKpMin(loc);
    var aurora = kp != null && kp >= kpMin;
    var stormHigh = kp != null && kp >= 7 && polarRelevant(loc);

    var duct = null;
    if (loc && ctx.weather && ctx.weather._key === loc.lat.toFixed(3) + "," + loc.lon.toFixed(3)) {
      var idx = weatherIndexAt(ctx.weather, now);
      if (idx >= 0) duct = inversionAt(ctx.weather, idx);
    }
    var ducting = duct != null && duct >= DUCT_MIN_C;

    var p10 = ctx.proton10;
    var protonStorm = p10 != null && p10 >= 10;

    var day = sunUp(now, loc);
    var flareStrong = flareRank(ctx.flareCls) >= 3.5 && day;

    function pick(isTwoM) {
      if (isTwoM && aurora) return "aurora possible";
      if (stormHigh || (protonStorm && polarRelevant(loc))) return "storm effects";
      if (ducting) return "ducting possible";
      return "line of sight";
    }
    var L2 = pick(true), LU = pick(false);
    return {
      twoM: { dayL: L2, nightL: L2 },
      uhf: { dayL: LU, nightL: LU },
      aurora: aurora, kpMin: kpMin, stormHigh: stormHigh,
      duct: duct, ducting: ducting, weatherOk: duct != null,
      proton10: p10, protonStorm: protonStorm,
      flareStrong: flareStrong, flareCls: ctx.flareCls, day: day, kp: kp
    };
  }

  function renderVhfNotes(f, loc) {
    ["hf-vhf-notes", "radio-vhf-notes"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      if (!f) { el.innerHTML = ""; return; }
      var items = [];
      if (f.aurora) {
        items.push("Geomagnetic storm (Kp " + f.kp.toFixed(1) + "): aurora scatter can carry 2m signals well beyond the horizon" +
          (loc && Math.abs(loc.lat) < 45 ? ", mostly from higher latitudes" : "") +
          ". Signals bounced off the aurora sound distorted.");
      }
      if (f.stormHigh) {
        items.push("Strong geomagnetic storm (Kp " + f.kp.toFixed(1) + "): auroral absorption can weaken 2m and 70cm signals on paths toward the polar regions.");
      } else if (f.kp != null && f.kp >= 5 && polarRelevant(loc) && !f.aurora) {
        items.push("Geomagnetic storm (Kp " + f.kp.toFixed(1) + "): paths toward the auroral zone may be weaker.");
      }
      if (f.protonStorm) {
        items.push("Solar radiation storm (GOES ≥10 MeV protons " + (f.proton10 >= 100 ? Math.round(f.proton10) : f.proton10.toFixed(1)) +
          " pfu): polar cap absorption can weaken signals on paths over the polar regions" +
          (loc && Math.abs(loc.lat) < 55 ? "; local line-of-sight use is rarely affected" : "") + ".");
      }
      if (f.flareStrong) {
        items.push("Strong solar flare in progress (" + esc(f.flareCls) + ") with the Sun up: solar radio bursts sometimes add noise when an antenna points near the Sun. Most local contacts are unaffected.");
      }
      if (f.ducting) {
        items.push("Temperature inversion of about " + Math.round(f.duct) + "°C in the lowest 1.5 km: 2m and 70cm signals can travel farther than usual (tropospheric ducting).");
      }
      var html = '<p class="vhf-hd">2m &amp; 70cm / GMRS factors</p>';
      if (items.length) {
        html += "<ul>" + items.map(function (t) { return "<li>" + t + "</li>"; }).join("") + "</ul>";
      } else {
        html += '<p class="vhf-none">No interference or enhancement factors flagged right now.</p>';
      }
      var checked = ["temperature inversions" + (loc ? "" : " (set a location to check)"), "geomagnetic storms", "solar proton events", "strong flares"];
      html += '<p class="vhf-src">Checked: ' + checked.join(", ") + ". Estimates from Open-Meteo model temperatures and NOAA SWPC data. " +
        "Terrain, antenna height, and local radio noise matter more for everyday range." +
        (loc ? "" : " " + '<button type="button" class="vhf-setloc" data-setloc>Set location</button>') + "</p>";
      if (loc && !f.weatherOk) html += '<p class="vhf-src">Weather profile unavailable, so inversions are not checked right now.</p>';
      el.innerHTML = html;
    });
  }

  function localParts(date, loc) {
    var tz = tzOf();
    if (!tz && loc) {
      /* No saved time zone: use mean solar time from longitude. */
      var d = new Date(date.getTime() + Math.round(loc.lon / 15) * 3600 * 1000);
      return { wd: d.getUTCDay(), hour: d.getUTCHours(), key: d.toISOString().slice(0, 10) };
    }
    try {
      var f = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" });
      var o = {};
      f.formatToParts(date).forEach(function (p) { o[p.type] = p.value; });
      var wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday);
      return { wd: wd, hour: (+o.hour) % 24, key: o.year + "-" + o.month + "-" + o.day };
    } catch (e) {
      return { wd: date.getDay(), hour: date.getHours(), key: date.toDateString() };
    }
  }

  /* Forecast notes for 2m and 70cm. Nights are named by the local evening they start on,
     so the early hours after midnight count toward the previous evening. */
  function vhfForecastNotes(fc, loc, weather) {
    if (!fc || !fc.days || !fc.days.length) return "";
    var kpMin = auroraKpMin(loc);
    var aur = [], parts = [];
    fc.days.forEach(function (d) {
      if (d.kp != null && d.kp >= kpMin) aur.push(fcDayLabel(d.date).wd);
    });
    if (aur.length) parts.push("2m aurora possible " + aur.join(", ") + " (forecast Kp " + kpMin + " or higher" +
      (loc ? " for your latitude" : "") + ", UTC dates).");
    var wOk = !!(loc && weather && weather._key === loc.lat.toFixed(3) + "," + loc.lon.toFixed(3));
    if (!loc) {
      parts.push({ html: esc("Set a location to also check your own area for temperature inversions.") +
        " " + '<button type="button" class="vhf-setloc" data-setloc>Set location</button>' });
    } else if (wOk) {
      var first = fc.days[0].date, last = fc.days[fc.days.length - 1].date;
      var buckets = {}, order = [];
      weather.hourly.time.forEach(function (ts, i) {
        var t = parseWhen(ts);
        if (!t) return;
        var lp = localParts(t, loc);
        var night = !sunUp(t, loc);
        var key = lp.key, wd = lp.wd;
        if (night && lp.hour < 12) {
          var prev = new Date(Date.UTC(+lp.key.slice(0, 4), +lp.key.slice(5, 7) - 1, +lp.key.slice(8, 10)) - 86400000);
          key = prev.toISOString().slice(0, 10);
          wd = prev.getUTCDay();
        }
        if (key < first || key > last) return;
        var s = inversionAt(weather, i);
        if (s == null) return;
        var bk = key + (night ? "n" : "d");
        if (!buckets[bk]) { buckets[bk] = { inv: 0, n: 0, label: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][wd] + (night ? " night" : " day"), key: key, night: night }; order.push(bk); }
        buckets[bk].n++;
        if (s >= DUCT_MIN_C) buckets[bk].inv++;
      });
      var full = [], some = [], counted = 0;
      order.sort().forEach(function (bk) {
        var b = buckets[bk];
        if (b.n < 3) return;
        counted++;
        var share = b.inv / b.n;
        if (share >= DUCT_HALF_SHARE) full.push(b.label);
        else if (b.inv >= 2) some.push(b.label);
      });
      if (counted) {
        if (full.length || some.length) {
          var txt = [];
          if (full.length) txt.push("Temperature inversion at your location: " + full.join(", "));
          if (some.length) txt.push((full.length ? "and for part of " : "Temperature inversion at your location for part of ") + some.join(", "));
          parts.push(txt.join(", ") + " (a separate, temperature-only check; your local time).");
        } else {
          parts.push("No marked temperature inversions at your location in the forecast.");
        }
      }
    }
    if (!parts.length) return "";
    return '<p class="vhf-fc">' + parts.map(function (t) { return typeof t === "string" ? esc(t) : t.html; }).join(" ") + "</p>";
  }


  /* ---------- Atmospheric ducting (2m / 70cm) ----------
     Radio refractivity N = 77.6*P/T + 3.73e5*e/T^2, modified refractivity
     M = N + 0.157*h. Ducting when dM/dh < 0 in any layer from the ground to
     ~3 km (a trapping layer). "Enhanced" when not ducting but some layer bends
     more than normal (dN/dh <= -79 N/km, super-refraction). Same method as the
     server-side Upstate SC check that writes data/ducting.json. */
  var DUCT_LEVELS_N = [1000, 975, 950, 925, 900, 850, 800, 700];
  var ductInfo = null;       /* parsed ducting.json, or null */
  var ductLoaded = false;

  function esHpa(tc) { return 6.112 * Math.exp(17.67 * tc / (tc + 243.5)); }
  function refractivityN(p, tc, rh) {
    var t = tc + 273.15;
    var e = Math.max(0, Math.min(100, rh)) / 100 * esHpa(tc);
    return 77.6 * p / t + 3.73e5 * e / (t * t);
  }

  function ductProfile(j) {
    var h = j.hourly, cur = j.current || {};
    if (!h || !Array.isArray(h.time) || !h.time.length) throw new Error("profile missing");
    var ct = parseWhen(cur.time) || new Date();
    var i = 0, bd = Infinity;
    h.time.forEach(function (ts, k) {
      var t = parseWhen(ts);
      if (!t) return;
      var dd = Math.abs(t - ct);
      if (dd < bd) { bd = dd; i = k; }
    });
    var elev = num(j.elevation) || 0;
    var ps = num(cur.surface_pressure);
    var pts = [];
    var ts = num(cur.temperature_2m), rhs = num(cur.relative_humidity_2m);
    if (ts != null && rhs != null && ps != null) pts.push({ h: 2, p: ps, t: ts, rh: rhs });
    DUCT_LEVELS_N.forEach(function (L) {
      var z = num(h["geopotential_height_" + L + "hPa"] && h["geopotential_height_" + L + "hPa"][i]);
      var t = num(h["temperature_" + L + "hPa"] && h["temperature_" + L + "hPa"][i]);
      var rh = num(h["relative_humidity_" + L + "hPa"] && h["relative_humidity_" + L + "hPa"][i]);
      if (z == null || t == null || rh == null) return;
      var agl = z - elev;
      if (agl < 30 || agl > 3800) return;
      if (ps != null && L > ps + 1) return;
      pts.push({ h: agl, p: L, t: t, rh: rh });
    });
    pts.sort(function (a, b) { return a.h - b.h; });
    pts.forEach(function (q) { q.N = refractivityN(q.p, q.t, q.rh); q.M = q.N + 0.157 * q.h; });
    var layers = [];
    for (var k = 0; k + 1 < pts.length; k++) {
      var a = pts[k], b = pts[k + 1], dz = b.h - a.h;
      if (dz < 20) continue;
      if (a.h > 3000) break;
      layers.push({ base: Math.round(a.h), top: Math.round(b.h),
        dNdh: (b.N - a.N) / dz * 1000, dMdh: (b.M - a.M) / dz * 1000 });
    }
    if (layers.length < 2) throw new Error("profile too sparse");
    var trap = layers.filter(function (l) { return l.dMdh < 0; });
    var strongest = layers.reduce(function (m, l) { return l.dNdh < m.dNdh ? l : m; }, layers[0]);
    var state, pick;
    if (trap.length) {
      state = "ducting";
      pick = trap.reduce(function (m, l) { return l.dMdh < m.dMdh ? l : m; }, trap[0]);
    } else if (strongest.dNdh <= -79) { state = "enhanced"; pick = strongest; }
    else { state = "normal"; pick = strongest; }
    return { state: state, layer: pick, strongest: strongest, time: h.time[i], layers: layers };
  }

  function ductProfileUrl(lat, lon) {
    var vars = [];
    DUCT_LEVELS_N.forEach(function (L) {
      vars.push("temperature_" + L + "hPa", "relative_humidity_" + L + "hPa", "geopotential_height_" + L + "hPa");
    });
    return "https://api.open-meteo.com/v1/forecast?latitude=" + lat.toFixed(4) + "&longitude=" + lon.toFixed(4) +
      "&current=temperature_2m,relative_humidity_2m,surface_pressure,weather_code,wind_speed_10m,wind_direction_10m" +
      "&hourly=" + vars.join(",") + "&past_hours=2&forecast_hours=2&timezone=auto";
  }

  function fmt24(iso, tz) {
    /* Open-Meteo local times (timezone=auto) come without an offset: show as-is in 24-hour form. */
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso || ""));
    if (!m) return "";
    var mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m[2] - 1];
    return mon + " " + (+m[3]) + ", " + m[4] + ":" + m[5] + (tz && !/^GMT/.test(tz) ? " " + tz : " local");
  }

  function fmtEt24(isoUtc) {
    var d = parseWhen(isoUtc);
    if (!d) return "";
    try {
      var f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      var o = {};
      f.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
      return o.month + " " + (+o.day) + ", " + o.hour + ":" + o.minute + " ET";
    } catch (e) { return ""; }
  }

  function ductFresh(info) {
    if (!info || info.status !== "ok") return false;
    var g = parseWhen(info.data_time_utc);
    return !!g && (Date.now() - g.getTime()) < 6 * 3600 * 1000;
  }

  function ductPill() {
    if (!ductLoaded) return { text: "Atmospheric ducting: …", cls: "duct-nodata", title: "Loading the Upstate SC refractivity profile" };
    if (!ductFresh(ductInfo)) return { text: "Atmospheric ducting: No data", cls: "duct-nodata", title: "The refractivity profile is unavailable right now." };
    var when = fmtEt24(ductInfo.data_time_utc);
    var lay = Math.round(ductInfo.layer_base_m) + "–" + Math.round(ductInfo.layer_top_m) + " m";
    if (ductInfo.ducting) return { text: "Atmospheric ducting: Yes", cls: "duct-yes",
      title: "Trapping layer about " + lay + " above ground over " + ductInfo.area + " (model profile, " + when + ")." };
    if (ductInfo.enhanced) return { text: "Atmospheric ducting: No", extra: "Enhanced", cls: "duct-enh",
      title: "No trapping layer, but super-refraction about " + lay + " above ground (" + ductInfo.min_dNdh + " N/km): signals bend a bit more than normal. " + ductInfo.area + " model profile, " + when + "." };
    return { text: "Atmospheric ducting: No", cls: "duct-no",
      title: "No trapping layer in the lowest 3 km over " + ductInfo.area + " (model profile, " + when + ")." };
  }

  function renderDuctFoot() {
    var txt;
    if (!ductLoaded) txt = "";
    else if (!ductFresh(ductInfo)) txt = "Atmospheric ducting: No data right now. 2m and 70cm are normally line-of-sight.";
    else {
      var when = fmtEt24(ductInfo.data_time_utc);
      var lay = Math.round(ductInfo.layer_base_m) + "–" + Math.round(ductInfo.layer_top_m) + " m";
      if (ductInfo.ducting) txt = "Ducting: Yes. A trapping layer about " + lay + " above ground is bending 2m and 70cm signals back down, so they can travel well beyond the horizon.";
      else if (ductInfo.enhanced) txt = "Ducting: No. Enhanced: super-refraction about " + lay + " above ground (" + ductInfo.min_dNdh + " N/km), so signals bend a little more than normal, but nothing is trapped.";
      else txt = "Ducting: No. No trapping layer in the lowest 3 km, so 2m and 70cm stay line-of-sight.";
      txt += " From the refractivity profile over " + ductInfo.area + ", model data for " + when + ".";
    }
    ["hf-duct-foot", "radio-duct-foot"].forEach(function (id) {
      var el = $(id);
      if (el) el.textContent = txt;
    });
  }

  /* Daily ducting forecast for the 5-day grid, from data/ducting_forecast.json
     (same refractivity method, run for every forecast hour). */
  var ductFc = null;
  function ductFcDay(date) {
    if (!ductFc || ductFc.status !== "ok" || !Array.isArray(ductFc.days)) return null;
    var g = parseWhen(ductFc.generated_utc);
    if (!g || Date.now() - g.getTime() > 36 * 3600 * 1000) return null;
    return ductFc.days.filter(function (d) { return d.date === date; })[0] || null;
  }
  function ductFcWindows(d) {
    var w = (d.windows || []).slice();
    if (w.length > 3) w = w.slice(0, 3).concat(["more"]);
    return w.join(", ").replace(/-/g, "–") + " ET";
  }
  function ductFcCell(name, date, l) {
    var d = ductFcDay(date), cls = "nodata", top = "–", sub = "", txt = "no ducting forecast";
    if (d) {
      var lay = Math.round(d.layer_base_m) + "–" + Math.round(d.layer_top_m) + " m";
      if (d.ducting) { cls = "yes"; top = "Yes"; sub = d.hours + "h"; txt = "ducting Yes, " + ductFcWindows(d) + ", about " + lay + " up"; }
      else if (d.enhanced) { cls = "enh"; top = "No"; sub = "Enh"; txt = "ducting No, Enhanced " + ductFcWindows(d) + ", about " + lay + " up"; }
      else { cls = "no"; top = "No"; txt = "ducting No"; }
    }
    var label = esc(name + " · " + l.wd + " " + l.dm + " · " + txt);
    return '<span class="fc-cell fc-duct fc-duct-' + cls + '" role="img" title="' + label + '" aria-label="' + label + '"><b>' + top + "</b>" +
      (sub ? "<small>" + sub + "</small>" : "") + "</span>";
  }
  function ductFcLegend(days) {
    var html = '<div class="fc-dlegend"><p class="fc-dhead">2m &amp; 70cm: atmospheric ducting, Upstate SC</p>' +
      '<p class="fc-keys"><span><span class="fc-key fc-duct-yes">Yes</span> trapping layer forecast (hours shown)</span>' +
      '<span><span class="fc-key fc-duct-enh">No <small>Enh</small></span> Enhanced: signals bend a bit more than normal</span>' +
      '<span><span class="fc-key fc-duct-no">No</span> neither</span></p>';
    var any = false, notes = [];
    days.forEach(function (x) {
      var d = ductFcDay(x.date);
      if (!d) return;
      any = true;
      if (d.ducting || d.enhanced) notes.push(fcDayLabel(x.date).wd + " " + (d.ducting ? "ducting " : "enhanced ") + ductFcWindows(d));
    });
    if (!any) html += '<p class="fc-dnote">The ducting forecast is unavailable right now.</p>';
    else {
      if (notes.length) html += '<p class="fc-dnote">' + esc(notes.join(" · ")) + ".</p>";
      html += '<p class="fc-dnote">Same refractivity check as the live readout, run on each hour of the Open-Meteo forecast. A day is marked when the condition lasts at least ' +
        (ductFc.min_hours || 2) + " hours (Eastern dates).</p>";
    }
    return html + "</div>";
  }

  function loadDucting() {
    var fcLoad = fetchJson("./data/ducting_forecast.json", 8000).then(function (j) { ductFc = j; }).catch(function () {});
    return Promise.all([fcLoad, fetchJson("./data/ducting.json", 8000).then(function (j) {
      ductInfo = j; ductLoaded = true;
    }).catch(function () {
      ductLoaded = true;
      if (!ductFresh(ductInfo)) ductInfo = null;
    })]);
  }


  /* ---------- Check your area (US ZIP) ----------
     Runs entirely in the visitor's browser: ZIP -> api.zippopotam.us (lat/lon),
     then Open-Meteo for current weather and the pressure-level profile, and the
     same ducting check as above. Nothing is stored or sent anywhere else. */
  var WMO = { 0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Rime fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Light showers", 81: "Showers",
    82: "Violent showers", 85: "Snow showers", 86: "Snow showers", 95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with hail" };

  function compass(deg) {
    if (deg == null) return "";
    return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8];
  }

  function zipAurora(lat, lon) {
    var kp = kpValue(state.data.kp1m);
    var have = state.data.ovation;
    var p = have ? Promise.resolve(have) : fetchJson(URLS.ovation, 25000).then(function (j) { state.data.ovation = j; return j; }).catch(function () { return null; });
    return p.then(function (ov) {
      if (ov && ov.coordinates) {
        var r = ovationAt(ov.coordinates, lon, lat);
        if (r && r.value != null) return { pct: r.value, via: "NOAA OVATION model", kp: kp };
      }
      var f = auroraFromKp(lat, kp);
      if (f) return { pct: Math.round(f.pct), via: "estimate from Kp and latitude", kp: kp };
      return null;
    });
  }

  function auroraWords(pct, lat) {
    if (pct == null) return "";
    if (Math.abs(lat) < 25) return "";
    if (pct >= 50) return "Aurora likely if skies are dark and clear.";
    if (pct >= 10) return "Aurora possible low on the northern horizon if skies are dark.";
    return "Aurora unlikely.";
  }

  function zipDuctText(r) {
    var lay = r.layer.base + "–" + r.layer.top + " m";
    if (r.state === "ducting") return { main: "Atmospheric ducting: Yes", cls: "duct-yes",
      note: "Trapping layer about " + lay + " above ground: 2m and 70cm signals can travel well beyond the horizon." };
    if (r.state === "enhanced") return { main: "Atmospheric ducting: No", extra: "Enhanced", cls: "duct-enh",
      note: "Super-refraction about " + lay + " above ground (" + Math.round(r.strongest.dNdh) + " N/km): signals bend a little more than normal, but nothing is trapped." };
    return { main: "Atmospheric ducting: No", cls: "duct-no",
      note: "No trapping layer in the lowest 3 km, so 2m and 70cm stay line-of-sight." };
  }

  function runZipCheck(form) {
    var card = form.parentNode;
    var input = form.querySelector("[data-zip-input]");
    var out = card.querySelector("[data-zip-out]");
    var zip = String(input.value || "").trim();
    if (!/^\d{5}$/.test(zip)) {
      out.innerHTML = '<p class="zip-err">Please enter a 5-digit US ZIP code.</p>';
      input.focus();
      return;
    }
    out.innerHTML = '<p class="zip-wait">Checking ' + esc(zip) + '…</p>';
    fetchJson("https://api.zippopotam.us/us/" + zip, 12000).then(function (z) {
      var pl = z && z.places && z.places[0];
      var lat = pl && parseFloat(pl.latitude), lon = pl && parseFloat(pl.longitude);
      if (!pl || !isFinite(lat) || !isFinite(lon)) throw new Error("notfound");
      return fetchJson(ductProfileUrl(lat, lon), 15000).then(function (w) {
        var r = null, err = null;
        try { r = ductProfile(w); } catch (e) { err = e; }
        return zipAurora(lat, lon).then(function (aur) {
          var place = esc(pl["place name"] + ", " + (pl["state abbreviation"] || pl.state || ""));
          var html = '<p class="zip-place">' + place + ' <span>' + esc(zip) + '</span></p>';
          html += '<div class="zip-duct">';
          if (r) {
            var t = zipDuctText(r);
            html += '<span class="pill ' + t.cls + '">' + esc(t.main) + (t.extra ? ' <small class="duct-extra">' + esc(t.extra) + '</small>' : '') + '</span>' +
              '<span class="zip-bands">2m &amp; 70cm</span>' +
              '<p class="zip-note">' + esc(t.note) + ' Model profile for ' + esc(fmt24(r.time, w.timezone_abbreviation || "")) + '.</p>';
          } else {
            html += '<span class="pill duct-nodata">Atmospheric ducting: No data</span>' +
              '<p class="zip-note">The upper-air profile for this area is unavailable right now.</p>';
          }
          html += '</div>';
          var c = w.current || {};
          var tc = num(c.temperature_2m);
          if (tc != null) {
            var f = tc * 9 / 5 + 32;
            var ws = num(c.wind_speed_10m), wd = num(c.wind_direction_10m), rh = num(c.relative_humidity_2m);
            html += '<p class="zip-wx"><b>Current weather:</b> ' + esc(WMO[c.weather_code] || "—") + ", " +
              Math.round(f) + " °F (" + tc.toFixed(1) + " °C)" +
              (rh != null ? ", humidity " + Math.round(rh) + "%" : "") +
              (ws != null ? ", wind " + esc(compass(wd)) + " " + Math.round(ws * 0.621371) + " mph" : "") +
              (c.time ? ' <span class="zip-when">at ' + esc(fmt24(c.time, w.timezone_abbreviation || "")) + "</span>" : "") + "</p>";
          }
          if (aur) {
            html += '<p class="zip-wx"><b>Aurora outlook:</b> about ' + Math.round(aur.pct) + "% chance overhead" +
              (aur.kp != null ? " (Kp " + aur.kp.toFixed(1) + ")" : "") + ". " + esc(auroraWords(aur.pct, lat)) +
              ' <span class="zip-when">' + esc(aur.via) + "</span></p>";
          } else {
            html += '<p class="zip-wx"><b>Aurora outlook:</b> unavailable right now.</p>';
          }
          html += '<p class="zip-src">Looked up in your browser from your ZIP code. Sources: Zippopotam.us, Open-Meteo, NOAA SWPC. Nothing is stored.</p>';
          out.innerHTML = html;
        });
      });
    }).catch(function (e) {
      var msg = (e && /HTTP 404/.test(e.message)) || (e && e.message === "notfound")
        ? "That ZIP code wasn't found. Please check it and try again."
        : "Sorry, the lookup failed right now. Please try again in a minute.";
      out.innerHTML = '<p class="zip-err">' + esc(msg) + "</p>";
    });
  }

  function bindZipChecks() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-zip-form]"), function (form) {
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        runZipCheck(form);
      });
    });
  }

  function renderBands(into, bands) {
    if (!into) return;
    if (!bands) { into.innerHTML = ""; return; }
    var html = '<span></span><span class="hd">Day</span><span class="hd">Night</span>';
    bands.forEach(function (b) {
      if (b.los) {
        /* 2m and 70cm: atmospheric ducting Yes/No from the Upstate SC refractivity profile. */
        var dp = ductPill();
        html += "<span>" + esc(b.name) + "</span>" +
          '<span class="pill duct-span ' + dp.cls + '" title="' + esc(dp.title) + '">' + esc(dp.text) +
          (dp.extra ? ' <small class="duct-extra">' + esc(dp.extra) + "</small>" : "") + "</span>";
        return;
      }
      html += "<span>" + esc(b.name) + "</span>" +
        '<span class="pill ' + pillClass(b.dayL) + '">' + pillText(b.dayL) + "</span>" +
        '<span class="pill ' + pillClass(b.nightL) + '">' + pillText(b.nightL) + "</span>";
    });
    into.innerHTML = html;
  }


  /* ---------- band forecast (next 5 days) ----------
     The forecast source is isolated here so it can be swapped later (for example
     for a different outlook) without touching the scoring or the display:
       loadBandForecast() resolves to { source, issued, days: [{ date, sfi, kp, a }] }
     with date as a UTC "YYYY-MM-DD" string. Everything downstream only uses that shape. */

  var FC_MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

  function parseOutlook27(text) {
    var rows = [];
    var issued = null;
    String(text || "").split(/\r?\n/).forEach(function (line) {
      var im = /^:Issued:\s*(.+)$/.exec(line.trim());
      if (im) issued = im[1].trim();
      var m = /^(\d{4})\s+([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d+)\s+(\d+)\s+(\d+(?:\.\d+)?)\s*$/.exec(line.trim());
      if (!m || FC_MONTHS[m[2]] == null) return;
      var dt = new Date(Date.UTC(+m[1], FC_MONTHS[m[2]], +m[3]));
      rows.push({ date: dt.toISOString().slice(0, 10), sfi: num(m[4]), a: num(m[5]), kp: num(m[6]) });
    });
    return { issued: issued, rows: rows };
  }

  function nextForecastDays(rows, now, count) {
    var today = (now || new Date()).toISOString().slice(0, 10);
    return rows.filter(function (r) { return r.date > today; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; })
      .slice(0, count || 5);
  }

  function loadBandForecast() {
    return fetchText(URLS.outlook27, 12000).then(function (text) {
      var p = parseOutlook27(text);
      if (!p.rows.length) throw new Error("outlook had no daily rows");
      return { source: "NOAA SWPC 27-day outlook", issued: p.issued, days: nextForecastDays(p.rows, new Date(), 5) };
    });
  }

  var FC_SHORT = { excellent: "E", good: "G", fair: "F", poor: "P", closed: "C", "line of sight": "L", "aurora possible": "A" };

  function fcDayLabel(key) {
    var p = key.split("-");
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    var wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()];
    return { wd: wd, dm: (d.getUTCMonth() + 1) + "/" + d.getUTCDate() };
  }

  function renderForecast(into, meta, fc, err, vhfNote) {
    if (!into) return;
    if (!fc || !fc.days || !fc.days.length) {
      into.innerHTML = "";
      if (meta) meta.textContent = "5-day forecast unavailable. Today’s conditions above are not affected.";
      return;
    }
    var perDay = fc.days.map(function (d) {
      /* No flare input for future days. */
      /* 2m and 70cm cells show the daily ducting forecast; 2m aurora days are listed in the note below. */
      return { d: d, bands: estimateBands(d.sfi, d.kp, null) };
    });
    var html = '<div class="fc-grid" style="grid-template-columns: minmax(max-content, 3.4fr) repeat(' + perDay.length + ', minmax(0, 1fr))">';
    html += '<span class="fc-corner"><span>day</span><span>night</span></span>';
    perDay.forEach(function (x) {
      var l = fcDayLabel(x.d.date);
      html += '<span class="fc-hd">' + l.wd + "<small>" + l.dm + "</small></span>";
    });
    perDay[0].bands.forEach(function (b, i) {
      html += '<span class="fc-name">' + esc(b.name) + "</span>";
      perDay.forEach(function (x) {
        var bb = x.bands[i];
        var l = fcDayLabel(x.d.date);
        if (bb.los) { html += ductFcCell(b.name, x.d.date, l); return; }
        html += '<span class="fc-cell" title="' + esc(b.name + " · " + l.wd + " " + l.dm + " · day " + bb.dayL + ", night " + bb.nightL) + '">' +
          '<span class="fc-half ' + pillClass(bb.dayL) + '">' + (FC_SHORT[bb.dayL] || "?") + "</span>" +
          '<span class="fc-half ' + pillClass(bb.nightL) + '">' + (FC_SHORT[bb.nightL] || "?") + "</span></span>";
      });
    });
    html += "</div>";
    html += '<p class="fc-legend"><b>E</b>xcellent · <b>G</b>ood · <b>F</b>air · <b>P</b>oor · <b>C</b>losed. ' +
      "HF and CB cells: top half = day, bottom half = night.</p>";
    html += ductFcLegend(fc.days);
    if (vhfNote) html += vhfNote;
    into.innerHTML = html;
    if (meta) {
      meta.textContent = "Forecast based on NOAA SWPC’s 27-day outlook" + (fc.issued ? " (issued " + fc.issued + ")" : "") +
        ": each day’s predicted 10.7 cm flux and largest Kp, run through the same band estimate. HF and CB days are UTC dates. Outlooks are rough and can change.";
    }
  }

  /* ---------- render ---------- */

  function syncLocChip() {
    var chip = $("loc-chip");
    if (!chip) return;
    if (state.location) {
      chip.textContent = state.location.label || (state.location.lat.toFixed(2) + "°, " + state.location.lon.toFixed(2) + "°");
      chip.classList.remove("unset");
    } else {
      chip.textContent = "Set location";
      chip.classList.add("unset");
    }
  }

  function fillAlertsForm() {
    var a = state.alerts;
    $("th-kp").value = a.kp;
    $("th-kp-val").textContent = a.kp;
    $("th-flare").value = a.flare;
    $("th-aurora").value = a.aurora;
    $("th-aurora-val").textContent = a.aurora;
    $("th-quake").value = a.quake;
    $("th-quake-val").textContent = Number(a.quake).toFixed(1);
    $("th-iss").checked = !!a.iss;
    $("th-notify").checked = !!a.notify;
    $("alerts-sources").innerHTML = SOURCES_HTML;
    $("source-line").innerHTML = SOURCES_HTML;
  }

  function render() {
    var d = state.data;
    var loc = state.location;
    var now = new Date();

    var kpNow = kpValue(d.kp1m);
    var kp3 = kpValue(d.kp3h);
    var kpEl = $("kp-now");
    kpEl.textContent = kpNow == null ? "—" : kpNow.toFixed(2);
    kpEl.className = "metric " + kpClass(kpNow);
    $("kp-label").textContent = kpNow == null
      ? (state.errors.kp1mRaw ? "Kp 1-minute feed failed: " + state.errors.kp1mRaw : "Loading…")
      : ("1-minute estimated Kp · " + gScale(kpNow) + (d.kp1mTime ? " · " + relTime(d.kp1mTime) : ""));
    $("kp-3h").textContent = kp3 == null ? "—" : Number(kp3).toFixed(2);
    $("kp-scale").textContent = gScale(kp3);
    $("kp-updated").textContent = state.updatedAt ? (relTime(state.updatedAt) === "just now" ? "just now" : "updated " + relTime(state.updatedAt)) : "live";

    var bars = $("kp-bars");
    bars.innerHTML = "";
    (d.kp3hSeries || []).slice(-16).forEach(function (r, i, arr) {
      var v = kpValue(r);
      var iel = document.createElement("i");
      iel.style.height = Math.max(4, Math.min(100, (v || 0) / 9 * 100)) + "%";
      if (v >= 5) iel.style.background = "#ff6b6b";
      else if (v >= 4) iel.style.background = "#ffb020";
      if (i === arr.length - 1) iel.className = "now";
      iel.title = (r.time_tag || "") + " Kp " + v;
      bars.appendChild(iel);
    });

    /* Aurora */
    var aurPct = null, aurNote = "";
    if (loc && d.ovation) {
      var ov = ovationAt(d.ovation.coordinates, loc.lon, loc.lat);
      if (ov && ov.value != null) {
        aurPct = Math.max(0, Math.min(100, ov.value));
        aurNote = "OVATION model at " + loc.lat.toFixed(1) + "°, " + loc.lon.toFixed(1) + "°";
        if (ov.maxAtLon != null) {
          aurNote += ". Peak along this longitude is " + Math.round(ov.maxAtLon) + "%" +
            (ov.maxLat != null ? " near " + ov.maxLat + "° latitude" : "");
        }
        if (d.ovation["Forecast Time"]) aurNote += " · forecast " + fmtTime(parseWhen(d.ovation["Forecast Time"]));
      }
    }
    if (aurPct == null && loc && state.errors.ovation) {
      var fb = auroraFromKp(loc.lat, kpNow != null ? kpNow : kp3);
      if (fb) {
        aurPct = Math.round(fb.pct);
        aurNote = "OVATION unavailable (" + state.errors.ovation + "). Fallback estimate from Kp and geographic latitude (not magnetic latitude).";
      }
    }
    var aurPending = loc && !d.ovation && !state.errors.ovation && aurPct == null;
    if (!loc) {
      $("aurora-metric").textContent = "—";
      $("aurora-metric").className = "metric";
      $("aurora-detail").textContent = "Set a location to see aurora chance at your latitude. Planetary Kp is " +
        (kpNow == null ? "loading" : kpNow.toFixed(2) + " (" + gScale(kpNow) + ")") + ".";
    } else if (aurPending) {
      $("aurora-metric").textContent = "…";
      $("aurora-metric").className = "metric";
      $("aurora-detail").textContent = "Loading the OVATION aurora model for your latitude…";
    } else {
      $("aurora-metric").textContent = aurPct == null ? "—" : Math.round(aurPct) + "%";
      $("aurora-metric").className = "metric " + (aurPct >= 40 ? "storm" : aurPct >= 15 ? "watch" : "quiet");
      $("aurora-detail").textContent = aurNote || "Computing…";
    }
    $("sky-aurora").textContent = loc
      ? (aurNote || "No aurora data yet.")
      : "Set a location to evaluate the oval at your latitude.";

    /* Solar wind */
    if (d.windSpeed != null) $("wind-speed").textContent = Math.round(d.windSpeed) + " km/s";
    else $("wind-speed").textContent = state.errors.windSpeedRaw ? "err" : "—";
    if (d.windBt != null) $("wind-bt").textContent = Number(d.windBt).toFixed(1) + " nT";
    else $("wind-bt").textContent = "—";
    if (d.windBz != null) {
      var bz = Number(d.windBz);
      $("wind-bz").textContent = (bz > 0 ? "+" : "") + bz.toFixed(1) + " nT";
      $("wind-bz").style.color = bz < -4 ? "var(--red)" : bz < 0 ? "var(--orange)" : "var(--gold2)";
    } else $("wind-bz").textContent = "—";
    var wbits = [];
    if (d.windTime) wbits.push(relTime(d.windTime));
    if (d.windSpeed != null && d.windSpeed >= 600) wbits.push("fast stream");
    if (d.windBz != null && d.windBz <= -5) wbits.push("southward Bz — storm-friendly");
    $("wind-note").textContent = (wbits.length ? wbits.join(" · ") + ". " : "") +
      "NOAA’s compact summary feed is used instead of the multi-megabyte 1-minute plasma file, so density is not shown.";

    /* Flares */
    $("flare-now").textContent = d.flareNow || (state.errors.xraysRaw ? "—" : "—");
    $("flare-now-sub").textContent = d.flareNow
      ? ("Current GOES 0.1–0.8 nm class" + (d.flareNowTime ? " · " + relTime(d.flareNowTime) : ""))
      : (state.errors.xraysRaw ? "X-ray flux failed: " + state.errors.xraysRaw : "Loading current X-ray class…");
    $("flare-last").textContent = d.flareLastClass || "—";
    $("flare-last-when").textContent = d.flareLastTime ? (fmtTime(d.flareLastTime) + " · " + relTime(d.flareLastTime)) : "—";

    /* HF */
    var sfi = d.sfi;
    var kpBand = kpNow != null ? kpNow : kp3;
    var vhf = vhfFactors({
      loc: loc, kp: kpBand, now: now, weather: d.weather,
      proton10: proton10(d.protonsRaw), flareCls: d.flareNow
    });
    d.vhf = vhf;
    var bands = estimateBands(sfi, kpBand, d.flareNow || d.flareLastClass, vhf);
    d.bands = bands;
    var dayNow = loc && window.Astro ? !Astro.isNight(now, loc.lat, loc.lon, -0.833) : (now.getHours() >= 6 && now.getHours() < 18);
    $("hf-meta").textContent = "SFI " + (sfi == null ? "—" : sfi) + " · Kp " +
      (kpNow == null ? "—" : kpNow.toFixed(2)) + " · " + (dayNow ? "daytime" : "nighttime") +
      (loc ? " at your location" : " (device clock; set a location for a local day/night split)") +
      ". Estimate only — not a measured ionosonde or VOACAP forecast.";
    renderBands($("hf-grid"), bands);
    renderBands($("radio-grid"), bands);
    renderVhfNotes(vhf, loc);
    renderDuctFoot();
    renderForecast($("hf-forecast"), $("hf-fc-meta"), d.bandForecast, state.errors.bandForecast, vhfForecastNotes(d.bandForecast, loc, d.weather));
    renderForecast($("radio-forecast"), $("radio-fc-meta"), d.bandForecast, state.errors.bandForecast, vhfForecastNotes(d.bandForecast, loc, d.weather));
    $("radio-sfi").textContent = sfi == null ? "—" : String(sfi);
    $("radio-kp").textContent = kpNow == null ? "—" : kpNow.toFixed(2);
    $("radio-flare").textContent = d.flareNow || d.flareLastClass || "—";
    var watch = [];
    if (flareRank(d.flareNow || d.flareLastClass) >= 3.5) watch.push("Possible dayside HF absorption from a strong flare.");
    if ((kpNow != null ? kpNow : 0) >= 5 || (kp3 != null ? kp3 : 0) >= 5) watch.push("Geomagnetic storm levels — polar paths and higher bands may degrade. Useful GMRS net heads-up.");
    var nextStorm = (d.kpForecast || []).find(function (r) { return kpValue(r) >= 5 && parseWhen(r.time_tag) > now; });
    if (nextStorm) watch.push("Forecast Kp " + kpValue(nextStorm).toFixed(2) + " at " + fmtTime(parseWhen(nextStorm.time_tag)) + ".");
    $("radio-watch").textContent = watch.length ? watch.join(" ") : "No flare blackout or Kp-storm watch right now.";
    $("radio-blurb").textContent = "HF and CB ratings are a simple estimate from solar flux (SFI " +
      (sfi == null ? "—" : sfi) + ") and Kp, split by day and night" +
      (loc ? " at " + (loc.label || "your location") : " (using this device’s clock until a location is set)") +
      ". They are not a substitute for real ionosonde data or a propagation forecast. 2m and 70cm are mostly line of sight and are not rated from solar flux; during a geomagnetic storm 2m shows “aurora possible”" +
      (loc ? " (Kp " + auroraKpMin(loc) + " or higher for your latitude)" : " (Kp 5 or higher)") +
      ". The notes under each table list factors that can help or hurt 2m and 70cm / GMRS, such as temperature inversions, polar absorption, and strong flares.";

    /* Moon */
    var phase = window.Astro ? Astro.moonPhase(now) : null;
    if (phase) {
      $("moon-pct").textContent = phase.percent + "%";
      $("moon-name").textContent = phase.name + " · age " + phase.ageDays.toFixed(1) + " days";
      $("sky-moon-name").textContent = phase.name;
      $("sky-moon-detail").textContent = phase.percent + "% illuminated · " + phase.ageDays.toFixed(1) + " days since new. Computed on-device, not from a weather API.";
      paintMoonFace($("moon-face"), phase);
      paintMoonFace($("moon-face-2"), phase);
    }

    var darkText = "Set a location for tonight’s astronomical-dark window (sun 18° below the horizon).";
    if (loc && window.Astro) {
      var dw = Astro.darkWindow(now, loc.lat, loc.lon);
      d.dark = dw;
      if (dw && dw.polar === "no-dark") darkText = "The sun does not reach 18° below the horizon here tonight — no full astronomical darkness.";
      else if (dw && dw.polar === "all-dark") darkText = "The sun stays below 18° — astronomical darkness all period.";
      else if (dw && dw.dusk && dw.dawn) {
        darkText = "Astronomical dark " + fmtClock(dw.dusk) + " – " + fmtClock(dw.dawn) + ".";
        if (dw.dusk.getTime() > Date.now()) darkText += " Starts " + relTime(dw.dusk).replace(/^in /, "") + ".";
        else if (dw.dawn.getTime() > Date.now()) darkText += " Underway, ends " + relTime(dw.dawn).replace(/^in /, "") + ".";
        if (phase && phase.percent >= 70) darkText += " Bright moon (" + phase.percent + "% lit) will wash out faint targets.";
        else if (phase && phase.percent <= 20) darkText += " Dark moon — a good deep-sky window if skies are clear.";
      } else darkText = "Could not solve twilight times for this latitude.";
    }
    $("dark-window").textContent = darkText;
    $("sky-dark").textContent = loc ? darkText : "Set a location to compute dusk, dawn, and tonight’s dark window.";
    $("sky-summary").textContent = (phase ? phase.name + ", " + phase.percent + "% lit. " : "") + (loc ? darkText : "Add a location for passes and darkness.");

    /* ISS */
    if (d.issNow) {
      $("iss-now").textContent = "ISS now " + d.issNow.latitude.toFixed(1) + "°, " + d.issNow.longitude.toFixed(1) +
        "° · " + Math.round(d.issNow.altitude) + " km" +
        (d.issNow.visibility ? " · " + d.issNow.visibility : "");
    } else if (state.errors.issNow && !d.tle) {
      $("iss-now").textContent = "ISS position unavailable.";
    }
    var passes = d.passes || [];
    if (!loc) {
      $("iss-next").textContent = "—";
      $("iss-detail").textContent = "Set a location to predict passes over you. Current ISS position still updates above.";
      $("iss-list").innerHTML = '<li class="muted">Set a location first.</li>';
    } else if ((state.errors.tle || state.errors.tleText) && !d.tle) {
      $("iss-next").textContent = "—";
      $("iss-detail").textContent = "TLE fetch failed (" + (state.errors.tle || state.errors.tleText) + "). Pass predictions need a two-line element set.";
      $("iss-list").innerHTML = '<li class="err">No TLE available.</li>';
    } else if (state.data.passesPending || d.passes == null) {
      $("iss-next").textContent = "…";
      $("iss-detail").textContent = "Computing upcoming passes from the ISS two-line element set…";
      $("iss-list").innerHTML = '<li class="muted">Computing passes…</li>';
    } else if (!passes.length) {
      $("iss-next").textContent = "None in 36h";
      $("iss-detail").textContent = "No passes above 10° elevation in the next 36 hours.";
      $("iss-list").innerHTML = '<li class="muted">None in the next 36 hours above 10° elevation.</li>';
    } else {
      var p0 = passes[0];
      $("iss-next").textContent = (p0.visible ? "Visible " : "Pass ") + relTime(p0.aos);
      $("iss-detail").textContent = fmtTime(p0.aos) + " · max " + Math.round(p0.maxElDeg) + "°" +
        (p0.visible ? " · likely visible (you in twilight/night, ISS sunlit)" : " · daylight or ISS in shadow");
      $("iss-list").innerHTML = passes.map(function (p) {
        return "<li><span>" + esc(fmtTime(p.aos)) + " · max " + Math.round(p.maxElDeg) + "°" +
          (p.visible ? " · visible" : " · not visible") + "</span><span class='when'>" + esc(relTime(p.aos)) + "</span></li>";
      }).join("");
    }

    /* NEO */
    if ((state.errors.flybysRaw || state.errors.cad || state.errors.cadRaw) && !d.neos) {
      $("neo-name").textContent = "Unavailable";
      $("neo-detail").textContent = "Flyby data could not be loaded from the RealAether NEO tracker. It is listed on the impact page when available.";
      $("neo-list").innerHTML = '<li class="err">No flyby list yet. See the RealAether NEO tracker for close approaches.</li>';
    } else if (d.neos && d.neos.length) {
      var n0 = d.neos[0];
      $("neo-name").textContent = n0.des;
      $("neo-detail").textContent = fmtTime(n0.when) + " · " + n0.ld.toFixed(2) + " lunar distances (" + n0.au.toFixed(4) + " au) · " + relTime(n0.when) + " · from the RealAether NEO tracker";
      $("neo-list").innerHTML = d.neos.slice(0, 8).map(function (n) {
        return "<li><span>" + esc(n.des) + " · " + n.ld.toFixed(2) + " LD</span><span class='when'>" +
          esc(fmtTime(n.when)) + "</span></li>";
      }).join("");
    } else if (d.neos && !d.neos.length) {
      $("neo-name").textContent = "None";
      $("neo-detail").textContent = "No close approaches within 0.05 au in the next 60 days (JPL CAD).";
      $("neo-list").innerHTML = '<li class="muted">None in the next 60 days within 0.05 au.</li>';
    }

    /* Quakes */
    var quakes = d.quakes || [];
    if (state.errors.quakesRaw && !quakes.length) {
      $("quake-list").innerHTML = '<li class="err">USGS feed failed: ' + esc(state.errors.quakesRaw) + "</li>";
    } else if (!quakes.length) {
      $("quake-list").innerHTML = '<li class="muted">No M4.5+ events in the past week.</li>';
    } else {
      $("quake-list").innerHTML = quakes.slice(0, 6).map(function (q) {
        return "<li><span>M" + q.mag.toFixed(1) + " · " + esc(q.place) + "</span><span class='when'>" +
          esc(relTime(q.when)) + "</span></li>";
      }).join("");
    }
  }

  /* ---------- data load ---------- */

  function parseCadDate(cd) {
    if (!cd) return null;
    var months = {Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11};
    var m = String(cd).trim().match(/^(\d{4})-([A-Za-z]{3})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (m && months[m[2]] != null) {
      return new Date(Date.UTC(+m[1], months[m[2]], +m[3], +m[4], +m[5], +(m[6] || 0)));
    }
    return parseWhen(cd);
  }

  function parseCad(j) {
    if (!j || !j.fields || !j.data) return [];
    var idx = {};
    j.fields.forEach(function (f, i) { idx[f] = i; });
    var now = Date.now();
    return j.data.map(function (row) {
      var cd = row[idx.cd];
      var when = parseCadDate(cd);
      var au = +row[idx.dist];
      return {
        des: String(row[idx.fullname] || row[idx.des] || "").trim() || row[idx.des],
        when: when,
        au: au,
        ld: au / 0.00256956
      };
    }).filter(function (n) { return n.when && n.when.getTime() >= now - 3600 * 1000; })
      .sort(function (a, b) { return a.when - b.when; });
  }

  function parseFlybys(j) {
    if (!j) return [];
    if (Array.isArray(j.neos)) {
      return j.neos.map(function (n) {
        var when = n.when ? new Date(n.when) : parseCadDate(n.cd || n.cd_tdb);
        return {
          des: String(n.des || n.fullname || "").trim() || n.des,
          when: when,
          au: +n.au,
          ld: n.ld != null ? +n.ld : (n.au != null ? +n.au / 0.00256956 : null)
        };
      }).filter(function (n) { return n.when && !isNaN(n.when) && n.when.getTime() >= Date.now() - 3600 * 1000; })
        .sort(function (a, b) { return a.when - b.when; });
    }
    if (j.fields && j.data) return parseCad(j);
    var now = Date.now();
    return (j.approaches || []).filter(function (a) {
      return String(a.body || "Earth").toLowerCase() === "earth";
    }).map(function (a) {
      var when = a.iso_et ? new Date(a.iso_et) : parseCadDate(a.cd_tdb);
      return {
        des: String(a.fullname || a.des || "").trim() || a.des,
        when: when,
        au: +a.dist_au,
        ld: a.dist_ld != null ? +a.dist_ld : (+a.dist_au / 0.00256956)
      };
    }).filter(function (n) { return n.when && !isNaN(n.when) && n.when.getTime() >= now - 3600 * 1000; })
      .sort(function (a, b) { return a.when - b.when; });
  }

  function loadFlybys() {
    return fetchJson(URLS.flybys, 8000).catch(function () {
      return fetchJson(URLS.impactUpcoming, 20000);
    }).catch(function () {
      return fetchJson(URLS.cad, 10000);
    });
  }

  function parseKpBundle() {
    var rows1 = asRows(state.data.kp1mRaw || []);
    var rows3 = asRows(state.data.kp3hRaw || []);
    var fc = asRows(state.data.kpForecastRaw || []);
    state.data.kp1m = last(rows1);
    state.data.kp1mTime = state.data.kp1m ? parseWhen(state.data.kp1m.time_tag) : null;
    state.data.kp3hSeries = rows3;
    state.data.kp3h = last(rows3);
    state.data.kpForecast = fc;
  }

  async function refresh() {
    if (state.loading) { state.pendingRefresh = true; return; }
    state.loading = true;
    $("refresh-btn").disabled = true;
    try {
      await Promise.all([
        settled("kp1mRaw", fetchJson(URLS.kp1m)),
        settled("kp3hRaw", fetchJson(URLS.kp3h)),
        settled("kpForecastRaw", fetchJson(URLS.kpForecast, 12000)),
        settled("windSpeedRaw", fetchJson(URLS.windSpeed, 10000)),
        settled("windMagRaw", fetchJson(URLS.windMag, 10000)),
        settled("fluxRaw", fetchJson(URLS.flux, 10000)),
        settled("flaresRaw", fetchJson(URLS.flares, 15000)),
        settled("quakesRaw", fetchJson(URLS.quakes, 15000)),
        settled("issNow", fetchJson(URLS.issNow, 10000)),
        settled("flybysRaw", loadFlybys()),
        settled("bandForecast", loadBandForecast())
        ,settled("ducting", loadDucting())
      ]);
      if (state.data.bandForecast) state.lastBandForecast = state.data.bandForecast;
      else if (state.lastBandForecast) state.data.bandForecast = state.lastBandForecast;
      parseKpBundle();
      var ws = last(asRows(state.data.windSpeedRaw || []));
      var wm = last(asRows(state.data.windMagRaw || []));
      if (ws) { state.data.windSpeed = num(ws.proton_speed != null ? ws.proton_speed : ws.speed); state.data.windTime = parseWhen(ws.time_tag); }
      if (wm) { state.data.windBt = num(wm.bt); state.data.windBz = num(wm.bz_gsm != null ? wm.bz_gsm : wm.bz); if (!state.data.windTime) state.data.windTime = parseWhen(wm.time_tag); }
      var flx = last(asRows(state.data.fluxRaw || []));
      if (flx) state.data.sfi = num(flx.flux);
      var flares = (state.data.flaresRaw || []).slice().sort(function (a, b) {
        return (parseWhen(a.max_time || a.time_tag) || 0) - (parseWhen(b.max_time || b.time_tag) || 0);
      });
      var lastFlare = last(flares);
      if (lastFlare) {
        state.data.flareLastClass = lastFlare.max_class || lastFlare.end_class || lastFlare.begin_class;
        state.data.flareLastTime = parseWhen(lastFlare.max_time || lastFlare.time_tag);
      }
      if (state.data.flybysRaw) state.data.neos = parseFlybys(state.data.flybysRaw);
      var qj = state.data.quakesRaw;
      if (qj && qj.features) {
        state.data.quakes = qj.features.map(function (f) {
          return { mag: f.properties.mag, place: f.properties.place, when: new Date(f.properties.time), url: f.properties.url };
        }).sort(function (a, b) { return b.when - a.when; });
      }
      state.updatedAt = new Date();
      render();

      /* Heavier / optional second wave */
      await Promise.all([
        settled("xraysRaw", fetchJson(URLS.xrays, 20000)),
        settled("protonsRaw", fetchJson(URLS.protons, 15000)),
        state.location ? settled("weatherNew", loadWeatherProfile(state.location)) : Promise.resolve(null),
        settled("ovation", state.location ? fetchJson(URLS.ovation, 25000) : Promise.resolve(null)),
        (function () {
          return settled("tleText", fetchText(URLS.tle, 12000)).then(function (text) {
            var tle = text && parseTle(text);
            if (tle) { state.data.tle = tle; return tle; }
            return settled("tleFallback", fetchJson(URLS.tleFallback, 12000)).then(function (j) {
              if (j && j.line1 && j.line2) {
                state.data.tle = { name: j.name || "ISS (ZARYA)", line1: j.line1, line2: j.line2 };
                delete state.errors.tle;
              }
            });
          });
        })()
      ]);
      if (state.data.weatherNew) { state.data.weather = state.data.weatherNew; state.weatherAt = Date.now(); }
      else if (!state.location) state.data.weather = null;
      delete state.data.weatherNew;
      var xr = state.data.xraysRaw || [];
      var longBand = xr.filter(function (r) { return r.energy === "0.1-0.8nm" && !r.electron_contaminaton; });
      if (!longBand.length) longBand = xr.filter(function (r) { return r.energy === "0.1-0.8nm"; });
      var latestX = last(longBand);
      if (latestX) {
        state.data.flareNow = fluxToClass(latestX.flux);
        state.data.flareNowTime = parseWhen(latestX.time_tag);
      }
      if (state.data.tle && state.location) {
        try { state.data.passes = issPasses(state.data.tle, state.location.lat, state.location.lon); }
        catch (e) { state.errors.passes = String(e.message || e); state.data.passes = []; }
      } else if (!state.location) {
        state.data.passes = [];
      }
      state.data.passesPending = false;
      state.updatedAt = new Date();
      render();
      maybeNotify(false);
    } finally {
      state.loading = false;
      $("refresh-btn").disabled = false;
      state.data.passesPending = false;
      if (state.pendingRefresh) {
        state.pendingRefresh = false;
        refresh();
      }
    }
  }

  function maybeNotify(fromSave) {
    var a = state.alerts;
    if (!a.notify || typeof Notification === "undefined") return;
    if (Notification.permission !== "granted") return;
    var d = state.data;
    var msgs = [];
    var kp = kpValue(d.kp1m) || kpValue(d.kp3h);
    if (kp != null && kp >= a.kp) msgs.push("Kp is " + kp.toFixed(2) + " (threshold " + a.kp + ")");
    var fl = d.flareNow || d.flareLastClass;
    if (fl && flareRank(fl) >= flareRank(a.flare + "1")) msgs.push("Flare level " + fl);
    if (state.location && $("aurora-metric")) {
      var p = parseFloat(String($("aurora-metric").textContent));
      if (isFinite(p) && p >= a.aurora) msgs.push("Aurora chance " + Math.round(p) + "%");
    }
    if (d.quakes && d.quakes[0] && d.quakes[0].mag >= a.quake) {
      msgs.push("M" + d.quakes[0].mag.toFixed(1) + " " + d.quakes[0].place);
    }
    if (a.iss && d.passes && d.passes[0] && d.passes[0].aos.getTime() - Date.now() < 45 * 60 * 1000) {
      msgs.push("ISS pass " + relTime(d.passes[0].aos));
    }
    if (!msgs.length) return;
    var key = msgs.join("|");
    try {
      if (!fromSave && localStorage.getItem(STORAGE_NOTIFIED) === key) return;
      localStorage.setItem(STORAGE_NOTIFIED, key);
    } catch (e) {}
    try { new Notification("Sky Companion", { body: msgs.join(" · "), icon: "icons/icon-192.png" }); }
    catch (e) {}
  }

  /* ---------- location UI ---------- */

  function showLocErr(msg) {
    var el = $("loc-err");
    if (!msg) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = msg;
  }

  function openLoc() { $("loc-modal").hidden = false; showLocErr(""); }
  function closeLoc() { $("loc-modal").hidden = true; }

  function applyLocation(loc) {
    saveLoc(loc);
    closeLoc();
    state.data.passes = null;
    state.data.passesPending = true;
    state.data.ovation = null;
    render();
    refresh();
  }

  async function searchCity(q) {
    var url = URLS.geo + "?name=" + encodeURIComponent(q) + "&count=6&language=en&format=json";
    var j = await fetchJson(url, 10000);
    return (j.results || []).map(function (r) {
      var parts = [r.name, r.admin1];
      if (r.country_code && r.country_code !== "US" && r.country) parts.push(r.country);
      return {
        lat: r.latitude,
        lon: r.longitude,
        tz: r.timezone || null,
        label: parts.filter(Boolean).join(", "),
        source: "geocode"
      };
    });
  }

  function parseCoords(s) {
    var m = String(s).trim().match(/^([+-]?\d+(?:\.\d+)?)\s*[, ]\s*([+-]?\d+(?:\.\d+)?)°?$/);
    if (!m) return null;
    var lat = +m[1], lon = +m[2];
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
    return { lat: lat, lon: lon, tz: null, label: lat.toFixed(3) + "°, " + lon.toFixed(3) + "°", source: "coords" };
  }

  function bind() {
    bindZipChecks();
    document.querySelectorAll(".tabbar button").forEach(function (btn) {
      on(btn, "click", function () {
        var view = btn.getAttribute("data-go");
        document.querySelectorAll(".tabbar button").forEach(function (b) { b.classList.toggle("active", b === btn); });
        document.querySelectorAll(".view").forEach(function (v) { v.classList.toggle("active", v.getAttribute("data-view") === view); });
        window.scrollTo(0, 0);
      });
    });
    on($("loc-chip"), "click", openLoc);
    document.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-setloc]") : null;
      if (b) openLoc();
    });
    on($("close-loc"), "click", closeLoc);
    on($("loc-modal"), "click", function (e) { if (e.target.id === "loc-modal") closeLoc(); });
    on($("refresh-btn"), "click", refresh);
    on($("clear-loc"), "click", function () { saveLoc(null); state.data.passes = []; render(); });
    on($("use-geo"), "click", function () {
      showLocErr("");
      if (!navigator.geolocation) { showLocErr("Geolocation is not available in this browser."); return; }
      navigator.geolocation.getCurrentPosition(function (pos) {
        applyLocation({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          tz: undefined,
          label: pos.coords.latitude.toFixed(3) + "°, " + pos.coords.longitude.toFixed(3) + "°",
          source: "geolocation"
        });
      }, function (err) {
        showLocErr(err && err.message ? err.message : "Location permission denied.");
      }, { enableHighAccuracy: false, timeout: 10000 });
    });
    var cityTimer = null;
    on($("city-q"), "input", function () {
      clearTimeout(cityTimer);
      var q = $("city-q").value.trim();
      $("city-results").innerHTML = "";
      if (q.length < 2) return;
      cityTimer = setTimeout(async function () {
        try {
          var list = await searchCity(q);
          $("city-results").innerHTML = "";
          if (!list.length) {
            $("city-results").innerHTML = '<p class="sub">No matches.</p>';
            return;
          }
          list.forEach(function (item) {
            var b = document.createElement("button");
            b.type = "button";
            b.textContent = item.label;
            b.addEventListener("click", function () { applyLocation(item); });
            $("city-results").appendChild(b);
          });
        } catch (e) {
          showLocErr("City search failed (" + (e.message || e) + "). You can still type coordinates.");
        }
      }, 280);
    });
    on($("use-coords"), "click", function () {
      var loc = parseCoords($("coord-q").value);
      if (!loc) { showLocErr("Enter latitude and longitude like 39.74, -104.99"); return; }
      applyLocation(loc);
    });
    on($("th-kp"), "input", function () { $("th-kp-val").textContent = $("th-kp").value; });
    on($("th-aurora"), "input", function () { $("th-aurora-val").textContent = $("th-aurora").value; });
    on($("th-quake"), "input", function () { $("th-quake-val").textContent = Number($("th-quake").value).toFixed(1); });
    on($("save-alerts"), "click", saveAlerts);
    on($("th-notify"), "change", async function () {
      if ($("th-notify").checked) {
        if (typeof Notification === "undefined") {
          $("alert-status").textContent = "Notifications are not available in this browser.";
          $("th-notify").checked = false;
          return;
        }
        var perm = await Notification.requestPermission();
        if (perm !== "granted") {
          $("alert-status").textContent = "Permission was not granted. You can still use on-screen thresholds.";
          $("th-notify").checked = false;
        }
      }
      saveAlerts();
    });
    on($("test-notify"), "click", async function () {
      if (typeof Notification === "undefined") {
        $("alert-status").textContent = "Notifications are not available here.";
        return;
      }
      var perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (perm !== "granted") {
        $("alert-status").textContent = "Permission was not granted.";
        return;
      }
      new Notification("Sky Companion", { body: "Test alert — thresholds are stored only on this device.", icon: "icons/icon-192.png" });
      $("alert-status").textContent = "Test notification sent.";
    });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && state.updatedAt && Date.now() - state.updatedAt.getTime() > 5 * 60 * 1000) refresh();
    });
  }

  function registerSw() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/realaether/sky/sw.js", { scope: "/realaether/sky/" }).catch(function () {});
  }

  function boot() {
    state.location = loadLoc();
    fillAlertsForm();
    syncLocChip();
    bind();
    registerSw();
    render();
    var first = refresh();
    if (location.hash === "#check-area") {
      /* Deep link from the RealAether home page: jump to the ZIP check once the cards above have filled in. */
      var moved = false, stop = function () { moved = true; };
      ["wheel", "touchstart", "keydown", "mousedown"].forEach(function (ev) { window.addEventListener(ev, stop, { passive: true, once: true }); });
      var jump = function () { var c = $("check-area"); if (c && !moved) c.scrollIntoView(); };
      var keep = setInterval(jump, 250);
      var done = function () { jump(); setTimeout(function () { jump(); clearInterval(keep); }, 800); };
      jump();
      Promise.resolve(first).then(done, done);
      setTimeout(done, 20000);
    }
    setInterval(function () {
      if (!document.hidden) refresh();
    }, 5 * 60 * 1000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
