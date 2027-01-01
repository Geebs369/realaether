(function(){
var root=document.getElementById('fc-root'); if(!root) return;
var TZ='America/New_York';
function pct(p){ if(p==null) return '–'; if(p<0.01) return '&lt;1%'; if(p>0.99) return '&gt;99%'; return Math.round(p*100)+'%'; }
function pp(v){ return (v>0?'+':v<0?'−':'')+Math.abs(Math.round(v*100))+'%'; }
function f1(v){ return v==null?'–':(+v).toFixed(1); }
function day(d){ return new Date(d+'T12:00:00Z'); }
function fmt(dt,o,tz){ o.timeZone=tz||TZ; return new Intl.DateTimeFormat('en-US',o).format(dt); }
function md(d){ return fmt(day(d),{month:'short',day:'numeric'},'UTC'); }
function win(d,h){ var s=new Date(d+'T00:00:00Z'), e=new Date(s.getTime()+(h||24)*3600000);
  var o={hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
  return fmt(s,{weekday:'short'})+' '+fmt(s,o)+' – '+fmt(e,{weekday:'short'})+' '+fmt(e,o)+' ET'; }
function when(s){ return fmt(new Date(s),{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})+' ET'; }
function bar(p){ return '<div class="fc-bar"><i style="width:'+Math.max(1.5,p*100)+'%"></i></div>'; }
function row(a,b){ return '<p class="fc-row"><span>'+a+'</span> '+b+'</p>'; }
function conf(t){ return '<span class="fc-conf">Tested skill: '+t+'</span>'; }
function level(k){ return k>=7.67?'G4+ storm':k>=6.67?'G3 storm':k>=5.67?'G2 storm':k>=4.6?'G1 storm':k>=3.67?'Active':k>=2.67?'Unsettled':'Quiet'; }
function chart(H,lines,max,ref,mark){
  var W=760,Ht=200,L=34,R=10,T=12,B=24, n=H.length;
  function X(i){return L+(W-L-R)*(n<2?.5:i/(n-1));} function Y(v){return T+(Ht-T-B)*(1-Math.min(v,max)/max);}
  var s='<svg viewBox="0 0 '+W+' '+Ht+'" role="img" aria-label="'+ref.label+'">';
  ref.ticks.forEach(function(t){ s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(t)+'" y2="'+Y(t)+'" stroke="#222b36"/><text x="'+(L-6)+'" y="'+(Y(t)+4)+'" fill="#9aa7b4" font-size="12" text-anchor="end">'+ref.fmt(t)+'</text>'; });
  if(ref.thr) s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(ref.thr)+'" y2="'+Y(ref.thr)+'" stroke="#ff7b72" stroke-dasharray="4 4" opacity=".7"/><text x="'+(L+6)+'" y="'+(Y(ref.thr)-5)+'" fill="#ff7b72" font-size="12" text-anchor="start">storm level</text>';
  var li=H.findIndex(function(r){return !r.bt;});
  if(li>0&&n-li>=3) s+='<line x1="'+X(li)+'" x2="'+X(li)+'" y1="'+T+'" y2="'+(Ht-B)+'" stroke="#9aa7b4" stroke-dasharray="2 3"/><text x="'+(X(li)-4)+'" y="'+(T+10)+'" fill="#9aa7b4" font-size="12" text-anchor="end">test</text>';
  lines.forEach(function(l){ var d='',on=false;
    H.forEach(function(r,i){ var v=r[l.k]; if(v==null){on=false;return;} d+=(on?'L':'M')+X(i).toFixed(1)+' '+Y(v).toFixed(1); on=true; });
    s+='<path d="'+d+'" fill="none" stroke="'+l.c+'" stroke-width="'+(l.w||2)+'"'+(l.dash?' stroke-dasharray="5 4"':'')+' stroke-linejoin="round"/>'; });
  if(mark) H.forEach(function(r,i){ if(r[mark]&&r.m!=null) s+='<circle cx="'+X(i)+'" cy="'+Y(r.m)+'" r="4" fill="#ff7b72"/>'; });
  [0,Math.floor(n/2),n-1].forEach(function(i,j){ if(H[i]) s+='<text x="'+X(i)+'" y="'+(Ht-6)+'" fill="#9aa7b4" font-size="12" text-anchor="'+['start','middle','end'][j]+'">'+md(H[i].d)+'</text>'; });
  return s+'</svg>'; }
function stat(b,t){ return '<div class="fc-box"><b>'+b+'</b><span>'+t+'</span></div>'; }
function table(head,rows){ return '<div class="fc-scroll"><table><thead><tr>'+head.map(function(h){return '<th>'+h+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(r){return '<tr>'+r.map(function(c){return '<td>'+c+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div>'; }
function render(J){
  var h='', G=J.geo, F=J.flare, B=J.bt, now=Date.now(), lv=['Moderate','Modest','Modest'];
  var days=G?G.days.filter(function(e){return Date.parse(e.d+'T00:00:00Z')+864e5>now;}):[];
  if(days.length){
    var top=days.reduce(function(a,b){return b.g1>a.g1?b:a;});
    var lead=top.g1>=.5?'A geomagnetic storm looks likely':top.g1>=.25?'A geomagnetic storm is possible':top.g1>=.1?'Mostly calm, with a small chance of a storm':'Calm space weather ahead';
    h+='<p class="se-take" style="margin-top:0"><b>'+lead+'.</b> Each box gives the chance of a G1 or stronger geomagnetic storm in that 24-hour window.</p><div class="fc-grid fc-three">';
    days.forEach(function(e){ var i=G.days.indexOf(e);
      h+='<div class="fc-box"><h4>Storm chance</h4><p class="fc-sub">'+win(e.d)+'</p><div class="fc-big">'+pct(e.g1)+'</div>'+bar(e.g1)+
        row('Expected peak Kp',f1(e.kp)+' ('+level(e.kp)+')')+row('Likely range',f1(e.lo)+'–'+f1(e.hi))+
        (e.ng1!=null?row('NOAA says',pct(e.ng1)+', Kp '+f1(e.nkp)):'')+conf(lv[i])+'</div>'; });
    h+='</div>';
  } else h+='<p class="se-fine">The storm forecast is being updated. Please check back soon.</p>';
  h+='<div class="fc-grid fc-two">';
  var A=G&&G.days.slice(0,2).find(function(e){return Date.parse(e.d+'T09:00:00Z')>now;});
  if(A&&Date.parse(A.d+'T09:00:00Z')>now){
    var lvl=A.aur<.02?'Very unlikely':A.aur<.1?'Unlikely':A.aur<.3?'Worth a look to the north':'Possible, head somewhere dark';
    h+='<div class="fc-box"><h4>Aurora chance, Boiling Springs, SC</h4><p class="fc-sub">'+win(A.d,9)+'</p><div class="fc-big">'+pct(A.aur)+'</div>'+bar(A.aur)+row('',lvl).replace('<span></span> ','')+row('Typical night',(J.clim.aur*100).toFixed(1)+'%, clouds not included')+conf(A===G.days[0]?'Good on average, rough on big nights':'Low this far ahead')+'</div>';
  } else if(G&&G.days.length){
    // No upcoming aurora night in the latest issue (forecast delayed): keep showing the last issued aurora chance.
    var L=G.days[Math.min(1,G.days.length-1)];
    var ll=L.aur<.02?'Very unlikely':L.aur<.1?'Unlikely':L.aur<.3?'Worth a look to the north':'Possible, head somewhere dark';
    h+='<div class="fc-box"><h4>Aurora chance, Boiling Springs, SC</h4><p class="fc-sub">'+win(L.d,9)+' (last issued forecast; next update delayed)</p><div class="fc-big">'+pct(L.aur)+'</div>'+bar(L.aur)+row('',ll).replace('<span></span> ','')+row('Typical night',(J.clim.aur*100).toFixed(1)+'%, clouds not included')+'</div>';
  } else h+='<div class="fc-box"><h4>Aurora chance, Boiling Springs, SC</h4><p class="fc-sub">Next forecast arrives in the early evening, Eastern time.</p></div>';
  if(F&&now-Date.parse(F.d+'T00:00:00Z')<32*36e5){
    h+='<div class="fc-box"><h4>M-class or stronger flare</h4><p class="fc-sub">'+win(F.d)+'</p><div class="fc-big">'+pct(F.m)+'</div>'+bar(F.m)+row('X-class flare',pct(F.x)+' (low-confidence estimate)')+(F.nm!=null?row('NOAA says',pct(F.nm)+', X-class '+pct(F.nx)):'')+conf('Good, similar to NOAA')+'</div>';
  } else h+='<div class="fc-box"><h4>M-class or stronger flare</h4><p class="fc-sub">The flare forecast is being updated.</p></div>';
  h+='</div>';
  if(G) h+='<p class="se-fine">Issued '+when(G.issued)+'. '+(G.blend?'The storm forecast combines our model with NOAA\'s daily outlook.':'NOAA\'s outlook was unavailable, so today\'s storm forecast uses our model alone.')+(J.kp_source?' Kp source: '+J.kp_source+'.':'')+'</p>';

  h+='<h4 class="fc-h">Forecast vs. what happened</h4>';
  var L=J.live;
  if(L.kp.n){
    h+='<div class="fc-stats">'+stat(L.kp.mae.toFixed(2)+' Kp','Average miss on peak Kp over '+L.kp.n+' live day'+(L.kp.n>1?'s':'')+(L.kp.nn?' (NOAA '+L.kp.nmae.toFixed(2)+')':''))+
      stat(L.g1.ev+' / '+L.g1.exp,'Storm days that happened / expected')+
      (L.m.n?stat(L.m.ev+' / '+L.m.exp,'Flare days that happened / expected'):'')+'</div>';
    if(L.g1.n>=30) h+='<p class="se-fine">Live skill against the long-run average: storms '+pp(1-L.g1.br/L.g1.cl)+(L.m.n>=30?', flares '+pp(1-L.m.br/L.m.cl):'')+'.</p>';
    else h+='<p class="se-fine">Only '+L.kp.n+' live day'+(L.kp.n>1?'s':'')+' scored so far. That is too few to judge; earlier days in the charts are test forecasts.</p>';
  } else h+='<p class="se-fine" style="font-size:14px;margin-bottom:8px">Live scoring started '+md(L.since)+', and the first score arrives after that day ends. These charts begin with the last '+J.hist.length+' days of test forecasts, made by a model that had only seen earlier years.</p>';
  var H=J.hist.filter(function(r){return r.okp!=null;});
  var mx=Math.max(6,Math.ceil(Math.max.apply(null,H.map(function(r){return Math.max(r.okp,r.nkp||0);}))));
  h+=chart(H,[{k:'nkp',c:'#6e7b88',w:1.5,dash:1},{k:'okp',c:'#58a6ff'},{k:'kp',c:'#e3b341',w:2.5}],mx,{label:'Forecast and observed peak Kp',ticks:[0,2,4,6],fmt:String,thr:4.67});
  h+='<p class="fc-leg"><i style="background:#e3b341"></i>Our peak Kp forecast<i style="background:#58a6ff"></i>What happened<i style="background:#6e7b88"></i>NOAA forecast</p>';
  h+=chart(H,[{k:'m',c:'#e3b341',w:2.5}],1,{label:'Forecast chance of an M-class flare and days one happened',ticks:[0,.5,1],fmt:function(v){return v*100+'%';}},'om');
  h+='<p class="fc-leg"><i style="background:#e3b341"></i>Our flare chance<i style="background:#ff7b72;height:8px;width:8px;border-radius:50%"></i>An M-class or stronger flare happened. Dates are UTC days.</p>';
  h+=table(['Day (UTC)','Kp forecast','Actual','Storm chance','Flare chance','Flare?'],H.slice(-7).reverse().map(function(r){return [md(r.d)+(r.bt?' <span style="color:#9aa7b4">(test)</span>':''),f1(r.kp),f1(r.okp),pct(r.g1),pct(r.m),r.om==null?'–':r.om?'Yes':'No'];}));
  var g=B.g1[0],k=B.kp[0],m=B.m;
  h+='<div class="fc-stats">'+stat(k.mae.toFixed(2)+' vs '+k.noaa.toFixed(2),'Kp points missed, ours vs NOAA\'s, over '+k.n.toLocaleString('en-US')+' test days since late 2022')+
    stat(pp(g.bss),'Storm-chance skill over long-run odds (NOAA '+pp(g.bss_noaa)+')')+
    stat(pp(m.bss),'Flare-chance skill over long-run odds (NOAA '+pp(m.bss_noaa)+')')+'</div>';
  root.innerHTML=h;

  var t='<p class="se-fine" style="margin-top:10px"><b>Storm skill</b> on days with an archived NOAA forecast (Nov 2022 – Dec 2026). Skill is the Brier skill score: 0% is no better than always quoting the long-run rate. AUC 0.5 is a coin flip, 1.0 is perfect.</p>';
  t+=table(['Ahead','Ours','Persistence','NOAA','AUC ours / NOAA','Kp miss ours / NOAA / persist.'],B.g1.map(function(r,i){var q=B.kp[i];return [(i+1)+(i?' days':' day'),pp(r.bss),pp(r.bss_pers),pp(r.bss_noaa),r.auc.toFixed(2)+' / '+r.auc_noaa.toFixed(2),q.mae.toFixed(2)+' / '+q.noaa.toFixed(2)+' / '+q.pers.toFixed(2)];}));
  t+='<p class="se-fine">Persistence assumes conditions stay as they are, converted to a probability. Compared with a recalibrated reading of the same NOAA outlook our blend uses, combining the two cuts one-day error by '+Math.round(g.vs_recal*100)+'%. Our model without NOAA input scores '+pp(g.bss_base)+'.</p>';
  var x=B.x,a=B.aur[0];
  t+='<p class="se-fine" style="margin-top:10px"><b>Flares (2016–2026) and aurora (2018–2026)</b>, one day ahead.</p>';
  t+=table(['','Events','Ours','Persistence','NOAA','AUC ours / NOAA'],[['M-class+',m.events,pp(m.bss),pp(m.bss_pers),pp(m.bss_noaa),m.auc.toFixed(2)+' / '+m.auc_noaa.toFixed(2)],['X-class',x.events,pp(x.bss),pp(x.bss_pers),pp(x.bss_noaa),x.auc.toFixed(2)+' / '+x.auc_noaa.toFixed(2)],['Aurora-level night',a.events,pp(a.bss),pp(a.bss_pers),'–',a.auc.toFixed(2)+' / –']]);
  function cal(r){return r.rel.map(function(c){return pct(c[0])+' → '+pct(c[1]);}).join(' · ');}
  t+='<p class="se-fine" style="margin-top:10px"><b>Do the odds hold up?</b> Forecast chance → how often it happened.<br>Storms, 1 day: '+cal(g)+'<br>Flares: '+cal(m)+'<br>Aurora: '+cal(a)+'</p>';
  document.getElementById('fc-tables').innerHTML=t;
}
fetch('data/forecast.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.json();}).then(render).catch(function(e){console.error(e);root.innerHTML='<p class="se-fine">The forecast could not be loaded right now.</p>';});
})();
