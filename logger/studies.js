(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = (x) => (x == null ? 'n/a' : (100 * x).toFixed(0) + '%');
  if (document.getElementById('se-btns')) fetch('data/smallquakes_binned.json').then((r) => r.json()).then((d) => {
    const btns = document.getElementById('se-btns'), thead = document.querySelector('#se-table thead'), tbody = document.querySelector('#se-table tbody');
    const names = Object.keys(d.regions);
    function show(name) {
      const reg = d.regions[name];
      [...btns.children].forEach((b) => b.classList.toggle('on', b.dataset.r === name));
      thead.innerHTML = '<tr><th>Magnitude band</th><th>Quakes</th>' + d.bins.map((b) => `<th>${esc(b)} km/s<br><span class="note">quakes/day</span></th>`).join('') + '<th>Slope per bin</th><th>Spearman</th><th>27-day block p</th></tr>';
      tbody.innerHTML = Object.entries(reg.bands).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.n.toLocaleString()}</td>${v.rate_per_day.map((x) => `<td>${x.toFixed(3)}</td>`).join('')}<td>${v.log_slope_per_bin > 0 ? '+' : ''}${v.log_slope_per_bin.toFixed(3)}</td><td>${v.spearman_rho}</td><td>${v.block_null_p}</td></tr>`).join('');
      document.getElementById('se-note').textContent = `${name}: ${reg.n_declustered.toLocaleString()} declustered quakes of ${reg.n_raw.toLocaleString()} raw; completeness magnitude about ${reg['Mc_maxc_plus0.2']}. Slope is the change in log quake rate per speed bin. ${d.credit}`;
    }
    names.forEach((n) => { const b = document.createElement('button'); b.textContent = n; b.dataset.r = n; b.onclick = () => show(n); btns.appendChild(b); });
    show(names[0]);
  }).catch(() => { const n = document.getElementById('se-note'); if (n) n.textContent = 'Binned data could not be loaded.'; });

  fetch('data/scorecard.json').then((r) => r.json()).then((d) => {
    const sc = d.scores, w48 = sc['48h'], w27 = sc['2-7d_M6.5+'];
    const trig = d.days.filter((x) => x.trigger).length;
    document.getElementById('ns-stats').innerHTML =
      `<div class="stat"><b>${esc(d.span[0])} → ${esc(d.span[1])}</b><span>Span scored</span></div>` +
      `<div class="stat"><b>${trig} of ${d.days.length}</b><span>Trigger days</span></div>` +
      `<div class="stat"><b>${pct(w48.hit_rate_trigger)} vs ${pct(w48.rate_nontrigger)}</b><span>M6+ in 48 h: after trigger vs other days</span></div>` +
      `<div class="stat"><b>${pct(w27.hit_rate_trigger)} vs ${pct(w27.rate_nontrigger)}</b><span>M6.5+ in days 2–7: after trigger vs other</span></div>`;
    const row = (label, s) => `<tr><td>${label}</td><td>${s.days}</td><td>${s.hits}</td><td>${s.false_alarms}</td><td>${s.misses}</td><td>${s.correct_negatives}</td><td>${pct(s.hit_rate_trigger)}</td><td>${pct(s.rate_nontrigger)}</td><td>${s.fisher_p == null ? 'n/a' : s.fisher_p.toFixed(2)}</td></tr>`;
    document.querySelector('#ns-table tbody').innerHTML = row('M6+ within 48 h', w48) + row('M6.5+ in days 2–7', w27);
    document.getElementById('ns-note').textContent = `Updated ${new Date(d.updated).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'America/New_York' })}. The record began as a 60-day backfill and grows each night. With ${d.days.length} days of data, chance can easily produce these differences; a Fisher p well under 0.05 would be needed before reading anything into them. Hits: a trigger day followed by a quake. False alarms: trigger day, no quake.`;
  }).catch(() => { const n = document.getElementById('ns-note'); if (n) n.textContent = 'Scorecard snapshot could not be loaded.'; });

  // Daily lunar / tide track from the nightly scorecard, with M6+ quakes and USGS volcano alert changes
  (function () {
    const tick = { color: '#a3acc6' }, grid = { color: 'rgba(255,255,255,.06)' };
    const phaseName = (a) => a < 1.85 || a > 27.7 ? 'New moon' : a < 5.5 ? 'Waxing crescent' : a < 9.2 ? 'First quarter' : a < 12.9 ? 'Waxing gibbous' : a < 16.6 ? 'Full moon' : a < 20.3 ? 'Waning gibbous' : a < 24 ? 'Last quarter' : 'Waning crescent';
    Promise.all([fetch('data/scorecard.json').then((r) => r.json()), fetch('data/volcano_changes.csv').then((r) => r.text()).catch(() => '')]).then(([d, vc]) => {
      const days = d.days.filter((x) => x.tide_index != null);
      if (!days.length || !document.getElementById('mt-track')) return;
      const t = (s) => new Date(s + 'T12:00:00Z').getTime(), first = days[0].date, last = days[days.length - 1];
      const spring = days.filter((x) => x.tide_index >= 90), other = days.filter((x) => x.tide_index < 90);
      const avg = (a) => a.length ? (a.reduce((s, x) => s + (x.m6 || 0), 0) / a.length) : 0;
      const eru = vc.split('\n').slice(1).map((l) => l.split(',')).filter((c) => c[0] && c[0].slice(0, 10) >= first && c[0].slice(0, 10) <= last.date)
        .map((c) => ({ x: Date.parse(c[0]), y: 4, name: c[2], dir: c[9] }));
      document.getElementById('mt-stats').innerHTML = [
        [phaseName(last.moon_age_d), 'Moon on ' + last.date + ' (UTC)'], [Math.round(last.moon_illum_pct) + '%', 'Illuminated'],
        [Math.round(last.moon_dist_km / 1000) + ' thousand km', 'Earth-Moon distance'], [last.tide_index.toFixed(0), 'Tidal index (100 = spring tide at mean distance)'],
        [avg(spring).toFixed(2) + ' vs ' + avg(other).toFixed(2), 'M6+ quakes per day: strong-tide days (index 90+) vs other days']]
        .map(([b, l]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(l)}</span></div>`).join('');
      const pa = (k) => days.filter((x) => x.moon_pa_flag === k).map((x) => ({ x: t(x.date), y: x.tide_index }));
      new Chart(document.getElementById('mt-track'), { data: { datasets: [
        { type: 'bar', label: 'M6+ quakes per day (right axis)', yAxisID: 'q', data: days.map((x) => ({ x: t(x.date), y: x.m6 || 0 })), backgroundColor: '#d4af3799', borderColor: '#d4af37', borderWidth: 1 },
        { type: 'line', label: 'Moon illumination %', data: days.map((x) => ({ x: t(x.date), y: x.moon_illum_pct })), borderColor: '#8d8aa0', backgroundColor: '#8d8aa022', fill: true, pointRadius: 0, borderWidth: 1 },
        { type: 'line', label: 'Tidal index', data: days.map((x) => ({ x: t(x.date), y: x.tide_index })), borderColor: '#5ad1ff', pointRadius: 0, borderWidth: 2 },
        { type: 'line', label: 'Perigee day', data: pa('perigee'), showLine: false, pointStyle: 'triangle', pointRadius: 7, backgroundColor: '#ff7a59', borderColor: '#ff7a59' },
        { type: 'line', label: 'Apogee day', data: pa('apogee'), showLine: false, pointStyle: 'rectRot', pointRadius: 6, backgroundColor: '#8da2ff', borderColor: '#8da2ff' },
        { type: 'line', label: 'USGS volcano alert-level change', data: eru, showLine: false, pointStyle: 'star', pointRadius: 8, backgroundColor: '#ffffff', borderColor: '#ffffff' }] },
        options: { responsive: true, maintainAspectRatio: false, animation: false,
          scales: { x: { type: 'time', time: { unit: 'week', tooltipFormat: 'MMM d, yyyy' }, ticks: tick, grid },
            y: { min: 0, max: 130, title: { display: true, text: 'illumination % / tidal index', color: '#a3acc6' }, ticks: tick, grid },
            q: { position: 'right', min: 0, suggestedMax: 6, title: { display: true, text: 'M6+ quakes per day', color: '#a3acc6' }, ticks: { ...tick, precision: 0 }, grid: { display: false } } },
          plugins: { legend: { labels: { color: '#e6e3d6' } }, tooltip: { callbacks: { label: (it) => it.raw && it.raw.name ? `${it.raw.name}: alert ${it.raw.dir}` : `${it.dataset.label}: ${it.raw && it.raw.y != null ? it.raw.y : ''}` } } } } });
      document.getElementById('mt-note').textContent = `Each night the home-lab scorecard now also logs the Moon: illumination, age, Earth-Moon distance (perigee and apogee days marked), and a tidal index that combines the Moon and the Sun, scaled so 100 is a spring tide at average distance and about 37 is a neap tide. Over this ${days.length}-day record, M6+ quakes per day were ${avg(spring).toFixed(2)} on strong-tide days (${spring.length} days) and ${avg(other).toFixed(2)} on the others (${other.length} days). That is far too short to say anything; the long-run phase test on the method page is the one to read. White stars mark USGS volcano alert-level changes. Moon values are computed with a low-precision series (about 0.3 degrees) at 12:00 UTC each day.`;
    }).catch(() => { const n = document.getElementById('mt-note'); if (n) n.textContent = 'Lunar track could not be loaded.'; });
  })();

  // Compact one-line nightly scorecard on the log page
  if (document.getElementById('ns-line')) fetch('data/scorecard.json').then((r) => r.json()).then((d) => {
    const a = d.scores['48h'], b = d.scores['2-7d_M6.5+'], p = (x) => (x == null ? 'n/a' : (100 * x).toFixed(0) + '%');
    document.getElementById('ns-line').innerHTML = `Scored ${esc(d.span[0])} to ${esc(d.span[1])} (${d.days.length} days), updated nightly. ` +
      `M6+ within 48 h: ${p(a.hit_rate_trigger)} of trigger days vs ${p(a.rate_nontrigger)} of other days (p = ${a.fisher_p.toFixed(2)}). ` +
      `M6.5+ in days 2–7: ${p(b.hit_rate_trigger)} vs ${p(b.rate_nontrigger)} (p = ${b.fisher_p.toFixed(2)}). ${Math.min(a.fisher_p, b.fisher_p) >= 0.05 ? 'So far, consistent with chance.' : 'One gap is below p = 0.05; check the declustered numbers and trend below.'} <b>Not a forecast.</b> <a href="methods.html#nightly-scorecard">Details</a>`;
  }).catch(() => { document.getElementById('ns-line').textContent = 'Scorecard snapshot could not be loaded.'; });
})();
