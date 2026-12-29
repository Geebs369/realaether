(function () {
  const TZ = 'America/New_York';
  const fmt = (ts) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts * 1000));
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (id) => document.getElementById(id);
  const stat = (b, l) => `<div class="stat"><b>${esc(b)}</b><span>${esc(l)}</span></div>`;
  const p3 = (p) => p < 0.001 ? '< 0.001' : p.toFixed(3);
  const pc = (x) => (x * 100).toFixed(1) + '%';
  const TL = { cme: 'CME arrival at Earth', xflare: 'X-class flare', sep: 'Proton event (S1+)' };

  // ---------- 20-year results (static file, rebuilt by hand when the test is re-run) ----------
  if ($('sp-stats')) fetch('data/quake_space.json').then(r => r.json()).then(b => {
    const fam = b.family;
    const best = fam.reduce((a, x) => x.p_raw < a.p_raw ? x : a, fam[0]);
    const nT = (k) => Math.max(...fam.filter(x => x.trigger === k).map(x => x.n_triggers));
    const pass = fam.filter(x => x.p_bonferroni < 0.05).length;
    $('sp-stats').innerHTML = [
      stat(nT('cme'), 'CME arrivals tested'),
      stat(nT('xflare'), 'X-class flares tested'),
      stat(nT('sep'), 'Proton events tested'),
      stat(b.n_tests, 'Tests, fixed in advance'),
      stat(pass + ' / ' + b.n_tests, 'Pass the corrected bar'),
      stat(p3(best.p_raw), 'Smallest raw p'),
    ].join('');
    $('sp-table').querySelector('tbody').innerHTML = fam.map(x => `<tr><td>${esc(TL[x.trigger])}</td><td>${esc(x.catalog.replace(' declustered', ''))}</td><td>${esc(x.window)}</td>
      <td class="num">${x.n_triggers}</td><td class="num">${x.observed_total.toLocaleString()}</td>
      <td class="num">${x.expected_total.toLocaleString()}</td><td class="num">${x.ratio.toFixed(2)}</td>
      <td class="num">${p3(x.p_raw)}</td><td class="num">${x.p_bonferroni >= 1 ? '1' : p3(x.p_bonferroni)}</td></tr>`).join('');
    $('sp-foot').innerHTML = `Quakes are declustered (aftershocks removed). "Expected" is the average count when the same list of events is slid to a random start time ${b.n_perm.toLocaleString()} times, keeping its spacing.
      Twelve tests, so the corrected (Bonferroni) bar is p &lt; ${(b.bonferroni_alpha).toFixed(4)}; the last column is the raw p × 12. Coverage: CMEs ${esc(b.triggers.cme.coverage.join(' to '))},
      X-flares ${esc(b.triggers.xflare.coverage.join(' to '))}, proton events ${esc(b.triggers.sep.coverage.join(' to '))}. Events closer than 12 h to the previous one are merged.`;

    // tidal control
    const T = b.tidal_control.tests;
    const all = T['all declustered M4.5+'], sh = T['shallow (depth <= 30 km) declustered M4.5+'];
    $('tide-stats').innerHTML = [
      stat(pc(all.share_top_quartile), 'Quakes in the strongest-tide quarter (all)'),
      stat(pc(sh.share_top_quartile), 'Same, shallow quakes only'),
      stat('25.0%', 'Expected if tides do nothing'),
      stat(p3(all.p_raw) + ' / ' + p3(sh.p_raw), 'p (all / shallow)'),
    ].join('');
    $('tide-note').innerHTML = `All ${all.n.toLocaleString()} declustered M4.5+ quakes: ${pc(all.share_top_quartile)} fell in the top quarter of tidal-strength hours (random range ${pc(all.null_2_5)}–${pc(all.null_97_5)}), p = ${p3(all.p_raw)}.
      Shallow quakes (${sh.n.toLocaleString()}, depth ≤ 30 km): ${pc(sh.share_top_quartile)}, p = ${p3(sh.p_raw)}. The new/full-moon (fortnightly) phase test gives p = ${p3(all.fortnight_p_shuffle)} (all) and ${p3(sh.fortnight_p_shuffle)} (shallow).
      <b>The positive control did not show up here either.</b> Tidal triggering in the research literature is small and shows up mainly in specific fault settings when the actual tidal stress on each fault is calculated.
      A crude worldwide proxy like this one is not sensitive enough to see it. That is a limit of the method, and it means the solar tests above can only rule out effects that are bigger than this.`;

    // retrospective scorecard
    const S = b.scorecard, P7 = S.targets['M7+ declustered'].primary, P6 = S.targets['M6+ declustered'].primary;
    $('sc-stats').innerHTML = [
      stat(pc(P7.alarm_time_fraction), 'Share of time "on watch"'),
      stat(P7.hits + ' / ' + P7.targets, 'M7+ quakes inside a watch'),
      stat(P7.expected_hits_by_chance, 'Expected by chance'),
      stat(P7.probability_gain.toFixed(2) + '×', 'Probability gain (1 = no skill)'),
      stat(pc(P7.false_alarm_share), 'Watches with no M7+'),
      stat(p3(P7.p_shuffle), 'p (M7+)'),
    ].join('');
    $('sc-note').innerHTML = `Rule, fixed before scoring: <b>"quake watch" for ${P7.window_h} hours after every solar-wind spike or CME arrival.</b> Over ${esc(S.period.join(' to '))} that put the world on watch ${pc(P7.alarm_time_fraction)} of the time (${P7.alarm_periods.toLocaleString()} watch periods).
      A rule with no skill catches the same share of quakes as the share of time it is on: it would catch about ${P7.expected_hits_by_chance} of ${P7.targets} M7+ mainshocks; this one caught ${P7.hits} (hit rate ${pc(P7.hit_rate)}, gain ${P7.probability_gain.toFixed(2)}, p = ${p3(P7.p_shuffle)}).
      For M6+ it caught ${P6.hits} of ${P6.targets.toLocaleString()} against ${P6.expected_hits_by_chance} expected (gain ${P6.probability_gain.toFixed(2)}, p = ${p3(P6.p_shuffle)}). ${pc(P7.false_alarm_share)} of watches had no M7+ at all. <b>No skill.</b>`;
    const M = S.targets['M7+ declustered'].molchan, M6 = S.targets['M6+ declustered'].molchan;
    new Chart($('molchan'), { type: 'scatter', data: { datasets: [
      { label: 'No skill (chance)', type: 'line', data: [{ x: 0, y: 1 }, { x: 1, y: 0 }], borderColor: '#8d8aa0', borderDash: [5, 5], pointRadius: 0 },
      { label: 'M7+', data: M.map(m => ({ x: m.alarm_time_fraction, y: m.miss_rate, w: m.window_h })), backgroundColor: '#f3d36b', borderColor: '#000', pointRadius: M.map(m => m.window_h === 48 ? 8 : 5), showLine: true, borderWidth: 1 },
      { label: 'M6+', data: M6.map(m => ({ x: m.alarm_time_fraction, y: m.miss_rate, w: m.window_h })), backgroundColor: '#5ad1ff', borderColor: '#000', pointRadius: M6.map(m => m.window_h === 48 ? 7 : 4), showLine: true, borderWidth: 1 },
    ] }, options: { responsive: true, maintainAspectRatio: false, animation: false,
      scales: { x: { min: 0, max: 1, title: { display: true, text: 'share of time on watch', color: '#a3acc6' }, ticks: { color: '#a3acc6' }, grid: { color: 'rgba(150,170,230,.14)' } },
                y: { min: 0, max: 1, title: { display: true, text: 'share of quakes missed', color: '#a3acc6' }, ticks: { color: '#a3acc6' }, grid: { color: 'rgba(150,170,230,.14)' } } },
      plugins: { legend: { labels: { color: '#e6e3d6' } }, tooltip: { callbacks: { label: (it) => it.raw.w ? `${it.raw.w} h watch: on ${pc(it.raw.x)} of the time, missed ${pc(it.raw.y)}` : '' } } } } });
  }).catch(e => { $('sp-foot').textContent = 'Could not load the 20-year results: ' + e; });

  // ---------- live events and the prospective scorecard ----------
  if ($('ev-table') || $('pr-stats')) fetch('data/space_events.json').then(r => r.json()).then(s => {
    const now = Date.now() / 1000, lo = now - 30 * 86400;
    // latest model run per CME for predicted arrivals
    const pred = {};
    (s.predicted || []).forEach(e => { const k = (e.cme && e.cme[0]) || e.id; if (!pred[k] || (e.model_time || 0) > (pred[k].model_time || 0)) pred[k] = e; });
    const rows = [].concat(
      (s.arrivals || []).map(e => [e.t, 'CME / shock arrival at Earth', e.note + (e.cme && e.cme.length ? ' (from ' + e.cme[0].slice(0, 16).replace('T', ' ') + ' UTC CME)' : ''), e.link, 'NASA DONKI']),
      Object.values(pred).filter(e => e.t >= now - 3 * 86400).map(e => [e.t, '<i>Predicted</i> CME arrival', e.note + (e.speed ? `, CME ${Math.round(e.speed)} km/s` : '') + ' — a model forecast, not an observation', e.link, 'NASA DONKI']),
      (s.xflares || []).map(e => [e.t, 'X-class flare', e.cls + (e.note ? ' · ' + e.note : ''), e.link, 'NOAA SWPC']),
      (s.sep || []).map(e => [e.t, 'Solar proton event', e.note, e.link, 'NASA DONKI']),
      (s.storms || []).map(e => [e.t, 'Geomagnetic storm', (e.kp_max != null ? 'Kp ' + e.kp_max : '') + (e.note ? ' · ' + e.note : ''), e.link, 'NASA DONKI']),
    ).filter(r => r[0] >= lo).sort((a, b) => b[0] - a[0]);
    if ($('ev-table')) $('ev-table').querySelector('tbody').innerHTML = rows.map(r => `<tr><td>${fmt(r[0])}${r[0] > now ? ' <span style="opacity:.6">(ahead)</span>' : ''}</td><td>${r[1]}</td><td>${esc(r[2])}</td>
      <td>${r[3] ? `<a href="${esc(r[3])}" target="_blank" rel="noopener">${esc(r[4])}</a>` : esc(r[4])}</td></tr>`).join('')
      || '<tr><td colspan="4">No CME arrivals, X-class flares, proton events or storms in the last 30 days.</td></tr>';
    const lf = s.last_fetch || {}, newest = Math.max(0, ...Object.values(lf));
    if ($('ev-note')) $('ev-note').textContent = `Checked ${newest ? fmt(newest) + ' ET' : '—'}. NASA DONKI lists are re-read about every 4 hours and NOAA flares hourly, so a new event can take a few hours to appear here.`;

    const c = s.scorecard || {};
    const t6 = (c.targets || {}).m6 || {}, t7 = (c.targets || {}).m7 || {};
    if ($('pr-stats')) $('pr-stats').innerHTML = c.status === 'running' ? [
      stat(c.days, 'Days scored so far'),
      stat(c.watches, 'Watches issued'),
      stat(pc(c.alarm_time_fraction || 0), 'Share of time on watch'),
      stat(`${t6.hits || 0} / ${t6.targets || 0}`, 'M6+ inside a watch'),
      stat(t6.expected_hits ?? 0, 'M6+ expected by chance'),
      stat(`${t7.hits || 0} / ${t7.targets || 0}`, 'M7+ inside a watch'),
    ].join('') : stat('—', 'Scoring starts Nov 30, 2026 00:00 ET');
    if ($('pr-note')) $('pr-note').textContent = c.status === 'running'
      ? `Scored live since ${fmt(c.start)} ET with the same rule (live spikes from this logger, shock arrivals from NASA DONKI; declustered quakes from the USGS feed). ${c.watches_complete} watch(es) finished, ${c.watches_without_m6} with no M6+. Early numbers swing a lot; it takes years of watches before this means anything.`
      : 'The live score has not started yet.';
    const per = (c.periods || []).slice().reverse();
    if ($('pr-table')) $('pr-table').querySelector('tbody').innerHTML = per.map(v => `<tr><td>${fmt(v.start)}</td><td>${fmt(v.end)}</td><td>${esc(v.why.join(' + '))}</td><td class="num">${v.n_m6}</td><td class="num">${v.n_m7}</td><td>${v.status === 'open' ? '<span style="opacity:.6">open</span>' : 'done'}</td></tr>`).join('')
      || '<tr><td colspan="6">No watches yet.</td></tr>';
  }).catch(e => { if ($('ev-note')) $('ev-note').textContent = 'Live space-weather events are not available yet.'; });
})();
