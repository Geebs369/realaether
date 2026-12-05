(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = (x) => (x == null ? 'n/a' : (100 * x).toFixed(0) + '%');
  fetch('data/smallquakes_binned.json').then((r) => r.json()).then((d) => {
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
    document.getElementById('ns-note').textContent = `Snapshot of ${new Date(d.updated).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'America/New_York' })}. The record began as a 60-day backfill and grows each night. With only about 2 months, chance can easily produce these differences; a Fisher p well under 0.05 would be needed before reading anything into them. Hits: a trigger day followed by a quake. False alarms: trigger day, no quake.`;
  }).catch(() => { const n = document.getElementById('ns-note'); if (n) n.textContent = 'Scorecard snapshot could not be loaded.'; });
})();
