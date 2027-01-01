/* Home-page forecast card, from space-weather/data/forecast.json. Same rules as forecast.js. */
(function () {
  'use strict';
  var grid = document.getElementById('ra-fc-grid'); if (!grid) return;
  var title = document.getElementById('ra-fc-title'), note = document.getElementById('ra-fc-note');
  var src = document.currentScript.src.replace(/home-forecast\.js.*$/, 'data/forecast.json');
  function pct(p) { if (p == null) return '–'; if (p < 0.01) return '&lt;1%'; if (p > 0.99) return '&gt;99%'; return Math.round(p * 100) + '%'; }
  function f1(v) { return v == null ? '–' : (+v).toFixed(1); }
  function fmt(dt, o) { o.timeZone = 'America/New_York'; return new Intl.DateTimeFormat('en-US', o).format(dt); }
  function start(d) { return new Date(d + 'T00:00:00Z'); }
  function win(d) { var s = start(d); return fmt(s, { weekday: 'short' }) + ' ' + fmt(s, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
  function level(k) { return k >= 7.67 ? 'G4+ storm' : k >= 6.67 ? 'G3 storm' : k >= 5.67 ? 'G2 storm' : k >= 4.6 ? 'G1 storm' : k >= 3.67 ? 'Active' : k >= 2.67 ? 'Unsettled' : 'Quiet'; }
  function cell(k, w, p, d, alt) {
    return '<div class="ra-fc-cell' + (alt ? ' alt' : '') + '"><div class="k">' + k + '</div><div class="w">' + w + '</div><div class="v">' + pct(p) + '</div>' +
      (p == null ? '' : '<div class="b" aria-hidden="true"><i style="width:' + Math.max(2, p * 100) + '%"></i></div>') + '<div class="d">' + d + '</div></div>';
  }
  fetch(src).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (J) {
    var G = J.geo, F = J.flare, now = Date.now(), h = '';
    var days = G ? G.days.filter(function (e) { return start(e.d).getTime() + 864e5 > now; }) : [];
    if (days.length) {
      var top = days.reduce(function (a, b) { return b.g1 > a.g1 ? b : a; });
      title.textContent = top.g1 >= .5 ? 'A geomagnetic storm looks likely' : top.g1 >= .25 ? 'A geomagnetic storm is possible' : top.g1 >= .1 ? 'Mostly calm, with a small chance of a storm' : 'Calm space weather ahead';
    } else title.textContent = 'The storm forecast is being updated';
    days.forEach(function (e) { h += cell('Storm chance', win(e.d), e.g1, 'Peak Kp ' + f1(e.kp) + '<br>' + level(e.kp)); });
    if (F && now - start(F.d).getTime() < 32 * 36e5) h += cell('Flare chance', win(F.d), F.m, 'M-class or stronger<br>X-class ' + pct(F.x), 1);
    else h += cell('Flare chance', 'Updating', null, 'Check back soon', 1);
    var A = G && G.days.slice(0, 2).find(function (e) { return Date.parse(e.d + 'T09:00:00Z') > now; });
    if (A) h += cell('Aurora chance', win(A.d), A.aur, (A.aur < .02 ? 'Very unlikely' : A.aur < .1 ? 'Unlikely' : A.aur < .3 ? 'Worth a look north' : 'Possible') + '<br>Boiling Springs, SC', 1);
    else if (G && G.days.length) {
      // No upcoming aurora night in the latest issue (forecast delayed): keep showing the last issued aurora chance.
      var L = G.days[Math.min(1, G.days.length - 1)];
      h += cell('Aurora chance', win(L.d), L.aur, 'Last issued forecast<br>Next update delayed', 1);
    } else h += cell('Aurora chance', 'Updating', null, 'Next forecast early evening', 1);
    grid.innerHTML = h;
    var iss = G && G.issued ? ' Issued ' + fmt(new Date(G.issued), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) + ' ET.' : '';
    note.textContent = 'Experimental model. Storm = G1 or stronger. Each time is the start of the window, in ET (24 hours; 9 hours for aurora).' + iss + (J.kp_source ? ' Kp source: ' + J.kp_source + '.' : '');
  }).catch(function () {});
})();
