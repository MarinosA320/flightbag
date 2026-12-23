/* Map weather (Open-Meteo model forecast: wind, jet stream, pressure, precipitation), live ADS-B traffic
   and a plane that flies the planned route. ETD here sets the forecast time only, not the navlog. */
(function(){
'use strict';
const E=window.EFB,P=window.PLAN;if(!E||!P)return;
const $=id=>document.getElementById(id),S=E.S,esc=E.esc;
const rad=d=>d*Math.PI/180,norm=d=>((d%360)+360)%360,p3=v=>String(Math.round(norm(v))||360).padStart(3,'0');
const view=$('v-map');if(!view||!window.L)return;

/* ---------- grid ---------- */
const LAT0=30,LON0=14,STEP=1.25,NY=13,NX=17; // 30–45 N, 14–34 E
const LEVELS=[['10m','Surface'],['925','2 500 ft'],['850','5 000 ft'],['700','10 000 ft'],['500','FL180'],['250','FL340']];
let fc=null,loading=null;
const opt=Object.assign({wind:true,jet:false,isob:false,rain:false,traffic:false,level:'850'},S.get('wxmap',{}));
const save=()=>S.set('wxmap',opt);
async function load(force){
  if(!force&&fc&&Date.now()-fc.at<3600e3)return fc;if(loading)return loading;
  const lat=[],lon=[];for(let y=0;y<NY;y++)for(let x=0;x<NX;x++){lat.push(LAT0+y*STEP);lon.push(LON0+x*STEP)}
  const v=['pressure_msl','precipitation'];LEVELS.forEach(([k])=>{const s=k==='10m'?'10m':k+'hPa';v.push('wind_speed_'+s,'wind_direction_'+s)});
  const url=`https://api.open-meteo.com/v1/forecast?latitude=${lat.join(',')}&longitude=${lon.join(',')}&hourly=${v.join(',')}&wind_speed_unit=kn&timezone=GMT&forecast_days=4`;
  loading=fetch(url,{cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok||j.error)throw new Error(j.reason||'HTTP '+r.status);
    fc={at:Date.now(),times:j[0].hourly.time.map(s=>Date.parse(s+'Z')),p:j.map(o=>o.hourly)};return fc}).finally(()=>{loading=null});
  return loading}

/* ---------- time: ETD (UTC) plus an offset ---------- */
function etd(){const NL=P.NL,m=String(NL.etd||'').match(/^(\d{1,2}):?(\d{2})$/);const d=NL.etdDate||E.todayISO();
  const t=m?Date.parse(`${d}T${m[1].padStart(2,'0')}:${m[2]}:00Z`):NaN;return isFinite(t)?t:NaN}
const base=()=>{const t=etd();return isFinite(t)?t:Date.now()};
let offMin=0; // minutes after ETD shown on the map
const shown=()=>base()+offMin*60e3;
const tIndex=()=>{let k=0,bd=Infinity;fc.times.forEach((t,i)=>{const d=Math.abs(t-shown());if(d<bd){bd=d;k=i}});return bd>5400e3?-1:k};

/* field values at the chosen hour, then bilinear interpolation */
function field(k,name){return fc.p.map(h=>h[name]?h[name][k]:null)}
function uvField(k,lev){const s=lev==='10m'?'10m':lev+'hPa',sp=field(k,'wind_speed_'+s),di=field(k,'wind_direction_'+s);
  return {u:sp.map((v,i)=>-v*Math.sin(rad(di[i]))),v:sp.map((v,i)=>-v*Math.cos(rad(di[i])))}}
function bil(f,lat,lon){const x=(lon-LON0)/STEP,y=(lat-LAT0)/STEP;if(x<0||y<0||x>NX-1||y>NY-1)return NaN;
  const i=Math.min(Math.floor(x),NX-2),j=Math.min(Math.floor(y),NY-2),a=x-i,b=y-j,g=(q,r)=>f[r*NX+q];
  return g(i,j)*(1-a)*(1-b)+g(i+1,j)*a*(1-b)+g(i,j+1)*(1-a)*b+g(i+1,j+1)*a*b}
function windAt(f,lat,lon){const u=bil(f.u,lat,lon),v=bil(f.v,lat,lon);return isFinite(u)&&isFinite(v)?{s:Math.hypot(u,v),d:norm(Math.atan2(-u,-v)*180/Math.PI)}:null}

/* ---------- drawing ---------- */
let map=null,cv=null,planeL=null,trafL=null;
function attach(){
  if(map)return true;map=E.map;if(!map)return false;
  map.createPane('wx');map.getPane('wx').style.zIndex=350;map.getPane('wx').style.pointerEvents='none';
  cv=document.createElement('canvas');cv.className='wxcv leaflet-zoom-hide';map.getPane('wx').appendChild(cv);
  planeL=L.layerGroup().addTo(map);trafL=L.layerGroup().addTo(map);
  map.on('moveend zoomend resize viewreset',draw);return true}
const RAIN=[[10,'rgba(214,40,40,.70)'],[4,'rgba(247,127,0,.65)'],[1.5,'rgba(36,87,214,.55)'],[0.4,'rgba(58,134,255,.45)'],[0.1,'rgba(120,180,255,.35)']];
const JET=[[140,'rgba(120,0,110,.62)'],[110,'rgba(190,30,130,.55)'],[90,'rgba(230,80,150,.45)'],[70,'rgba(245,140,185,.38)'],[60,'rgba(250,190,215,.32)']];
function shade(g,w,h,val,scale){const C=8;for(let y=0;y<h;y+=C)for(let x=0;x<w;x+=C){const ll=map.containerPointToLatLng([x+C/2,y+C/2]);const v=val(ll.lat,ll.lng);
  const c=scale.find(s=>v>=s[0]);if(c){g.fillStyle=c[1];g.fillRect(x,y,C,C)}}}
function barb(g,x,y,dir,spd){g.save();g.translate(x,y);
  if(spd<2.5){g.beginPath();g.arc(0,0,5,0,7);g.stroke();g.restore();return}
  g.rotate(rad(dir));g.beginPath();g.moveTo(0,0);g.lineTo(0,-24);g.stroke();g.beginPath();g.arc(0,0,2.2,0,7);g.fill();
  let n=Math.round(spd/5)*5,p=-24;
  while(n>=50){g.beginPath();g.moveTo(0,p);g.lineTo(10,p+2);g.lineTo(0,p+6);g.closePath();g.fill();p+=8;n-=50}
  while(n>=10){g.beginPath();g.moveTo(0,p);g.lineTo(10,p-4);g.stroke();p+=4;n-=10}
  if(n>=5){if(p===-24)p+=4;g.beginPath();g.moveTo(0,p);g.lineTo(5,p-2);g.stroke()}
  g.restore()}
function halo(g,txt,x,y,col){g.lineWidth=3;g.strokeStyle='rgba(255,255,255,.9)';g.strokeText(txt,x,y);g.fillStyle=col;g.fillText(txt,x,y)}
function isobars(g,f){ // marching squares on a 4x refined grid, 4 hPa (2 hPa when zoomed in)
  const R=4,nx=(NX-1)*R+1,ny=(NY-1)*R+1,z=[];for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)z.push(bil(f,LAT0+j*STEP/R,LON0+i*STEP/R));
  const step=map.getZoom()>=7?2:4,min=Math.min(...z),max=Math.max(...z),pt=(i,j)=>map.latLngToContainerPoint([LAT0+j*STEP/R,LON0+i*STEP/R]),size=map.getSize();
  g.font='600 11px sans-serif';g.textAlign='center';g.textBaseline='middle';
  for(let lv=Math.ceil(min/step)*step;lv<=max;lv+=step){const segs=[];
    for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const c=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]],val=c.map(([a,b])=>z[b*nx+a]),cut=[];
      for(let e=0;e<4;e++){const a=val[e],b=val[(e+1)%4];if((a<lv)!==(b<lv)){const t=(lv-a)/(b-a),p=c[e],q=c[(e+1)%4];cut.push(pt(p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t))}}
      for(let k=0;k+1<cut.length;k+=2)segs.push([cut[k],cut[k+1]])}
    g.strokeStyle='rgba(30,30,40,.75)';g.lineWidth=1.4;g.beginPath();segs.forEach(([a,b])=>{g.moveTo(a.x,a.y);g.lineTo(b.x,b.y)});g.stroke();
    const seen=[];segs.forEach(([a])=>{if(a.x>20&&a.y>90&&a.x<size.x-20&&a.y<size.y-20&&seen.length<3&&seen.every(s=>Math.hypot(s.x-a.x,s.y-a.y)>260)){seen.push(a);halo(g,String(lv),a.x,a.y,'#111')}})}
  /* highs and lows inside the grid */
  g.font='800 20px sans-serif';for(let j=1;j<NY-1;j++)for(let i=1;i<NX-1;i++){const v=f[j*NX+i];let hi=true,lo=true;
    for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){if(!a&&!b)continue;const w=f[(j+b)*NX+i+a];if(w>=v)hi=false;if(w<=v)lo=false}
    if(hi||lo){const p=map.latLngToContainerPoint([LAT0+j*STEP,LON0+i*STEP]);halo(g,hi?'H':'L',p.x,p.y,hi?'#0b4bb3':'#c01818')}}}
function draw(){
  if(!map||!cv)return;const s=map.getSize();if(!s.x)return;const dpr=window.devicePixelRatio||1;
  cv.width=s.x*dpr;cv.height=s.y*dpr;cv.style.width=s.x+'px';cv.style.height=s.y+'px';
  L.DomUtil.setPosition(cv,map.containerPointToLayerPoint([0,0]));
  const g=cv.getContext('2d');g.scale(dpr,dpr);legend();
  if(!fc||!(opt.wind||opt.jet||opt.isob||opt.rain))return;const k=tIndex();if(k<0)return;
  if(opt.rain){const f=field(k,'precipitation');shade(g,s.x,s.y,(a,b)=>bil(f,a,b),RAIN)}
  if(opt.jet){const f=uvField(k,'250');shade(g,s.x,s.y,(a,b)=>{const u=bil(f.u,a,b),v=bil(f.v,a,b);return Math.hypot(u,v)},JET)}
  if(opt.isob)isobars(g,field(k,'pressure_msl'));
  if(opt.wind){const f=uvField(k,opt.level),sp=s.x<600?64:86;g.font='600 10px sans-serif';g.textAlign='center';g.textBaseline='top';
    for(let y=sp*.9;y<s.y;y+=sp)for(let x=sp/2;x<s.x;x+=sp){const ll=map.containerPointToLatLng([x,y]),w=windAt(f,ll.lat,ll.lng);if(!w)continue;
      g.strokeStyle='rgba(255,255,255,.85)';g.fillStyle='rgba(255,255,255,.85)';g.lineWidth=4;barb(g,x,y,w.d,w.s);
      g.strokeStyle=g.fillStyle='#14213d';g.lineWidth=1.6;barb(g,x,y,w.d,w.s);halo(g,`${p3(w.d)}/${Math.round(w.s)}`,x,y+5,'#14213d')}}
}

/* ---------- plane on the route ---------- */
let playing=null,posMin=0;
function route(){const R=window.ROUTE;if(!R||E.wpts.length<2)return null;const pts=R.plan(),L_=E.legs();
  let t=0;const legs=L_.map((l,i)=>{const d=isFinite(l.ete)?l.ete:0,o={l,t0:t,t1:t+d,a:pts[i],b:pts[i+1]};t+=d;return o});return {legs,total:t}}
function plane(){
  if(!planeL)return;planeL.clearLayers();const R=route(),info=$('wx_pinfo');
  if(!R||!R.total){info.textContent='Plan a route (Plan route) to fly it here.';return}
  posMin=Math.max(0,Math.min(posMin,R.total));$('wx_pos').max=Math.ceil(R.total);$('wx_pos').value=Math.round(posMin);
  const g=R.legs.find(x=>posMin<=x.t1)||R.legs[R.legs.length-1],f=g.t1>g.t0?(posMin-g.t0)/(g.t1-g.t0):1;
  const lat=g.a.lat+(g.b.lat-g.a.lat)*f,lon=g.a.lon+(g.b.lon-g.a.lon)*f;
  planeL.addLayer(L.marker([lat,lon],{interactive:false,zIndexOffset:900,icon:L.divIcon({className:'own-ic',iconSize:[34,34],iconAnchor:[17,17],
    html:`<svg width="34" height="34" viewBox="0 0 34 34" style="transform:rotate(${g.l.tc}deg)"><path d="M17 3 L20 14 L31 18 L31 20 L20 19 L19 27 L23 30 L23 31 L17 30 L11 31 L11 30 L15 27 L14 19 L3 20 L3 18 L14 14 Z" fill="#fff" stroke="#c2127e" stroke-width="2"/></svg>`})}));
  let w='';const k=fc?tIndex():-1;if(k>=0){const alt=g.b.alt,lev=alt<1500?'10m':alt<3800?'925':alt<7500?'850':alt<14000?'700':'500',q=windAt(uvField(k,lev),lat,lon);if(q)w=` · wind ${p3(q.d)}/${Math.round(q.s)}`}
  const clock=isFinite(etd())?new Date(etd()+posMin*60e3).toISOString().slice(11,16)+'Z':'+'+Math.round(posMin)+' min';
  info.textContent=`${clock} · to ${g.b.n} · ${g.b.alt} ft · GS ${isFinite(g.l.gs)?Math.round(g.l.gs):'—'} kt · HDG ${p3(isFinite(g.l.mh)?g.l.mh:g.l.tc)}°${w}`}
function stop(){clearInterval(playing);playing=null;$('wx_play').textContent='Fly route'}
function play(){if(playing){stop();return}const R=route();if(!R){plane();return}if(posMin>=R.total)posMin=0;$('wx_play').textContent='Pause';
  let hour=-1;playing=setInterval(()=>{posMin+=0.5;const h=Math.floor(posMin/60);offMin=posMin;if(h!==hour){hour=h;draw()}plane();stamp();
    if(posMin>=R.total||location.hash.replace('#','')&&location.hash!=='#map')stop()},100)}

/* ---------- live traffic (ADS-B) ---------- */
let timer=null,busy=false;
const relay=()=>String(S.get('relay','')||'').trim().replace(/\/+$/,'');
async function traffic(){
  const msg=$('wx_tmsg');if(!opt.traffic||busy||!map||$('v-map').hidden||document.hidden)return;busy=true;
  try{const c=map.getCenter();const host=relay()||'https://api.adsb.lol';
    const r=await fetch(`${host}/v2/point/${c.lat.toFixed(3)}/${c.lng.toFixed(3)}/250`,{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);
    const j=await r.json(),list=(j.ac||j.aircraft||[]).filter(a=>isFinite(a.lat)&&isFinite(a.lon));
    trafL.clearLayers();list.forEach(a=>{const ft=a.alt_baro==='ground'?'GND':isFinite(a.alt_baro)?Math.round(a.alt_baro/100)*100+' ft':'';
      const nm=String(a.flight||a.r||a.hex||'').trim();
      trafL.addLayer(L.marker([a.lat,a.lon],{icon:L.divIcon({className:'trf',iconSize:[22,22],iconAnchor:[11,11],
        html:`<svg width="22" height="22" viewBox="0 0 34 34" style="transform:rotate(${+a.track||0}deg)"><path d="M17 3 L20 14 L31 18 L31 20 L20 19 L19 27 L23 30 L23 31 L17 30 L11 31 L11 30 L15 27 L14 19 L3 20 L3 18 L14 14 Z" fill="#111" stroke="#fff" stroke-width="2"/></svg><span>${esc(nm)}<br>${esc(ft)}</span>`})})
        .bindTooltip(`<b>${esc(nm)}</b> ${esc(a.t||'')}<br>${esc(ft)} · ${isFinite(a.gs)?Math.round(a.gs)+' kt':''}${a.squawk?' · '+esc(a.squawk):''}`))});
    msg.textContent=`${list.length} aircraft · ${new Date().toISOString().slice(11,19)}Z · adsb.lol. Not for traffic separation.`}
  catch(e){trafL&&trafL.clearLayers();msg.textContent=relay()?`No traffic: the relay did not answer (${e.message}).`:'No traffic: browsers cannot read the free ADS-B feed directly. Add your relay address below (one-time setup, see relay/README in the project).'}
  busy=false}
function trafficToggle(){clearInterval(timer);timer=null;$('wx_relaybox').hidden=!opt.traffic;
  if(opt.traffic){$('wx_tmsg').textContent='Looking for aircraft…';traffic();timer=setInterval(traffic,10000)}else{trafL&&trafL.clearLayers();$('wx_tmsg').textContent=''}}

/* ---------- panel ---------- */
const btn=document.createElement('button');btn.className='mbtn';btn.id='m_wx';btn.type='button';btn.textContent='Weather';btn.setAttribute('aria-expanded','false');
view.querySelector('.map-btns').appendChild(btn);
const panel=document.createElement('div');panel.className='sheet wxpanel';panel.id='wx_panel';panel.hidden=true;
const chk=(k,l)=>`<label class="sw"><input type="checkbox" data-k="${k}"${opt[k]?' checked':''}> ${l}</label>`;
panel.innerHTML=`<div class="wxrow wxhead"><b id="wx_valid"></b><span><button type="button" id="wx_min" aria-label="Show less" aria-expanded="true">▾</button> <button type="button" id="wx_close" aria-label="Close">×</button></span></div>
 <div class="wxchecks">${chk('wind','Wind')}${chk('jet','Jet stream')}${chk('isob','Pressure')}${chk('rain','Precipitation')}${chk('traffic','ADS-B traffic')}</div>
 <div class="wxrow"><label>Wind level<select id="wx_level">${LEVELS.map(([k,l])=>`<option value="${k}"${opt.level===k?' selected':''}>${l}</option>`).join('')}</select></label>
  <label>ETD date<input id="wx_date" type="date"></label><label>ETD UTC<input id="wx_etd" inputmode="numeric" placeholder="HH:MM" maxlength="5"></label></div>
 <label class="wxslide">Forecast time<input id="wx_off" type="range" min="0" max="12" step="1" value="0"></label>
 <div class="wxrow"><button type="button" class="primary" id="wx_play">Fly route</button><input id="wx_pos" type="range" min="0" max="1" step="1" value="0" aria-label="Position along the route"></div>
 <p class="sub" id="wx_pinfo"></p><p class="sub" id="wx_legend"></p><p class="sub" id="wx_tmsg"></p>
 <div id="wx_relaybox" hidden><label>Traffic relay address<input id="wx_relay" placeholder="https://name.workers.dev" autocomplete="off"></label></div>
 <p class="sub">Model forecast from Open-Meteo, not an official chart. Check the HNMS charts in the briefing pack.</p>`;
view.appendChild(panel);L.DomEvent.disableClickPropagation(panel);L.DomEvent.disableScrollPropagation(panel);

function stamp(){const t=new Date(shown()),el=$('wx_valid');if(!el)return;
  el.textContent=fc&&tIndex()<0?'Outside the 4-day forecast':`Forecast for ${t.getUTCDate()}/${t.getUTCMonth()+1} ${t.toISOString().slice(11,16)}Z${isFinite(etd())?'':' (no ETD: now)'}`}
function legend(){const el=$('wx_legend');if(!el)return;el.textContent=[opt.wind?'Barbs: direction °T / speed kt.':'',opt.jet?'Pink to purple: 250 hPa wind 60 / 70 / 90 / 110 / 140 kt and over.':'',opt.isob?'Isobars hPa, H high, L low.':'',opt.rain?'Precipitation mm/h: blue light, orange 4+, red 10+.':''].filter(Boolean).join(' ')}
async function refresh(){stamp();if(opt.wind||opt.jet||opt.isob||opt.rain){try{if(!fc)$('wx_valid').textContent='Loading forecast…';await load();stamp()}catch(e){$('wx_valid').textContent='Forecast unavailable: '+e.message}}draw();plane()}
function open(on){if(on){const f=document.getElementById('fy_close');if(f&&!document.querySelector('.fypanel').hidden)f.click()}panel.hidden=!on;btn.setAttribute('aria-expanded',on);if(!attach())return;
  if(on){$('m_layerpanel').hidden=true;$('wx_date').value=P.NL.etdDate||E.todayISO();$('wx_etd').value=P.NL.etd||'';$('wx_relay').value=relay();refresh();trafficToggle()}
  else{stop();clearInterval(timer);planeL.clearLayers();trafL.clearLayers();const g=cv.getContext('2d');g.clearRect(0,0,cv.width,cv.height)}
  view.classList.toggle('wx-on',on)}
$('wx_min').onclick=()=>{const m=panel.classList.toggle('min'),b=$('wx_min');b.textContent=m?'▴':'▾';b.setAttribute('aria-expanded',!m);b.setAttribute('aria-label',m?'Show more':'Show less')};
btn.onclick=()=>open(panel.hidden);$('wx_close').onclick=()=>open(false);
const origDraw=draw;draw=function(){if(panel.hidden){if(cv)cv.getContext('2d').clearRect(0,0,cv.width,cv.height);return}origDraw()};
panel.addEventListener('change',e=>{const t=e.target;
  if(t.dataset.k){opt[t.dataset.k]=t.checked;save();if(t.dataset.k==='traffic')trafficToggle();else refresh();return}
  if(t.id==='wx_level'){opt.level=t.value;save();refresh()}
  if(t.id==='wx_relay'){S.set('relay',t.value.trim());trafficToggle()}
  if(t.id==='wx_date'){P.NL.etdDate=t.value;E.setNL();refresh()}
  if(t.id==='wx_etd'){const m=t.value.trim().match(/^([01]?\d|2[0-3])[:.]?([0-5]\d)$/);if(t.value.trim()&&!m){t.style.borderColor='var(--bad)';return}t.style.borderColor='';
    P.NL.etd=m?m[1].padStart(2,'0')+':'+m[2]:'';t.value=P.NL.etd;P.NL.etdDate=$('wx_date').value;E.setNL();refresh()}});
$('wx_off').oninput=e=>{stop();offMin=+e.target.value*60;refresh()};
$('wx_pos').oninput=e=>{stop();posMin=+e.target.value;offMin=posMin;stamp();draw();plane()};
$('wx_play').onclick=play;
window.addEventListener('hashchange',()=>{if(location.hash!=='#map')stop()});
window.WXMAP={open,load,draw:()=>draw()};
})();
