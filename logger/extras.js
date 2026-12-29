// Head-to-head model results, declustered scorecard and trend, South Carolina quakes.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const get = (f) => fetch('data/' + f).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
  const pct = (x) => (x == null ? 'n/a' : (100 * x).toFixed(0) + '%');
  const tick = { color: '#8d8aa0' }, grid = { color: 'rgba(255,255,255,.06)' };
  const stats = (a) => a.map(([b, l]) => '<div class="stat"><b>' + esc(b) + '</b><span>' + esc(l) + '</span></div>').join('');
  const fail = (id, t) => () => { if ($(id)) $(id).textContent = t; };

  // ---- Head-to-head
  if ($('h2h-table')) get('h2h.json').then((d) => {
    const more = $('h2h-table').dataset.full === '1';
    const HZ = { '48h': 'Next 48 h', d2_7: 'Days 2–7' };
    const sgn = (x, n) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(n);
    const rows = d.cases.filter((c) => more || (c.model === 'logit' && c.catalog === 'raw'));
    $('h2h-table').querySelector('tbody').innerHTML = rows.map((c) => {
      const what = (more ? (c.model === 'gbm' ? 'Boosted trees, ' : 'Logistic, ') + (c.catalog === 'raw' ? 'all quakes' : 'aftershocks removed') : HZ[c.horizon]);
      const v = c.p_logloss < 0.05 / 2 && c.logloss_gain > 0 ? 'B ahead' : 'No real gain';
      return '<tr><td>' + esc(what) + '</td>' + (more ? '<td>' + HZ[c.horizon] + '</td>' : '') +
        '<td>' + c.A.auc.toFixed(3) + ' → ' + c.B.auc.toFixed(3) + '</td>' +
        '<td>' + (more ? c.A.logloss.toFixed(4) + ' → ' + c.B.logloss.toFixed(4) + ' (' : '') + sgn(-c.logloss_gain_pct, 2) + '%' + (more ? ')' : '') + '</td>' +
        '<td>' + c.A.brier.toFixed(4) + ' → ' + c.B.brier.toFixed(4) + '</td>' +
        '<td>' + (more ? c.p_logloss.toFixed(3) + ' / ' + c.p_auc.toFixed(3) : c.p_logloss.toFixed(2)) + '</td>' +
        (more ? '<td>' + (c.years_B_better == null ? '–' : c.years_B_better + ' of ' + c.yearly.length) + '</td>' : '<td>' + v + '</td>') + '</tr>';
    }).join('');
    if ($('h2h-chart') && window.Chart) {
      const cs = d.cases.filter((c) => c.model === 'logit' && c.catalog === 'raw');
      new Chart($('h2h-chart'), { type: 'bar', data: { labels: cs[0].yearly.map((y) => y[0]), datasets: cs.map((c, i) => ({
        label: HZ[c.horizon], data: c.yearly.map((y) => +(100 * y[1] / c.A.logloss).toFixed(3)), backgroundColor: i ? '#5ad1ff' : '#d4af37' })) },
        options: { responsive: true, maintainAspectRatio: false, animation: false,
          scales: { x: { ticks: tick, grid: { display: false } }, y: { ticks: tick, grid, title: { display: true, text: '% log-loss gain of B over A', color: '#8d8aa0' } } },
          plugins: { legend: { labels: { color: '#e6e3d6' } } } } });
    }
  }).catch(() => { $('h2h-table').querySelector('tbody').innerHTML = '<tr><td colspan="7">Results could not be loaded.</td></tr>'; });

  // ---- Scorecard: raw vs declustered and running trend
  if ($('sx-table')) get('scorecard_extra.json').then((d) => {
    const W = { '48h': 'M6+ within 48 h', '2-7d_M6.5+': 'M6.5+ in days 2–7' };
    let cur = ['48h', 'dec'], chart;
    const body = $('sx-table').querySelector('tbody');
    for (const w of Object.keys(W)) for (const k of ['raw', 'dec']) {
      const x = d.windows[w][k], s = x.score, tr = document.createElement('tr');
      tr.innerHTML = '<td>' + W[w] + '</td><td>' + (k === 'raw' ? 'All quakes' : 'Aftershocks removed') + '</td><td>' + s.hits + ' of ' + (s.hits + s.false_alarms) + ' (' + pct(s.hit_rate_trigger) + ')</td><td>' + pct(s.base_rate) + '</td><td>' + s.fisher_p.toFixed(2) + '</td><td>' + (x.trend ? x.trend.p_shuffle.toFixed(2) : 'n/a') + '</td>';
      body.appendChild(tr);
    }
    const btns = $('sx-btns');
    function draw() {
      [...btns.children].forEach((b) => b.classList.toggle('on', b.dataset.k === cur.join('|')));
      const t = d.windows[cur[0]][cur[1]].trend;
      if (chart) chart.destroy();
      if (!t || !window.Chart) return;
      const ser = (k) => t.date.map((s, i) => ({ x: Date.parse(s + 'T12:00:00Z'), y: +(100 * t[k][i]).toFixed(1) }));
      const line = { type: 'line', pointRadius: 0, borderWidth: 0 };
      chart = new Chart($('sx-chart'), { data: { datasets: [
        { type: 'line', label: 'After trigger days', data: ser('hit'), borderColor: '#f3d36b', backgroundColor: '#f3d36b', borderWidth: 2, pointRadius: 0 },
        { type: 'line', label: 'All days (baseline)', data: ser('base'), borderColor: '#5ad1ff', backgroundColor: '#5ad1ff', borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0 },
        { ...line, label: 'Chance low', data: ser('lo') },
        { ...line, label: '95% chance range', borderColor: 'rgba(141,162,255,.6)', data: ser('hi'), fill: '-1', backgroundColor: 'rgba(141,162,255,.28)' }] },
        options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
          scales: { x: { type: 'time', time: { unit: t.date.length > 180 || window.innerWidth < 600 ? 'month' : 'week', tooltipFormat: 'MMM d, yyyy', displayFormats: { week: 'MMM d' } }, ticks: { ...tick, maxRotation: 0, autoSkip: true }, grid },
            y: { min: 0, max: 100, ticks: { ...tick, callback: (v) => v + '%' }, grid } },
          plugins: { legend: { labels: { color: '#e6e3d6', boxWidth: 14, filter: (l) => l.datasetIndex !== 2 } },
            tooltip: { filter: (i) => i.datasetIndex !== 2, callbacks: { label: (i) => i.datasetIndex === 3 ? 'Chance range: ' + pct(t.lo[i.dataIndex]) + '–' + pct(t.hi[i.dataIndex]) : i.dataset.label + ': ' + i.raw.y.toFixed(0) + '%' } } } } });
      const n = t.hit.length - 1, inside = t.hit[n] >= t.lo[n] && t.hit[n] <= t.hi[n];
      const c = d.counts;
      $('sx-note').textContent = 'Running total since ' + d.span[0] + '. Now ' + (inside ? 'inside' : 'outside') + ' the shaded range, which is where the line lands 95% of the time when we shuffle the trigger days. ' +
        (t.outside ? 'It has strayed outside on ' + t.outside + ' of ' + t.date.length + ' plotted days; occasional strays are expected even by chance. ' : 'It has never left that range. ') +
        'Removing aftershocks and foreshocks (Gardner–Knopoff) leaves ' + c.m6_dec + ' of ' + c.m6_raw + ' M6+ quakes and ' + c.m65_dec + ' of ' + c.m65_raw + ' M6.5+ quakes.';
    }
    for (const w of Object.keys(W)) for (const k of ['dec', 'raw']) {
      const b = document.createElement('button'); b.dataset.k = w + '|' + k;
      b.textContent = (w === '48h' ? 'M6+ 48 h' : 'M6.5+ 2–7 d') + (k === 'dec' ? ', no aftershocks' : ', all');
      b.onclick = () => { cur = [w, k]; draw(); }; btns.appendChild(b);
    }
    draw();
  }).catch(fail('sx-note', 'The trend chart could not be loaded.'));

  // ---- South Carolina
  if ($('sc-stats')) get('sc_quakes.json').then((d) => {
    const M = (x) => 'M' + x.toFixed(1);
    $('sc-stats').innerHTML = stats([
      [d.last365, 'Quakes in the last 12 months'],
      [M(d.latest.mag), 'Latest: ' + d.latest.when + ' ET, ' + d.latest.place],
      d.largest365 ? [M(d.largest365.mag), 'Largest in 12 months: ' + d.largest365.when.slice(0, 10)] : ['–', 'Largest in 12 months']]);
    $('sc-table').querySelector('tbody').innerHTML = d.recent.slice(0, 6).map((r) => '<tr><td style="white-space:nowrap">' + esc(r.when) + '</td><td>' + M(r.mag) + '</td><td><a rel="noopener" href="https://earthquake.usgs.gov/earthquakes/eventpage/' + encodeURIComponent(r.id) + '">' + esc(r.place) + '</a></td></tr>').join('');
    const OUT = [[-82.76,35.07],[-82.55,35.16],[-82.28,35.2],[-81.04,35.15],[-81.04,35.04],[-80.93,35.11],[-80.78,34.94],[-80.8,34.82],[-79.68,34.8],[-78.54,33.85],[-78.72,33.8],[-78.94,33.64],[-79.15,33.38],[-79.19,33.17],[-79.36,33.01],[-79.58,33.01],[-79.63,32.89],[-79.87,32.76],[-80,32.61],[-80.21,32.55],[-80.43,32.4],[-80.45,32.33],[-80.66,32.25],[-80.89,32.03],[-81.12,32.12],[-81.12,32.29],[-81.28,32.56],[-81.42,32.63],[-81.43,32.84],[-81.49,33.01],[-81.76,33.16],[-81.94,33.35],[-81.93,33.46],[-82.19,33.63],[-82.33,33.82],[-82.56,33.94],[-82.71,34.15],[-82.75,34.27],[-82.9,34.49],[-83.01,34.47],[-83.34,34.68],[-83.32,34.79],[-83.11,35],[-82.76,35.07]];
    const X = (lo) => (lo + 83.5) * 84, Y = (la) => (35.35 - la) * 100;
    const path = 'M' + OUT.map((p) => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join('L') + 'Z';
    const dots = d.pts.slice().sort((a, b) => a[3] - b[3]).map((p) => '<circle cx="' + X(p[1]).toFixed(1) + '" cy="' + Y(p[0]).toFixed(1) + '" r="' + (1.5 + p[2] * 1.1).toFixed(1) + '" fill="' + (p[3] ? '#ff6b6b' : '#8da2ff') + '" fill-opacity="' + (p[3] ? .85 : .35) + '"/>').join('');
    const lab = (la, lo, t, dx, dy, a) => '<text x="' + (X(lo) + dx) + '" y="' + (Y(la) + dy) + '" text-anchor="' + a + '" fill="#e6e3d6" font-size="14" stroke="#070915" stroke-width="3" paint-order="stroke">' + t + '</text>';
    $('sc-map').innerHTML = '<svg viewBox="0 0 430 345" role="img" aria-label="Map of South Carolina earthquake epicenters since 2021" style="width:100%;max-width:460px;display:block;margin:auto"><path d="' + path + '" fill="#131730" stroke="#d4af37" stroke-width="1.2"/>' + dots +
      lab(34.17, -80.73, 'Elgin', 10, 5, 'start') + lab(32.93, -80.17, 'Summerville', -10, 6, 'end') + lab(34.27, -82.1, 'Coronaca', 0, 22, 'middle') + '</svg>';
    if (window.Chart) {
      const ys = Object.keys(d.years).sort();
      const Z = [['elgin', 'Elgin area', '#d4af37'], ['charleston', 'Summerville–Charleston', '#5ad1ff'], ['coronaca', 'Coronaca area', '#ff6bd5'], ['other', 'Elsewhere', '#6b6a85']];
      new Chart($('sc-chart'), { type: 'bar', data: { labels: ys, datasets: Z.map(([k, l, c]) => ({ label: l, data: ys.map((y) => d.years[y][k]), backgroundColor: c })) },
        options: { responsive: true, maintainAspectRatio: false, animation: false,
          scales: { x: { stacked: true, ticks: tick, grid: { display: false } }, y: { stacked: true, ticks: tick, grid } },
          plugins: { legend: { labels: { color: '#e6e3d6', boxWidth: 10, font: { size: 11 } } } } } });
    }
    const G = d.groups;
    $('sc-note').innerHTML = '<b>Elgin swarm:</b> began in late December 2021 northeast of Columbia. USGS lists ' + G.elgin_swarm.n + ' quakes there through 2022, the largest ' + M(G.elgin_swarm.max) + ' in June 2022, and ' + G.elgin_after.n + ' since. ' +
      '<b>Summerville–Charleston:</b> the zone of the roughly magnitude 7 quake of 1886, and still steadily active with small ones (' + G.charleston.n + ' since 2021). ' +
      '<b>Near Coronaca</b> (Greenwood County): ' + G.coronaca.n + ' quakes in 2024–25. ' +
      'Map: blue dots are quakes since 2021, red are the last 12 months. Counts include every size USGS lists, so busier monitoring can add small quakes, and some recent months may still fill in. Source: USGS ComCat, updated ' + esc(d.updated) + ' ET.';
  }).catch(fail('sc-note', 'South Carolina quakes could not be loaded.'));
})();
