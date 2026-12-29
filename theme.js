/* RealAether shared theme helpers: mobile menu and chart defaults. */
(function () {
  'use strict';
  var FONT = "'Inter',system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  function chartDefaults() {
    var C = window.Chart;
    if (!C || !C.defaults || C.__ra) return;
    C.__ra = true;
    var d = C.defaults;
    d.font.family = FONT; d.font.size = 12; d.color = '#a3acc6'; d.borderColor = 'rgba(150,170,230,.14)';
    var t = d.plugins && d.plugins.tooltip;
    if (t) { t.backgroundColor = 'rgba(10,15,32,.96)'; t.borderColor = 'rgba(224,185,74,.45)'; t.borderWidth = 1; t.cornerRadius = 8; t.padding = 10; }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () {
      Object.keys(C.instances || {}).forEach(function (k) { try { C.instances[k].update('none'); } catch (e) {} });
    });
  }
  window.raChartTheme = chartDefaults;
  chartDefaults();
  function menu() {
    var home = document.body.classList.contains('ra-home');
    var host = document.querySelector(home ? 'body > nav > div' : 'body > header');
    var list = host && (home ? host.querySelector('.ra-links') : host.querySelector('nav'));
    if (!list) return;
    list.id = list.id || 'ra-nav';
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'ra-menu-btn'; b.textContent = 'Menu';
    b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', list.id);
    function set(o) { list.classList.toggle('open', o); b.setAttribute('aria-expanded', o ? 'true' : 'false'); b.textContent = o ? 'Close' : 'Menu'; }
    b.addEventListener('click', function () { set(!list.classList.contains('open')); });
    list.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && list.classList.contains('open')) { set(false); b.focus(); } });
    host.insertBefore(b, list);
    document.documentElement.classList.add('ra-js');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', menu); else menu();
})();
