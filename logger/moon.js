(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const E0 = Date.UTC(2000, 0, 1, 12);
  const rad = (d) => d * Math.PI / 180;
  // Moon-Sun elongation in radians (0 = new, pi = full); low-precision Meeus series
  function elong(ms) {
    const T = (ms - E0) / 864e5 / 36525;
    const D = 297.8502 + 445267.1115 * T, Mp = 134.9634 + 477198.8676 * T, F = 93.2721 + 483202.0175 * T, M = 357.529 + 35999.050 * T;
    const ml = 218.3165 + 481267.8813 * T + 6.289 * Math.sin(rad(Mp)) + 1.274 * Math.sin(rad(2 * D - Mp)) + 0.658 * Math.sin(rad(2 * D)) + 0.214 * Math.sin(rad(2 * Mp)) - 0.186 * Math.sin(rad(M)) - 0.114 * Math.sin(rad(2 * F));
    const sl = 280.460 + 36000.771 * T + 1.915 * Math.sin(rad(M)) + 0.020 * Math.sin(rad(2 * M));
    return rad(((ml - sl) % 360 + 360) % 360);
  }
  const grid = { color: '#262a44' }, tick = { color: '#8d8aa0' };
  fetch('data/moon_phase.json').then((r) => r.json()).then((d) => {
    const names = Object.keys(d.tests);
    document.querySelector('#mn-table tbody').innerHTML = names.map((n) => { const t = d.tests[n];
      return `<tr><td>${esc(n)}</td><td>${t.n.toLocaleString()}</td><td>${t.synodic.p.toFixed(2)}</td><td>${(t.synodic.amp * 100).toFixed(1)}% (chance ≤ ${(t.synodic.amp95 * 100).toFixed(1)}%)</td><td>${t.spring_neap.p.toFixed(2)}</td><td>${(t.spring_neap.amp * 100).toFixed(1)}% (chance ≤ ${(t.spring_neap.amp95 * 100).toFixed(1)}%)</td><td>${(t.spring_share * 100).toFixed(1)}% vs ${(t.spring_expected * 100).toFixed(1)}%</td></tr>`; }).join('');
    document.getElementById('mn-note').textContent = 'Fitted swing: the size of the best-fit up-and-down wave in event rate over the cycle, as a share of the average rate. "Chance ≤" is the swing that pure randomness exceeds only 5% of the time at that sample size, so a swing below it is not distinguishable from noise. ' + d.credit;
    const btns = document.getElementById('mn-btns'); const ctx = document.getElementById('mn-phase');
    let chart;
    const labels = Array.from({ length: 12 }, (_, i) => `${i * 30}–${i * 30 + 30}°`);
    function show(n) {
      [...btns.children].forEach((b) => b.classList.toggle('on', b.dataset.n === n));
      const bins = d.tests[n].phase_bins_30deg, mean = bins.reduce((a, b) => a + b, 0) / bins.length, sd = Math.sqrt(1 / mean);
      const ds = [{ type: 'bar', label: n + ' (new moon = 0°, full = 180°)', data: bins.map((b) => b / mean), backgroundColor: '#d4af3799', borderColor: '#d4af37', borderWidth: 1 },
                  { type: 'line', label: 'Average', data: bins.map(() => 1), borderColor: '#8d8aa0', borderDash: [5, 4], pointRadius: 0, borderWidth: 1 },
                  { type: 'line', label: '±2 standard errors', data: bins.map(() => 1 + 2 * sd), borderColor: '#5ad1ff66', pointRadius: 0, borderWidth: 1 },
                  { type: 'line', label: '', data: bins.map(() => 1 - 2 * sd), borderColor: '#5ad1ff66', pointRadius: 0, borderWidth: 1 }];
      if (chart) chart.destroy();
      chart = new Chart(ctx, { data: { labels, datasets: ds }, options: { responsive: true, maintainAspectRatio: false, animation: false,
        scales: { x: { ticks: tick, grid }, y: { min: 0, title: { display: true, text: 'rate / average', color: '#8d8aa0' }, ticks: tick, grid } },
        plugins: { legend: { labels: { color: '#e6e3d6', filter: (i) => i.text !== '' } } } } });
    }
    names.forEach((n) => { const b = document.createElement('button'); b.textContent = n; b.dataset.n = n; b.onclick = () => show(n); btns.appendChild(b); });
    show(names[0]);
    // spring-neap track for 2025 with eruption starts
    const day = 864e5, t0 = Date.UTC(2025, 0, 1), t1 = Date.UTC(2025, 11, 31);
    const sn = (ms) => Math.cos(2 * elong(ms));
    const line = []; for (let t = t0; t <= t1; t += day / 4) line.push({ x: t, y: sn(t) });
    const pts = (d.eruptions_2025 || []).map(([ds, name]) => { const t = Date.parse(ds + 'T12:00:00Z'); return { x: t, y: sn(t), name }; });
    new Chart(document.getElementById('mn-track'), { data: { datasets: [
      { type: 'line', label: 'Spring-neap tide cycle (top = spring)', data: line, borderColor: '#5ad1ff', borderWidth: 1.5, pointRadius: 0, tension: .2 },
      { type: 'scatter', label: 'Eruption start (GVP)', data: pts, backgroundColor: '#f3d36b', borderColor: '#000', pointRadius: 5 }] },
      options: { responsive: true, maintainAspectRatio: false, animation: false,
        scales: { x: { type: 'time', adapters: { date: {} }, time: { unit: 'month', tooltipFormat: 'MMM d, yyyy' }, ticks: tick, grid }, y: { min: -1.1, max: 1.1, ticks: tick, grid } },
        plugins: { legend: { labels: { color: '#e6e3d6' } }, tooltip: { callbacks: { label: (it) => it.raw.name ? `${it.raw.name} eruption start` : 'Tide cycle' } } } } });
    // moon now
    const now = Date.now(), th = elong(now), illum = (1 - Math.cos(th)) / 2, deg = th * 180 / Math.PI;
    const nm = deg < 22.5 || deg >= 337.5 ? 'New moon' : deg < 67.5 ? 'Waxing crescent' : deg < 112.5 ? 'First quarter' : deg < 157.5 ? 'Waxing gibbous' : deg < 202.5 ? 'Full moon' : deg < 247.5 ? 'Waning gibbous' : deg < 292.5 ? 'Last quarter' : 'Waning crescent';
    const nextAt = (target) => { let t = now, prev = ((elong(t) - target) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); for (let i = 1; i < 24 * 31; i++) { const tt = now + i * 36e5, cur = ((elong(tt) - target) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); if (cur < prev && prev > Math.PI) return (tt - now) / 864e5; prev = cur; } return NaN; };
    const nextNew = nextAt(0), nextFull = nextAt(Math.PI);
    const near = Math.min(deg % 180, 180 - (deg % 180)) < 24.4;
    document.getElementById('mn-now').innerHTML = [[nm, 'Moon now'], [(illum * 100).toFixed(0) + '%', 'Illuminated'], [nextNew.toFixed(1) + ' d', 'To next new moon'], [nextFull.toFixed(1) + ' d', 'To next full moon'], [near ? 'Spring tide window' : 'Not near new/full', 'Tide cycle (within 2 days of new or full)']]
      .map(([b, l]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(l)}</span></div>`).join('');
  }).catch(() => { const n = document.getElementById('mn-note'); if (n) n.textContent = 'Moon data could not be loaded.'; });
})();
