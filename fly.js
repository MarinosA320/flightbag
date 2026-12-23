/* In-flight tools in the style of the big EFB apps: nav data bar and Direct-To, nearest aerodromes, glide ring,
   terrain profile, airspace and flight-category layers, GPS track log with GPX export, scratchpad.
   Situational awareness only: not certified, not a source of navigation or terrain clearance. */
(function(){
'use strict';
const E=window.EFB;if(!E||!window.L)return;
const $=id=>document.getElementById(id),S=E.S,esc=E.esc,num=E.num;
const view=$('v-map');if(!view)return;
const rad=d=>d*Math.PI/180,norm=d=>((d%360)+360)%360,p3=v=>String(Math.round(norm(v))||360).padStart(3,'0');
const dist=(a,b)=>E.gc(a,b).d,brg=(a,b)=>E.gc(a,b).tc,mag=t=>norm(t-(isFinite(num($('n_var').value))?num($('n_var').value):5));
const hhmm=t=>new Date(t).toISOString().slice(11,16)+'Z';
const dur=m=>isFinite(m)?(m>=60?Math.floor(m/60)+':'+String(Math.round(m%60)%60).padStart(2,'0'):Math.round(m)+' min'):'—';
const opt=Object.assign({asp:false,cat:false,glide:false,ratio:1.4},S.get('flyopt',{}));const save=()=>S.set('flyopt',opt);
let map=null,aspL=null,catL=null,flyL=null,trkL=null;
function attach(){if(map)return true;map=E.map;if(!map)return false;aspL=L.layerGroup();catL=L.layerGroup();flyL=L.layerGroup().addTo(map);trkL=L.layerGroup().addTo(map);layers();return true}

/* ---------- GPS ---------- */
let fix=null,watch=null,wake=null,leg=1,direct=null,ground=null,groundAt=null;
function gpsOn(){if(watch!=null)return true;if(!navigator.geolocation){msg('This device has no location service.');return false}
  watch=navigator.geolocation.watchPosition(p=>{const c=p.coords;
    fix={t:p.timestamp||Date.now(),lat:c.latitude,lon:c.longitude,alt:c.altitude==null?NaN:c.altitude*3.28084,gs:c.speed==null?NaN:c.speed*1.94384,trk:c.heading==null||isNaN(c.heading)?NaN:c.heading,acc:c.accuracy};
    own();record();advance();bar();glide();if(tab==='near')nearest()},
    e=>msg(e.code===1?'Location permission was refused. Allow it in the browser settings.':'No GPS fix yet.'),{enableHighAccuracy:true,maximumAge:1000,timeout:20000});
  if(navigator.wakeLock)navigator.wakeLock.request('screen').then(w=>wake=w).catch(()=>{});
  firstFix=true;
  return true}
let ownM=null,firstFix=true;
function own(){if(!flyL)return;if(ownM)flyL.removeLayer(ownM);ownM=null;if(!fix||$('m_gps').getAttribute('aria-pressed')==='true')return;
  ownM=L.marker([fix.lat,fix.lon],{interactive:false,zIndexOffset:1000,icon:L.divIcon({className:'own-ic',iconSize:[34,34],iconAnchor:[17,17],html:`<svg width="34" height="34" viewBox="0 0 34 34" style="transform:rotate(${isFinite(fix.trk)?fix.trk:0}deg)"><path d="M17 3 L20 14 L31 18 L31 20 L20 19 L19 27 L23 30 L23 31 L17 30 L11 31 L11 30 L15 27 L14 19 L3 20 L3 18 L14 14 Z" fill="#ffd400" stroke="#000" stroke-width="1.2"/></svg>`})}).addTo(flyL);
  if(firstFix){firstFix=false;map.setView([fix.lat,fix.lon],Math.max(map.getZoom(),10))}}
function gpsOff(){if(rec||navOn)return;if(watch!=null){navigator.geolocation.clearWatch(watch);watch=null}fix=null;own();glide();if(wake){wake.release().catch(()=>{});wake=null}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&watch!=null&&navigator.wakeLock)navigator.wakeLock.request('screen').then(w=>wake=w).catch(()=>{})});
const msg=m=>{const el=$('fy_msg');if(el)el.textContent=m};

/* ---------- navigation: active leg or Direct-To ---------- */
let navOn=false;
function target(){if(direct)return direct;const W=E.wpts;if(W.length<2)return null;leg=Math.max(1,Math.min(leg,W.length-1));return {from:W[leg-1],to:W[leg]}}
function advance(){if(!navOn||!fix||direct)return;const t=target();if(!t||leg>=E.wpts.length-1)return;
  const d=dist(fix,t.to),away=isFinite(fix.trk)&&Math.abs(((brg(fix,t.to)-fix.trk+540)%360)-180)>90;
  if(d<0.5||(d<2&&away))leg++}
function xtk(t){const d=dist(t.from,fix)/3440.065;return Math.asin(Math.sin(d)*Math.sin(rad(brg(t.from,fix)-brg(t.from,t.to))))*3440.065}
const bar_=document.createElement('div');bar_.className='fybar';bar_.hidden=true;view.appendChild(bar_);
const cell=(l,v,u)=>`<div><span>${l}</span><b>${v}</b>${u?`<i>${u}</i>`:''}</div>`;
function bar(){flyL&&drawNavLine();if(!navOn){bar_.hidden=true;return}bar_.hidden=false;bar_.style.top=(view.querySelector('.map-top').getBoundingClientRect().bottom-view.getBoundingClientRect().top+6)+'px';const t=target();
  if(!fix){bar_.innerHTML=cell('GPS','…','waiting for fix');return}
  let h='';if(t){const d=dist(fix,t.to),eta=isFinite(fix.gs)&&fix.gs>20?d/fix.gs*60:NaN,x=xtk(t);
    h=cell(direct?'DIRECT':'NEXT',esc(t.to.n))+cell('BRG',p3(mag(brg(fix,t.to))),'°M')+cell('DTK',p3(mag(brg(t.from,t.to))),'°M')+cell('DIST',d.toFixed(1),'NM')+cell('ETE',dur(eta))+cell('ETA',isFinite(eta)?hhmm(fix.t+eta*60e3):'—')+cell('XTK',Math.abs(x).toFixed(1),Math.abs(x)<0.05?'on track':x>0?'◀ fly left':'fly right ▶')}
  h+=cell('GS',isFinite(fix.gs)?Math.round(fix.gs):'—','kt')+cell('TRK',isFinite(fix.trk)?p3(mag(fix.trk)):'—','°M')+cell('GPS ALT',isFinite(fix.alt)?Math.round(fix.alt):'—','ft');
  if(fix.acc>200)h+=cell('GPS','±'+Math.round(fix.acc),'m, poor');bar_.innerHTML=h}
function drawNavLine(){flyL.eachLayer(l=>{if(l._nav)flyL.removeLayer(l)});const t=navOn&&target();if(!t)return;const l=L.polyline([[t.from.lat,t.from.lon],[t.to.lat,t.to.lon]],{color:'#ff00c8',weight:5,dashArray:direct?'10 6':null,interactive:false});l._nav=1;flyL.addLayer(l)}
function directTo(a){if(!gpsOn())return;const go_=()=>{direct={from:{n:'PPOS',lat:fix.lat,lon:fix.lon},to:{n:a.icao||a.n,lat:a.lat,lon:a.lon}};navOn=true;sync();bar();if(map)map.fitBounds(L.latLngBounds([[fix.lat,fix.lon],[a.lat,a.lon]]).pad(.3))};
  if(fix)return go_();msg('Waiting for a GPS fix for Direct-To…');let n=0;const w=setInterval(()=>{if(fix){clearInterval(w);msg('');go_()}else if(++n>60)clearInterval(w)},500)}
function findPoint(q){q=q.trim().toUpperCase();if(!q)return null;const a=E.BY[q];if(a)return a;const w=E.wpts.find(x=>x.n.toUpperCase()===q);if(w)return w;
  const n=E.NAVAIDS.find(x=>x[0]===q);if(n)return {n:n[0],lat:n[4],lon:n[5]};const v=(window.EFB_VFR||[]).find(x=>x[0].toUpperCase()===q);if(v)return {n:v[0],lat:v[1],lon:v[2]};
  const p=(window.EFB_IFR||[]).find(x=>x[0]===q);if(p)return {n:p[0],lat:p[1],lon:p[2]};const o=(window.EFB_OTHER||[]).find(x=>x[0]===q);return o?{n:o[0],lat:o[2],lon:o[3]}:null}

/* ---------- glide ring ---------- */
const height=()=>fix&&isFinite(fix.alt)&&ground!=null?fix.alt-ground:NaN;
const range=()=>{const h=height();return isFinite(h)&&h>0?h/1000*opt.ratio:0};
async function glide(){if(!flyL)return;flyL.eachLayer(l=>{if(l._gl)flyL.removeLayer(l)});if(!opt.glide||!fix)return;
  if(!groundAt||dist(groundAt,fix)>1){groundAt={lat:fix.lat,lon:fix.lon};try{const j=await(await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${fix.lat.toFixed(4)}&longitude=${fix.lon.toFixed(4)}`)).json();ground=j.elevation[0]*3.28084}catch(e){ground=null;groundAt=null}}
  const r=range();if(!r){msg(isFinite(fix.alt)?'Glide ring needs height above the ground.':'This device gives no GPS altitude, so no glide ring.');return}
  const c=L.circle([fix.lat,fix.lon],{radius:r*1852,color:'#1a9e4b',weight:2,fillOpacity:.05,interactive:false});c._gl=1;flyL.addLayer(c);msg(`Glide ${r.toFixed(1)} NM from ${Math.round(height())} ft above ground, still air, ${opt.ratio} NM per 1000 ft.`)}

/* ---------- nearest aerodromes ---------- */
function nearest(){const el=$('fy_near');if(!el)return;const from=fix||(map&&{lat:map.getCenter().lat,lon:map.getCenter().lng});if(!from)return;const r=opt.glide?range():0;
  const L_=E.APTS.map(a=>({a,d:dist(from,a)})).sort((x,y)=>x.d-y.d).slice(0,8);
  el.innerHTML=`<p class="sub">From ${fix?'your GPS position':'the map centre (no GPS fix)'}. Emergency 121.500, squawk 7700.</p>`+L_.map(({a,d})=>{const len=Math.max(0,...(a.rwys||[]).map(x=>x.len_ft||0));const f=['TWR','AFIS','INFO','APP'].map(t=>a.freqs.find(q=>q[0]===t)).find(Boolean);
    return `<div class="fyrow"><div><b>${a.icao}</b> ${p3(mag(brg(from,a)))}°M · ${d.toFixed(1)} NM${r&&d<=r?' <span class="pill good">in glide</span>':''}<br><small>${esc((a.rwys||[]).map(x=>x.le+'/'+x.he).join(', '))}${len?' · '+Math.round(len*0.3048)+' m':''} · ${a.elev} ft${f?' · '+esc(f[0])+' '+esc(f[1]):''}</small></div><button type="button" data-dto="${a.icao}">Direct</button></div>`}).join('')}

/* ---------- terrain profile ---------- */
let prof=null;
const move=(p,brgT,nmi)=>({lat:p.lat+nmi/60*Math.cos(rad(brgT)),lon:p.lon+nmi/60*Math.sin(rad(brgT))/Math.cos(rad(p.lat))});
async function profile(){const W=E.wpts,el=$('fy_prof');if(W.length<2){el.innerHTML='<p class="sub">Plan a route first.</p>';return}
  el.innerHTML='<p class="sub">Getting terrain…</p>';const pts=[];let base=0;
  W.slice(1).forEach((b,i)=>{const a=W[i],d=dist(a,b),tc=brg(a,b),n=Math.max(1,Math.ceil(d));
    for(let k=0;k<=n;k++){const f=k/n,c={lat:a.lat+(b.lat-a.lat)*f,lon:a.lon+(b.lon-a.lon)*f};
      for(let o=-5;o<=5;o++){const q=o?move(c,tc+90,o):c;pts.push({lat:q.lat,lon:q.lon,leg:i,s:base+d*f,o,k})}}base+=d});
  if(pts.length>6000){el.innerHTML='<p class="sub">Route too long for a terrain profile. Split it.</p>';return}
  try{for(let i=0;i<pts.length;i+=100){const c=pts.slice(i,i+100);const r=await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${c.map(p=>p.lat.toFixed(4)).join(',')}&longitude=${c.map(p=>p.lon.toFixed(4)).join(',')}`);const j=await r.json();if(!r.ok||!j.elevation)throw new Error(j.reason||'HTTP '+r.status);c.forEach((p,n)=>p.h=Math.max(0,j.elevation[n]*3.28084))}}
  catch(e){el.innerHTML=`<p class="warnbox">Terrain could not be retrieved (${esc(e.message||e)}).</p>`;return}
  const cruise=num(S.get('calt','4500'))||4500,altOf=w=>{const t=String(w.alt||'').toUpperCase(),f=t.match(/^FL\s*(\d+)/);return f?+f[1]*100:(num(t)||cruise)};
  const legs=W.slice(1).map((b,i)=>{const c=pts.filter(p=>p.leg===i),max=Math.max(...c.map(p=>p.h)),min=Math.ceil((max+(max>5000?2000:1000))/100)*100;return {a:W[i],b,max,min,alt:altOf(b),s0:c[0].s,s1:c[c.length-1].s}});
  prof=legs;const total=base,line=[];const seen={};pts.forEach(p=>{const k=p.leg+':'+p.k;if(!seen[k]){seen[k]={s:p.s,c:0,m:0};line.push(seen[k])}if(p.o===0)seen[k].c=p.h;seen[k].m=Math.max(seen[k].m,p.h)});
  const top=Math.ceil(Math.max(...legs.map(l=>Math.max(l.min,l.alt)))/1000+.5)*1000,X=s=>34+s/total*560,Y=h=>190-h/top*180;
  const area=key=>`M${X(0)},${Y(0)} `+line.map(p=>`L${X(p.s).toFixed(1)},${Y(p[key]).toFixed(1)}`).join(' ')+` L${X(total)},${Y(0)} Z`;
  let grid='';for(let h=0;h<=top;h+=top>8000?2000:1000)grid+=`<line x1="34" y1="${Y(h)}" x2="594" y2="${Y(h)}" class="gl"/><text x="30" y="${Y(h)+4}" text-anchor="end">${h/1000}k</text>`;
  el.innerHTML=`<svg viewBox="0 0 600 210" class="fyprof" role="img" aria-label="Terrain profile">${grid}<path d="${area('m')}" class="side"/><path d="${area('c')}" class="ctr"/>
   ${legs.map(l=>`<line x1="${X(l.s0)}" y1="${Y(l.alt)}" x2="${X(l.s1)}" y2="${Y(l.alt)}" class="alt ${l.alt<l.min?'low':''}"/><line x1="${X(l.s1)}" y1="10" x2="${X(l.s1)}" y2="190" class="gl"/><text x="${X(l.s1)-3}" y="204" text-anchor="end">${esc(l.b.n)}</text>`).join('')}</svg>
   <table class="ft"><thead><tr><th>Leg</th><th>Highest within 5 NM</th><th>Suggested min</th><th>Planned</th></tr></thead><tbody>${legs.map(l=>`<tr><td>${esc(l.a.n)} → ${esc(l.b.n)}</td><td>${Math.round(l.max)} ft</td><td><b>${l.min}</b></td><td class="${l.alt<l.min?'badtxt':''}">${l.alt}${l.alt<l.min?' LOW':''}</td></tr>`).join('')}</tbody></table>
   <button type="button" id="fy_msa">Put suggested minimum in the navlog MSA column</button>
   <p class="sub">Dark: under the track. Light: highest within 5 NM. Sampled terrain only, with no masts or other obstacles, and peaks between samples can be higher. Check the VFR chart. Legs near departure and arrival show LOW because climb and descent are not drawn.</p>`}

/* ---------- map layers ---------- */
function catOf(m){if(m.fltCat)return m.fltCat;const s=' '+String(m.rawOb||'').split(/ (?:TEMPO|BECMG|RMK)/)[0]+' ';if(/ CAVOK /.test(s))return 'VFR';
  const v=s.match(/ (\d{4})(?:NDV)? /),vis=v?+v[1]:NaN,c=[...s.matchAll(/ (?:BKN|OVC|VV)(\d{3})/g)].map(x=>+x[1]*100),ceil=c.length?Math.min(...c):1e5;
  if(!isFinite(vis))return '';return vis<1600||ceil<500?'LIFR':vis<5000||ceil<1000?'IFR':vis<=8000||ceil<=3000?'MVFR':'VFR'}
const CAT={VFR:'#1a9e4b',MVFR:'#1f6fd6',IFR:'#d62828',LIFR:'#b5179e'};
async function layers(){if(!map)return;
  aspL.clearLayers();if(opt.asp){(window.EFB_AIRSPACE||[]).forEach(s=>{const u=s.u&&s.u[0];aspL.addLayer(L.polygon(s.p,{color:s.k==='MTMA'?'#8a2be2':'#1f5fc4',weight:2,fillOpacity:.05,interactive:true}).bindTooltip(`<b>${esc(s.n)}</b><br>from ${esc(s.f)}${u?'<br>'+esc(u[0])+' '+esc(u[1]):''}`,{sticky:true}))});aspL.addTo(map)}else map.removeLayer(aspL);
  catL.clearLayers();if(opt.cat){catL.addTo(map);try{const w=await E.getWx(E.APTS.map(a=>a.icao));let n=0;E.APTS.forEach(a=>{const m=w[a.icao]&&w[a.icao].metar;if(!m)return;const c=catOf(m);if(!c)return;n++;
      catL.addLayer(L.circleMarker([a.lat,a.lon],{radius:9,color:'#fff',weight:2,fillColor:CAT[c]||'#666',fillOpacity:1}).bindTooltip(`<b>${a.icao} ${c}</b><br>${esc(m.rawOb)}`))});
      msg(n?`METAR colours for ${n} aerodromes: green VFR, blue marginal, red IFR, magenta low IFR.`:'No current METAR to colour.')}catch(e){msg('METAR unavailable: '+e.message)}}else map.removeLayer(catL)}

/* ---------- track log ---------- */
let rec=S.get('trk_live',null),lastSave=0;
function record(){if(!rec||!fix||fix.acc>150)return;const p=rec.p,l=p[p.length-1];if(l&&fix.t-l[0]<2000)return;
  p.push([fix.t,+fix.lat.toFixed(5),+fix.lon.toFixed(5),isFinite(fix.alt)?Math.round(fix.alt):null,isFinite(fix.gs)?Math.round(fix.gs):null]);
  if(Date.now()-lastSave>10e3){lastSave=Date.now();S.set('trk_live',rec)}if(tab==='trk')tracks()}
function stats(p){let d=0,off=null,on=null;for(let i=1;i<p.length;i++)d+=dist({lat:p[i-1][1],lon:p[i-1][2]},{lat:p[i][1],lon:p[i][2]});
  p.forEach(x=>{if(x[4]>45){if(off==null)off=x[0];on=x[0]}});return {d,min:p.length>1?(p[p.length-1][0]-p[0][0])/60e3:0,off,on,alt:Math.max(0,...p.map(x=>x[3]||0))}}
const list=()=>S.get('tracks',[]);
const desc=p=>{const s=stats(p);return `${dur(s.min)} · ${s.d.toFixed(0)} NM · max ${s.alt} ft${s.off!=null?` · airborne ${hhmm(s.off)}–${hhmm(s.on)} (${dur((s.on-s.off)/60e3)})`:''}`};
function tracks(){const el=$('fy_trk');const L_=list();
  el.innerHTML=`<div class="row"><button type="button" class="primary" id="fy_rec">${rec?'Stop and save':'Record flight'}</button></div>
   ${rec?`<p class="sub">Recording: ${rec.p.length?desc(rec.p):'waiting for GPS'}. Keep this app open with the screen on; a web app cannot record in the background.</p>`:''}
   ${L_.map((t,i)=>`<div class="fyrow"><div><b>${new Date(t.p[0][0]).toISOString().slice(0,10)} ${hhmm(t.p[0][0])}</b> ${esc(t.reg||'')}<br><small>${desc(t.p)}</small></div><span><button type="button" data-show="${i}">Map</button> <button type="button" data-gpx="${i}">GPX</button> <button type="button" data-del="${i}">×</button></span></div>`).join('')||'<p class="sub">No recorded flights yet.</p>'}`}
function toggleRec(){if(rec){const t=rec;rec=null;S.set('trk_live',null);if(t.p.length>1){const L_=list();L_.unshift(t);S.set('tracks',L_.slice(0,30))}else msg('Nothing recorded: no GPS positions.');gpsOff()}
  else{if(!gpsOn())return;rec={reg:(window.PLAN&&PLAN.NL.acft)||'',p:[]};S.set('trk_live',rec)}tracks()}
function gpx(t){const x=`<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="DA40 D Flight Bag" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(t.reg||'Flight')}</name><trkseg>${t.p.map(p=>`<trkpt lat="${p[1]}" lon="${p[2]}">${p[3]!=null?`<ele>${(p[3]/3.28084).toFixed(1)}</ele>`:''}<time>${new Date(p[0]).toISOString()}</time></trkpt>`).join('')}</trkseg></trk></gpx>`;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([x],{type:'application/gpx+xml'}));a.download=`flight-${new Date(t.p[0][0]).toISOString().slice(0,16).replace(/[:T]/g,'-')}.gpx`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}

/* ---------- scratchpad ---------- */
function pad(){const c=$('fy_cv');if(!c.width||c.dataset.on!=='1'){c.width=600;c.height=380;const g=c.getContext('2d'),d=S.get('pad','');if(d){const i=new Image;i.onload=()=>g.drawImage(i,0,0);i.src=d}
  if(c.dataset.on!=='1'){c.dataset.on='1';let last=null;const at=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height]};
    c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);last=at(e)};c.onpointermove=e=>{if(!last)return;const p=at(e),x=c.getContext('2d');x.lineWidth=3;x.lineCap='round';x.strokeStyle='#10203a';x.beginPath();x.moveTo(...last);x.lineTo(...p);x.stroke();last=p};
    c.onpointerup=c.onpointercancel=()=>{last=null;S.set('pad',c.toDataURL())}}}}

/* ---------- panel ---------- */
const btn=document.createElement('button');btn.className='mbtn';btn.id='m_fly';btn.type='button';btn.textContent='Fly';btn.setAttribute('aria-expanded','false');
view.querySelector('.map-btns').appendChild(btn);
const panel=document.createElement('div');panel.className='sheet wxpanel fypanel';panel.hidden=true;
const TABS=[['nav','Nav'],['near','Nearest'],['prof','Profile'],['trk','Tracks'],['pad','Pad']];let tab='nav';
const chk=(k,l)=>`<label class="sw"><input type="checkbox" data-k="${k}"${opt[k]?' checked':''}> ${l}</label>`;
panel.innerHTML=`<div class="wxrow wxhead"><div class="seg">${TABS.map(([k,l])=>`<button type="button" data-tab="${k}">${l}</button>`).join('')}</div><button type="button" id="fy_close" aria-label="Close">×</button></div>
 <div data-pane="nav"><div class="wxrow"><button type="button" class="primary" id="fy_start">Start navigation</button><button type="button" id="fy_prev" aria-label="Previous leg">◀ Leg</button><button type="button" id="fy_next" aria-label="Next leg">Leg ▶</button></div>
   <div class="wxrow"><label>Direct to<input id="fy_dto" placeholder="ICAO, VOR or point" autocomplete="off"></label><button type="button" id="fy_dgo">Go</button></div>
   <div class="wxchecks">${chk('asp','Airspace')}${chk('cat','METAR colours')}${chk('glide','Glide ring')}</div>
   <label>Glide NM per 1000 ft (set from your AFM)<input id="fy_ratio" inputmode="decimal" value="${opt.ratio}"></label></div>
 <div data-pane="near"><div id="fy_near"></div></div>
 <div data-pane="prof"><div id="fy_prof"></div></div>
 <div data-pane="trk"><div id="fy_trk"></div></div>
 <div data-pane="pad"><canvas id="fy_cv" class="fypad"></canvas><button type="button" id="fy_wipe">Clear pad</button></div>
 <p class="sub" id="fy_msg"></p>`;
view.appendChild(panel);L.DomEvent.disableClickPropagation(panel);L.DomEvent.disableScrollPropagation(panel);
function show(k){tab=k;panel.querySelectorAll('[data-pane]').forEach(p=>p.hidden=p.dataset.pane!==k);panel.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab===k));
  msg('');if(k==='near')nearest();if(k==='prof'&&!prof)profile();if(k==='prof'&&prof&&prof.length!==E.wpts.length-1)profile();if(k==='trk')tracks();if(k==='pad')pad()}
function sync(){$('fy_start').textContent=navOn?'Stop navigation':'Start navigation'}
function open(on){if(on){const w=$('wx_close');if(w&&!$('wx_panel').hidden)w.click();$('m_layerpanel').hidden=true}panel.hidden=!on;btn.setAttribute('aria-expanded',on);if(attach()&&on){prof=null;show(tab)}}
btn.onclick=()=>open(panel.hidden);
$('m_wx')&&$('m_wx').addEventListener('click',()=>open(false));
panel.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.tab)return show(b.dataset.tab);
  if(b.id==='fy_close')return open(false);
  if(b.id==='fy_start'){if(navOn){navOn=false;direct=null;bar();gpsOff()}else{if(E.wpts.length<2){msg('Plan a route first, or use Direct to.');return}if(!gpsOn())return;navOn=true;leg=1;bar()}sync();return}
  if(b.id==='fy_prev'||b.id==='fy_next'){direct=null;leg+=b.id==='fy_next'?1:-1;bar();const t=target();msg(t?`Leg ${t.from.n} → ${t.to.n}`:'No route.');return}
  if(b.id==='fy_dgo'){const p=findPoint($('fy_dto').value);if(p)directTo(p);else msg('Point not found.');return}
  if(b.dataset.dto){directTo(E.BY[b.dataset.dto]);return}
  if(b.id==='fy_rec')return toggleRec();
  if(b.dataset.show!=null){const t=list()[+b.dataset.show];trkL.clearLayers();const l=L.polyline(t.p.map(p=>[p[1],p[2]]),{color:'#ff8c00',weight:4});trkL.addLayer(l);map.fitBounds(l.getBounds().pad(.2));return}
  if(b.dataset.gpx!=null)return gpx(list()[+b.dataset.gpx]);
  if(b.dataset.del!=null){if(b.textContent!=='Delete?'){b.textContent='Delete?';setTimeout(()=>b.textContent='×',3000);return}const L_=list();L_.splice(+b.dataset.del,1);S.set('tracks',L_);trkL.clearLayers();tracks();return}
  if(b.id==='fy_wipe'){const c=$('fy_cv');c.getContext('2d').clearRect(0,0,c.width,c.height);S.set('pad','')}
  if(b.id==='fy_msa'&&prof){prof.forEach(l=>{l.b.msa=String(l.min)});E.saveRoute();E.calcNav();msg('MSA column filled on the navlog. Check each value against the chart.')}});
panel.addEventListener('change',e=>{const t=e.target;
  if(t.dataset.k){opt[t.dataset.k]=t.checked;save();if(t.dataset.k==='glide'){if(t.checked){if(gpsOn())glide()}else{glide();msg('')}}else layers()}
  if(t.id==='fy_ratio'){const v=num(t.value);if(v>0&&v<3){opt.ratio=v;save();glide()}else t.value=opt.ratio}});
if(rec){/* a recording interrupted by a reload carries on when the map opens */const resume=()=>{if(location.hash==='#map'&&watch==null&&E.map){attach();gpsOn()}};window.addEventListener('hashchange',resume);setTimeout(resume,1500)}
})();
