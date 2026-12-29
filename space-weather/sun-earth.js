/* Sun -> Earth effects log: renders space-weather/data/sun_earth_log.json */
(function () {
  'use strict';
  var BASE = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/sun-earth\.js.*$/, '') : './space-weather/';
  var DATA = BASE + 'data/sun_earth_log.json';
  var CDN = ['https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js',
             'https://cdn.jsdelivr.net/npm/chartjs-adapter-date-fns@3.0.0/dist/chartjs-adapter-date-fns.bundle.min.js'];
  var C = { grid: 'rgba(150,170,230,.14)', tick: '#a3acc6', oulu: '#7ec8ff', tec: '#b28cff', tci: '#f3a65a', ao: '#8de0a8', f107: '#f3d36b',
            kp: '#5ad1ff66', kp5: '#f3d36b', kp7: '#ff6b6b', m: '#ffa94d', x: '#ff4d6d', cme: '#ff7ad9', sep: '#5dff9d', dir: '#ffe066', ind: '#c39bff' };
  function $(id) { return document.getElementById(id); }
  function day(k) { return new Date(k.length <= 10 ? k + 'T12:00:00Z' : k.replace(/Z$/, '').slice(0, 16) + ':00Z'); }
  function et(d, withTime) {
    var o = { timeZone: 'America/New_York', month: 'short', day: 'numeric' };
    if (withTime) { o.hour = '2-digit'; o.minute = '2-digit'; o.hourCycle = 'h23'; }
    return d.toLocaleString('en-US', o) + (withTime ? ' ET' : '');
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function load(src) {
    return new Promise(function (ok, bad) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  }
  function ensureChart() {
    var hasAd = !!document.querySelector('script[src*="chartjs-adapter"]');
    if (window.Chart && hasAd) return Promise.resolve();
    return (window.Chart ? Promise.resolve() : load(CDN[0])).then(function () { if (window.raChartTheme) window.raChartTheme(); return hasAd ? null : load(CDN[1]); });
  }
  function pts(arr) { return (arr || []).map(function (r) { return { x: day(r[0]), y: r[1] }; }); }
  function lookup(arr, k) { for (var i = 0; i < (arr || []).length; i++) if (arr[i][0] === k) return arr[i][1]; return null; }
  function lagText(e) { return e.lag_h >= 72 ? Math.round(e.lag_h / 24) + ' days' : e.lag_h + ' h'; }
  var charts = [];
  function axisX(d) {
    return { type: 'time', min: day(d.start), max: day(d.end), time: { unit: 'week', tooltipFormat: 'MMM d, yyyy' },
             ticks: { color: C.tick, maxRotation: 0, autoSkip: true, maxTicksLimit: 7 }, grid: { color: C.grid } };
  }
  function common() {
    return { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'nearest', intersect: true },
             plugins: { legend: { labels: { color: '#cfcde0', boxWidth: 10, boxHeight: 10, font: { size: 11 }, usePointStyle: true } },
                        tooltip: { callbacks: { label: function (c) { return c.raw && c.raw.tip ? c.raw.tip : c.dataset.label + ': ' + (Math.round(c.parsed.y * 100) / 100); } } } } };
  }
  function drivers(d) {
    var kp = (d.kp_daily || []).map(function (r) { return { x: day(r[0]), y: r[1], tip: 'Kp max ' + r[1].toFixed(1) }; });
    var mf = [], xf = [];
    (d.flares || []).forEach(function (f) { var p = { x: day(f.t), y: f.c[0] === 'X' ? 9.6 : 9.6, tip: f.c + ' flare, ' + et(day(f.t), true) }; (f.c[0] === 'X' ? xf : mf).push(p); });
    var cme = (d.cme || []).map(function (c) { return { x: day(c.t), y: 8.9, tip: 'CME arrival, ' + et(day(c.t), true) }; });
    var sep = (d.sep || []).map(function (s) { return { x: day(s.t), y: 8.2, tip: 'Proton event (10 MeV)' + (s.pfu ? ', ' + Math.round(s.pfu) + ' pfu' : '') + ', ' + et(day(s.t)) }; });
    var o = common();
    o.scales = { x: axisX(d),
      y: { min: 0, max: 10, title: { display: true, text: 'Kp (daily max)', color: C.tick }, ticks: { color: C.tick, stepSize: 1, callback: function (v) { return v <= 9 ? v : ''; } }, grid: { color: C.grid } },
      y2: { position: 'right', title: { display: true, text: 'F10.7 (sfu)', color: C.tick }, ticks: { color: C.tick }, grid: { display: false } } };
    return new Chart($('se-drivers'), { type: 'bar', options: o, data: { datasets: [
      { type: 'bar', label: 'Kp', data: kp, yAxisID: 'y', backgroundColor: kp.map(function (p) { return p.y >= 6.67 ? C.kp7 : p.y >= 5 ? C.kp5 : C.kp; }), barPercentage: 1, categoryPercentage: 1, order: 3 },
      { type: 'line', label: 'F10.7 (UV proxy)', data: pts(d.f107), yAxisID: 'y2', borderColor: C.f107, borderWidth: 1.5, pointRadius: 0, tension: 0.2, order: 2 },
      { type: 'scatter', label: 'M flare', data: mf, yAxisID: 'y', pointStyle: 'triangle', radius: 5, backgroundColor: C.m, borderColor: C.m, order: 1 },
      { type: 'scatter', label: 'X flare', data: xf, yAxisID: 'y', pointStyle: 'triangle', radius: 8, backgroundColor: C.x, borderColor: C.x, order: 1 },
      { type: 'scatter', label: 'CME arrival', data: cme, yAxisID: 'y', pointStyle: 'star', radius: 8, borderColor: C.cme, borderWidth: 2, order: 1 },
      { type: 'scatter', label: 'Proton event', data: sep, yAxisID: 'y', pointStyle: 'rectRot', radius: 6, backgroundColor: C.sep, borderColor: C.sep, order: 1 }
    ] } });
  }
  function responses(d) {
    var series = { oulu: d.oulu_pct, tec: d.tec_pct, tci: d.tci_pct, ao: d.ao };
    var dir = [], ind = [];
    (d.effects || []).forEach(function (e) {
      var k = e.t.slice(0, 10), y = lookup(series[e.series], k);
      if (y === null) y = e.series === 'ao' ? 0 : e.val;
      var p = { x: day(k), y: y, tip: e.resp + ': ' + e.size + ' (after ' + e.driver + (e.type === 'indirect' ? '; possible, weeks lag)' : ')') };
      if (e.type === 'indirect') { p.y = y; ind.push(p); } else dir.push(p);
    });
    var o = common();
    o.scales = { x: axisX(d),
      y: { title: { display: true, text: '% from recent normal', color: C.tick }, ticks: { color: C.tick }, grid: { color: C.grid } },
      ao: { position: 'right', min: -4, max: 4, title: { display: true, text: 'AO index', color: C.tick }, ticks: { color: C.tick }, grid: { display: false } } };
    return new Chart($('se-resp'), { type: 'line', options: o, data: { datasets: [
      { label: 'Cosmic rays (Oulu)', data: pts(d.oulu_pct), borderColor: C.oulu, borderWidth: 1.5, pointRadius: 0, tension: 0.2 },
      { label: 'Ionosphere TEC', data: pts(d.tec_pct), borderColor: C.tec, borderWidth: 1.5, pointRadius: 0, tension: 0.2 },
      { label: 'Thermosphere (TCI)', data: pts(d.tci_pct), borderColor: C.tci, borderWidth: 1.5, pointRadius: 0, tension: 0.2 },
      { label: 'Arctic Oscillation', data: pts(d.ao), yAxisID: 'ao', borderColor: C.ao, borderWidth: 1, borderDash: [4, 3], pointRadius: 0, tension: 0.2 },
      { type: 'scatter', label: 'Direct effect', data: dir, pointStyle: 'rectRot', radius: 8, backgroundColor: C.dir, borderColor: '#000', borderWidth: 1 },
      { type: 'scatter', label: 'Possible link (weeks lag)', data: ind, yAxisID: 'ao', pointStyle: 'circle', radius: 8, backgroundColor: 'transparent', borderColor: C.ind, borderWidth: 2 }
    ] } });
  }
  function list(d) {
    var ef = (d.effects || []).slice().reverse();
    $('se-counts').innerHTML = '<span class="text-yellow-300 font-semibold">' + d.counts.direct + '</span> direct responses &middot; <span class="text-purple-300 font-semibold">' + d.counts.indirect + '</span> possible indirect links &middot; last 90 days';
    if (!ef.length) { $('se-effects').innerHTML = '<p class="text-white/60">No responses passed the rules in this window.</p>'; return; }
    $('se-effects').innerHTML = ef.map(function (e) {
      var badge = e.type === 'direct' ? '<span class="text-[10px] font-hud px-2 py-0.5 rounded-full bg-yellow-300/15 text-yellow-300">DIRECT</span>'
                                      : '<span class="text-[10px] font-hud px-2 py-0.5 rounded-full bg-purple-400/15 text-purple-300">POSSIBLE, WEEKS LAG</span>';
      return '<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 border-b border-white/5">' +
        '<span class="font-mono text-white/60 w-14 shrink-0">' + et(day(e.t)) + '</span>' + badge +
        '<span class="text-white/90">' + esc(e.resp) + '</span><span class="text-white/60">' + esc(e.size) + '</span>' +
        '<span class="text-white/50 text-xs basis-full sm:basis-auto">after ' + esc(e.driver) + ' &middot; ' + lagText(e) + ' later</span></div>';
    }).join('');
  }
  function feeds(d) {
    var names = Object.keys(d.feeds || {}), late = names.filter(function (n) { return d.feeds[n].err; });
    $('se-feeds').textContent = 'Data: ' + names.join(' · ') + '.' + (late.length ? ' Delayed now: ' + late.join(', ') + ' (showing last good data).' : '');
    $('se-updated').textContent = 'Updated ' + et(day(d.updated), true);
  }
  function render(d) {
    charts.forEach(function (c) { c.destroy(); }); charts = [];
    list(d); feeds(d);
    return ensureChart().then(function () { charts.push(drivers(d)); charts.push(responses(d)); });
  }
  function start() {
    if (!$('sun-earth-log')) return;
    fetch(DATA, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(render).catch(function () { $('se-effects').innerHTML = '<p class="text-white/60">Sun → Earth log is updating. Try again shortly.</p>'; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
