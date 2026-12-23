/* Navlog (CEA-OPS-06 layout), DA40 D mass & balance and performance helpers.
   AFM figures transcribed from the school's preflight pack (AFM 5.3.7, 5.3.11, 6.4). Verify against the aircraft's AFM. */
(function(){
'use strict';
const E=window.EFB;if(!E)return;
const {S,esc,num,p3}=E;const $=id=>document.getElementById(id);
const pad2=n=>String(n).padStart(2,'0');
const hm=m=>isFinite(m)?pad2(Math.floor(((m%1440)+1440)%1440/60))+':'+pad2(Math.round(((m%1440)+1440)%1440%60)%60):'';
const parseHM=s=>{const m=String(s||'').trim().match(/^(\d{1,2})[:.]?(\d{2})$/);return m?(+m[1])*60+(+m[2]):NaN};
const rad=d=>d*Math.PI/180;
const nm=(a,b)=>E.gc(a,b).d;

/* ---------- AFM data (DA40 D) ---------- */
const AFM={
  arms:{front:2.30,rear:3.25,bag:3.65,fuel:2.63},       // m aft of datum (AFM 6.4.3)
  density:0.84,                                          // kg/L Jet A-1
  mMin:780,mUtil:980,mMax:1150,                          // kg (diagram 6.4.4)
  aft:2.59,fwd:m=>m<=980?2.40:2.40+(m-980)*(0.06/170),   // linear 2.40 @980 -> 2.46 @1150
  vr:[[850,49],[1000,55],[1150,59]],climb:[[850,54],[1000,60],[1150,66]],vapp:[[850,58],[1000,63],[1150,71]],
  ldgRef:{dist:744,roll:287},                            // ISA, MSL, 1150 kg, flaps LDG
  grassTO:{none:0,short:10,mid:15,long:25},grassLDG:{none:0,short:5,mid:15,long:25}
};
const interp=(t,x)=>{if(x<=t[0][0])return t[0][1];for(let i=1;i<t.length;i++)if(x<=t[i][0]){const [a,b]=[t[i-1],t[i]];return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])}return t[t.length-1][1]};

/* ---------- state ---------- */
let NL=S.get('nl',{});const saveNL=()=>S.set('nl',NL);
let MB=S.get('mb',{front:'',rear:'',bag:'',fuel:'',trip:''});const saveMB=()=>S.set('mb',MB);
let FLEET=S.get('fleet',[]);const saveFleet=()=>S.set('fleet',FLEET);
/* School fleet from "Aircraft Significant Technical Information", Cretan Eagle Aviation, issue 02-10-23 rev. 01 (uncontrolled copy). */
const SCHOOL_FLEET=[
 {reg:'F-GZAR',em:'832',arm:'2.410',cap:'106',bagmax:'30',ff:'19',warn:'With this CG arm, ordinary loadings come out forward of the AFM limit. Confirm the empty mass, moment and datum against the aircraft\'s Mass and Balance Report before relying on it.',fpl:{type:'DA40',wtc:'L',equip:'SDY/S',rules:'VFR or IFR',speed:'N0100',endur:'0630',colour:'WHITE WITH RED STRIPES'},oil:'6.0'},
 {reg:'OE-DQA',em:'837',arm:'2.520',cap:'106',bagmax:'30',ff:'19',fpl:{type:'DA40',wtc:'L',equip:'SDY/S',rules:'VFR or IFR',speed:'N0100',endur:'0630',colour:'WHITE WITH RED STRIPES'},oil:'6.0',warn:'Empty mass and CG marked UPDATE on the school sheet. Confirm against the current Mass and Balance Report.'},
 {reg:'F-GUVX',em:'796',arm:'2.370',cap:'106',bagmax:'30',ff:'19',warn:'With this CG arm, ordinary loadings come out forward of the AFM limit. Confirm the empty mass, moment and datum against the aircraft\'s Mass and Balance Report before relying on it.',fpl:{type:'DA40',wtc:'L',equip:'SY/S',rules:'VFR ONLY',speed:'N0100',endur:'0630',colour:'WHITE WITH RED STRIPES'},oil:'6.0'}];
SCHOOL_FLEET.forEach(s=>{s.emom=(num(s.em)*num(s.arm)).toFixed(2);s.src='School sheet 02-10-23 rev. 01'});
if(!S.get('fleetSeeded',false)){FLEET=[...SCHOOL_FLEET.filter(s=>!FLEET.some(f=>f.reg===s.reg)).map(s=>JSON.parse(JSON.stringify(s))),...FLEET];S.set('fleetSeeded',true);saveFleet()}
if(!NL.acft&&FLEET[0]){NL.acft=FLEET[0].reg}
if(!NL.ff){const a0=FLEET.find(f=>f.reg===NL.acft);if(a0&&a0.ff)NL.ff=a0.ff}
saveNL();
const acft=()=>FLEET.find(f=>f.reg===NL.acft)||FLEET[0]||null;

/* ---------- navlog: replica of the two-page CEA-OPS-06 IFR/VFR sheet, editable on screen and printed as-is ---------- */
/* column widths in the paper form's own units (one half page = 992) */
const LEGW=[127,46,58,50,53,47,66,50,47,49,49,56,46,49,48,49,50,52];
const PER1=15,PER2=10,NALT=8,TAXI_DEF=10,CONT_PCT=5;
const u=v=>(v/22.12).toFixed(3)+'cqw';
function vin(attrs,val,cls){return `<input class="pin ${cls||''}" ${attrs} value="${esc(val==null?'':val)}" autocomplete="off">`}
/* editable cell that shows a computed default until something is typed over it */
function dv(attr,val,def,cls){const own=val!=null&&val!=='';return vin(`${attr} data-d="${esc(def)}"`,own?val:def,(own?'':'def ')+(cls||''))}
const cols=w=>`<colgroup>${w.map(x=>`<col style="width:${(x/w.reduce((a,b)=>a+b,0)*100).toFixed(3)}%">`).join('')}</colgroup>`;
const LEGHEAD=`<tr class="hd"><th class="dg"><span class="f">FROM</span><span class="t">TO</span></th><th>MORA<small>[ft]</small></th><th>ROUTE<br>ALT<small>[ft] / FL</small></th><th>MSA<small>[ft]</small></th><th class="dg"><span class="f">VOR</span><span class="t">RDL</span></th><th>TAS<small>[kt]</small></th><th>W/V<small>[° / kt]</small></th><th>TRACK<small>(T)</small></th><th>DRIFT<small>[°]</small></th><th>HDG<small>(T)</small></th><th>VAR<small>[°E/W]</small></th><th class="hm">HDG<small>(M)</small></th><th>GS<small>[kt]</small></th><th>DIST<small>[nm]</small></th><th>TIME<small>[min]</small></th><th>ETA</th><th>ATA</th><th>FUEL<small>[L]</small></th></tr>`;
const BLANK=`<tr class="lr"><td class="dg"></td><td></td><td></td><td></td><td class="dg"></td><td></td><td><span class="sl">/</span></td><td></td><td></td><td></td><td></td><td class="hm"></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`;
const fuelL=m=>{const ff=num(NL.ff);return ff>0&&isFinite(m)?Math.ceil(m*ff/6-1e-9)/10:NaN}; // litres, rounded up to 0.1
const f1=v=>isFinite(v)?v.toFixed(1):'';
const varVal=()=>{const v=num($('n_var')&&$('n_var').value);return isFinite(v)?v:5};
const cruise=()=>String(S.get('calt','4500')||'');
function vorFor(pt){let best=null,bd=60;(E.NAVAIDS||[]).forEach(n=>{if(!/VOR/.test(n[2]))return;const d=nm({lat:n[4],lon:n[5]},pt);if(d<bd){bd=d;best=n}});
  if(!best)return {id:'',r:''};return {id:best[0],r:bd<1?'':p3(E.gc({lat:best[4],lon:best[5]},pt).tc-varVal())}}
function legRow(x,key){
  if(!x)return BLANK;const {l,b,t,eta}=x;const f=k=>`data-${key}="${k}"`;const v=vorFor(b);const vr=varVal();
  const tas=Math.round(l.tas)||'',wd=isFinite(l.wd)?p3(l.wd):'',ws=isFinite(l.ws)?Math.round(l.ws):'';
  return `<tr class="lr" ${key==='f'?`data-i="${l.i}"`:''}><td class="dg"><span class="f">${esc(l.a.n)}</span><span class="t">${esc(b.n)}</span></td>
  <td>${vin(f('mora'),b.mora)}</td><td>${dv(f('alt'),b.alt,cruise())}</td><td>${vin(f('msa'),b.msa)}</td>
  <td class="dg"><span class="f">${dv(f('vor'),b.vor,v.id)}</span><span class="t">${dv(f('rdl'),b.rdl,v.r)}</span></td>
  <td>${dv(f('tas'),b.tas,tas)}</td><td class="wv">${dv(f('wd'),b.wd,wd,'w')}<span class="sl">/</span>${dv(f('ws'),b.ws,ws,'w')}</td>
  <td>${p3(l.tc)}</td><td>${isFinite(l.wca)?(Math.round(l.wca)>0?'+':'')+Math.round(l.wca):''}</td><td>${isFinite(l.th)?p3(l.th):''}</td><td>${Math.abs(vr)+(vr>=0?'E':'W')}</td>
  <td class="hm">${isFinite(l.mh)?p3(l.mh):''}</td><td>${isFinite(l.gs)?Math.round(l.gs):''}</td><td>${l.d.toFixed(1)}</td><td>${isFinite(t)?t:''}</td>
  <td>${hm(eta)}</td><td>${vin(f('ata'),b.ata,'ata')}</td><td>${f1(x.fuel)}</td></tr>`}
function legTable(list,n,key,total){
  const rows=[];for(let i=0;i<n;i++)rows.push(legRow(list[i],key));
  let tot='';if(total)tot=`<tr class="tot"><th colspan="13">TOTAL</th><td>${total.n?total.d.toFixed(1):''}</td><td>${total.n?total.t:''}</td><td class="sh">${total.n?hm(total.eta):''}</td><td class="sh"></td><td>${total.n&&total.f!=null?f1(total.f):''}</td></tr>`;
  return `<table class="cea-t legs">${cols(LEGW)}${LEGHEAD}${rows.join('')}${tot}</table>`}
const sum=(list,eta)=>({n:list.length,d:list.reduce((s,x)=>s+x.l.d,0),t:list.reduce((s,x)=>s+(x.t||0),0),f:list.some(x=>isFinite(x.fuel))?list.reduce((s,x)=>s+(x.fuel||0),0):null,eta});
function mkRows(list,start){let clock=start;return list.map(l=>{const b=l.b;const t=isFinite(l.ete)?Math.round(l.ete):NaN;const eta=isFinite(clock)&&isFinite(t)?clock+t:NaN;const ata=parseHM(b.ata);clock=isFinite(ata)?ata:eta;return {l,b,t,eta,fuel:fuelL(t)}})}

/* alternate: one direct leg from destination to the alternate aerodrome */
const altId=()=>((NL.altn!=null&&NL.altn!=='')?NL.altn:(($('b_alt')&&$('b_alt').value)||'')).trim().toUpperCase();
function altLeg(){const W=E.wpts,a=E.BY[altId()];if(W.length<2||!a)return [];const from=W[W.length-1];if(from.n===a.icao)return [];
  const o=NL.altleg&&NL.altleg.id===a.icao?NL.altleg:(NL.altleg={id:a.icao});const b={...o,n:a.icao,lat:a.lat,lon:a.lon};
  const {d,tc}=E.gc(from,b);const tas=isFinite(num(b.tas))?num(b.tas):num($('n_tas').value),wd=isFinite(num(b.wd))?num(b.wd):num($('n_wd').value),ws=isFinite(num(b.ws))?num(b.ws):(num($('n_ws').value)||0);
  let wca=NaN,gs=NaN;if(tas>0){const w=isFinite(wd)?wd:0,x=ws*Math.sin(rad(w-tc))/tas;if(Math.abs(x)<1){wca=Math.asin(x)*180/Math.PI;gs=tas*Math.cos(rad(wca))-ws*Math.cos(rad(w-tc))}}
  const th=(tc+wca+360)%360;return [{a:from,b,i:0,d,tc,wca,th,mh:(th-varVal()+360)%360,gs,ete:d/gs*60,tas,wd,ws}]}

/* departure / destination weather, read from the METAR */
const wxMet={};let wxBusy='';
function ends(){const W=E.wpts;const dep=W[0]&&E.BY[W[0].n]?W[0].n:(($('b_dep')&&$('b_dep').value)||'');const dst=W.length>1&&E.BY[W[W.length-1].n]?W[W.length-1].n:(($('b_dst')&&$('b_dst').value)||'');return [dep.toUpperCase(),dst.toUpperCase()]}
async function loadWx(){const ids=[...new Set(ends().filter(i=>/^[A-Z]{4}$/.test(i)))];const key=ids.join();if(!ids.length)return;
  try{const w=await E.getWx(ids);let changed=false;ids.forEach(i=>{const r=w[i]&&w[i].metar&&w[i].metar.rawOb;if(r&&wxMet[i]!==r){wxMet[i]=r;changed=true}});if(changed)renderLog(E.legs())}catch(e){}}
function metar(raw){if(!raw)return {};const s=' '+raw.split(/ (?:RMK|TEMPO|BECMG|NOSIG)/)[0]+' ';const m=r=>{const x=s.match(r);return x?x[1]:''};
  const t=s.match(/ \d{2}(\d{4})Z /),w=s.match(/ (\d{3}|VRB)(\d{2,3})(G\d{2,3})?KT /),cav=/ CAVOK /.test(s);
  const cl=(s.match(/ (?:FEW|SCT|BKN|OVC|VV)\d{3}(?:CB|TCU)?(?= )/g)||[]).map(x=>x.trim()).join(' ')||(cav?'CAVOK':m(/ (NSC|NCD|SKC|CLR) /));
  const tt=s.match(/ (M?\d{2})\/(M?\d{2}) /);
  return {time:t?t[1]+'Z':'',wind:w?`${w[1]}/${w[2]}${w[3]||''}`:'',vis:cav?'CAVOK':m(/ (\d{4}(?:NDV)?) /),cld:cl,tdp:tt?tt[1]+'/'+tt[2]:'',qnh:m(/ Q(\d{4}) /)}}
const WXF=['info','time','rwy','wind','vis','cld','tdp','qnh','tl'];
function wxRow(label,icao,slot){const auto=metar(wxMet[icao]);const k=slot+'.'+icao;const own=(NL.wx&&NL.wx[k])||{};
  return `<tr><th class="l">${label}<small>${esc(icao)}</small></th>${WXF.map(f=>`<td>${dv(`data-a="${k}.${f}"`,own[f],auto[f]||'',f==='cld'||f==='wind'?'sm':'')}</td>`).join('')}</tr>`}

function renderLog(L){
  const box=$('cea');if(!box)return;
  const ff=num(NL.ff),rows=mkRows(L,parseHM(NL.tot));const trip=rows.reduce((s,x)=>s+(x.t||0),0);NL._route=trip;
  const lastEta=rows.length?rows[rows.length-1].eta:NaN;
  const altR=mkRows(altLeg(),lastEta);const altMin=altR.reduce((s,x)=>s+(x.t||0),0);
  const F=NL.fuel=NL.fuel||{},FP=NL.fp=NL.fp||{};
  const defTaxi=String(TAXI_DEF),defCont=trip?String(Math.ceil(trip*CONT_PCT/100)):'';
  const mv=(k,def)=>{const v=num(FP[k]!=null&&FP[k]!==''?FP[k]:def);return isFinite(v)?v:0};
  const M={taxi:mv('taxi',defTaxi),trip,cont:mv('cont',defCont),alt:altMin,res:mv('res','45'),extra:mv('extra','')};
  const Lit={taxi:fuelL(M.taxi),trip:rows.length&&ff>0?rows.reduce((s,x)=>s+(x.fuel||0),0):NaN,cont:fuelL(M.cont),alt:altR.length?fuelL(M.alt):NaN,res:fuelL(M.res),extra:M.extra?fuelL(M.extra):NaN};
  const block=trip?M.taxi+M.trip+M.cont+M.alt+M.res+M.extra:NaN;
  const blockL=trip&&ff>0?Object.values(Lit).reduce((s,v)=>s+(isFinite(v)?v:0),0):NaN;NL._block=blockL;
  const rules=NL.rules||'VFR';
  const d=(NL.date||E.todayISO()).split('-');
  const ac=FLEET.length?`<select class="pin big" id="cea_acft">${FLEET.map(f=>`<option ${f.reg===NL.acft?'selected':''}>${esc(f.reg)}</option>`).join('')}</select>`:vin('data-h="acft"',NL.acft,'big');
  const box1=(v,h)=>`<button type="button" class="rl" data-rules="${v}" aria-pressed="${rules===v}">${rules===v?'☒':'☐'} ${v}</button>`;
  const fm=(k,def)=>dv(`data-m="${k}"`,FP[k],def);
  const dur=(a,b)=>{const x=parseHM(a),y=parseHM(b);return isFinite(x)&&isFinite(y)?hm(y-x):''};
  const [dep,dst]=ends();const aid=altId();
  const sheets=Math.max(1,Math.ceil(rows.length/(PER1+PER2)));
  const logo='<img src="afm/cea-logo.png" alt="Cretan Eagle Aviation Flight Academy">';
  let out='';
  for(let s=0;s<sheets;s++){
    const base=s*(PER1+PER2),p1=rows.slice(base,base+PER1),p2=rows.slice(base+PER1,base+PER1+PER2),all=[...p1,...p2];
    out+=`<div class="nls">
  <div class="half left">
   <div class="ttl">${logo}<h4>IFR / VFR NAVIGATION FLIGHT LOG</h4><b class="code">CEA-OPS-06</b></div>
   <table class="cea-t head">${cols([284,167,192,196,153])}<tr>
     <td><small>PIC</small>${vin('data-h="pic"',NL.pic,'big')}</td><td><small>AIRCRAFT</small>${ac}</td>
     <td><small>FLIGHT RULES</small><div class="rules">${box1('VFR')}${box1('IFR')}</div></td>
     <td><small>DATE</small><div class="dt">${vin('data-h="dd" maxlength="2"',d[2])}<span>/</span>${vin('data-h="mm" maxlength="2"',d[1])}<span>/</span>${vin('data-h="yy" maxlength="4"',d[0],'yy')}</div></td>
     <td><small>T/O TIME</small>${vin('data-h="tot" placeholder="__ : __" maxlength="5"',NL.tot,'big')}</td></tr></table>
   <table class="cea-t fp">${cols([155,119,119,120,119,120,120,120])}
     <tr class="h"><th class="l">FUEL PLANNING</th><th>TAXI</th><th>TRIP</th><th>CONTINGENCY</th><th>ALTERNATE</th><th>FINAL RESERVE</th><th>EXTRA</th><th class="blk">BLOCK</th></tr>
     <tr><th class="l">MIN</th><td>${fm('taxi',defTaxi)}</td><td>${trip||''}</td><td>${fm('cont',defCont)}</td><td>${altR.length?M.alt:''}</td><td>${fm('res','45')}</td><td>${fm('extra','')}</td><td class="bv">${isFinite(block)?block:''}</td></tr>
     <tr><th class="l">LITRES</th><td>${f1(Lit.taxi)}</td><td>${f1(Lit.trip)}</td><td>${f1(Lit.cont)}</td><td>${f1(Lit.alt)}</td><td>${f1(Lit.res)}</td><td>${f1(Lit.extra)}</td><td class="bv">${f1(blockL)}</td></tr></table>
   <table class="cea-t wxt">${cols([150,63,83,84,108,84,170,84,83,83])}
     <tr class="h"><th class="l">WX / ATIS</th><th>INFO</th><th>TIME</th><th>RWY</th><th>WIND</th><th>VIS</th><th>CLOUDS</th><th>T / DP</th><th>QNH</th><th>T/L</th></tr>
     ${wxRow('DEP',dep,'dep')}${wxRow('DEST',dst,'dst')}</table>
   ${legTable(p1,PER1,'f')}
  </div>
  <div class="half right">
   <div class="ttl">${logo}<h4>ROUTE PLANNING — CONTINUED</h4><span class="shno">Sheet <u>${s+1}</u> / <u>${sheets}</u></span></div>
   ${legTable(p2,PER2,'f',{...sum(all,all.length?all[all.length-1].eta:NaN)})}
   <div class="altttl"><b>ALTERNATE PLANNING</b><span>Aerodrome</span>${vin('data-h="altn" maxlength="4" placeholder="ICAO"',aid,'altn')}</div>
   ${legTable(s?[]:altR,NALT,'x',sum(s?[]:altR,altR.length?altR[altR.length-1].eta:NaN))}
   <table class="cea-t times">${cols([135,136,135,135,135,135,181])}
     <tr class="h"><th>BLOCKS OFF</th><th>T/O</th><th>LANDING</th><th>BLOCKS ON</th><th>FLIGHT TIME</th><th>BLOCK TIME</th><th>SIGNATURE</th></tr>
     <tr><td>${vin('data-u="off" maxlength="5"',F.off,'ts')}</td><td>${vin('data-u="to" maxlength="5"',F.to,'ts')}</td><td>${vin('data-u="land" maxlength="5"',F.land,'ts')}</td><td>${vin('data-u="on" maxlength="5"',F.on,'ts')}</td><td>${dur(F.to,F.land)}</td><td>${dur(F.off,F.on)}</td><td></td></tr></table>
  </div></div>`}
  box.innerHTML=out;
  const fs=$('nl_fuelsum');if(fs){const ob=num(MB.fuel);fs.textContent=(ff>0?`Fuel flow ${ff} L/h`:'Set a planning fuel flow to get litres')+(isFinite(blockL)?` · block fuel ${blockL.toFixed(1)} L`:'')+(isFinite(ob)?` · on board (Mass & balance) ${ob} L${ff>0?` = ${Math.floor(ob/ff)}:${pad2(Math.floor(ob/ff*60%60))} endurance`:''}`:'')+(isFinite(ob)&&isFinite(blockL)&&ob<blockL?' · NOT ENOUGH FUEL ON BOARD':'')}
  const key=ends().join();if(key!==wxBusy){wxBusy=key;loadWx()}
}
/* events */
$('cea').addEventListener('change',e=>{const t=e.target;const v=t.value.trim();const typed=t.dataset.d!=null&&v===t.dataset.d?'':v;
  if(t.id==='cea_acft'){NL.acft=v;const f=FLEET.find(x=>x.reg===v);if(f&&f.ff){NL.ff=f.ff;$('nl_ff').value=f.ff}saveNL();E.calcNav();return}
  if(t.dataset.f){const w=E.wpts[+t.closest('tr').dataset.i];if(!w)return;w[t.dataset.f]=typed;E.saveRoute();E.calcNav();return}
  if(t.dataset.x){if(NL.altleg){NL.altleg[t.dataset.x]=typed;saveNL();E.calcNav()}return}
  if(t.dataset.a){const [slot,icao,f]=t.dataset.a.split('.');NL.wx=NL.wx||{};(NL.wx[slot+'.'+icao]=NL.wx[slot+'.'+icao]||{})[f]=typed;saveNL();return}
  if(t.dataset.m){NL.fp[t.dataset.m]=typed;saveNL();E.calcNav();return}
  if(t.dataset.u){NL.fuel[t.dataset.u]=v;saveNL();E.calcNav();return}
  const h=t.dataset.h;if(!h)return;
  if(h==='dd'||h==='mm'||h==='yy'){const q=s=>$('cea').querySelector(`[data-h="${s}"]`).value.padStart(2,'0');NL.date=`${q('yy')}-${q('mm')}-${q('dd')}`;saveNL();return}
  NL[h]=h==='altn'?v.toUpperCase():v;saveNL();if(h==='tot'||h==='altn')E.calcNav()});
$('cea').addEventListener('click',e=>{const b=e.target.closest('[data-rules]');if(!b)return;NL.rules=b.dataset.rules;saveNL();E.calcNav()});
/* tapping an empty ATA / block / T/O box stamps the current UTC time */
$('cea').addEventListener('focusin',e=>{const t=e.target;if((t.classList.contains('ata')||t.classList.contains('ts'))&&!t.value){t.value=new Date().toISOString().slice(11,16);t.dispatchEvent(new Event('change',{bubbles:true}))}});
$('nl_ff').value=NL.ff||'';$('nl_ff').addEventListener('input',e=>{NL.ff=e.target.value;saveNL();E.calcNav()});
$('nl_print').onclick=()=>printSheets(['nav']);
$('nl_clear').onclick=e=>{const b=e.target;if(b.textContent!=='Tap again to clear'){b.textContent='Tap again to clear';setTimeout(()=>b.textContent='New blank log',3000);return}
  NL={ff:NL.ff,pic:NL.pic,acft:NL.acft};saveNL();E.wpts.forEach(w=>{['ata','mora','msa','alt','vor','rdl','tas','wd','ws'].forEach(k=>delete w[k])});E.saveRoute();E.calcNav();b.textContent='New blank log'};

/* ---------- mass & balance ---------- */
function mbCalc(){
  const a=acft();if(!a)return null;const kg=v=>isFinite(num(v))?num(v):0;
  const rows=[['Empty mass',num(a.em),num(a.emom)],['Front seats',kg(MB.front),kg(MB.front)*AFM.arms.front],['Rear seats',kg(MB.rear),kg(MB.rear)*AFM.arms.rear],['Baggage',kg(MB.bag),kg(MB.bag)*AFM.arms.bag]];
  const zf=rows.reduce((s,r)=>[s[0]+r[1],s[1]+r[2]],[0,0]);
  const fuelKg=kg(MB.fuel)*AFM.density,tripKg=kg(MB.trip)*AFM.density;
  const to=[zf[0]+fuelKg,zf[1]+fuelKg*AFM.arms.fuel],ld=[to[0]-tripKg,to[1]-tripKg*AFM.arms.fuel];
  return {a,rows,zf,fuelKg,tripKg,to,ld};
}
function check(m,mom){const cg=mom/m;const errs=[];
  if(m>AFM.mMax+1e-6)errs.push(`over max mass ${AFM.mMax} kg by ${(m-AFM.mMax).toFixed(1)} kg`);
  if(m<AFM.mMin-1e-6)errs.push(`below minimum flight mass ${AFM.mMin} kg`);
  if(cg<AFM.fwd(Math.min(Math.max(m,AFM.mMin),AFM.mMax))-1e-4)errs.push(`CG forward of limit ${AFM.fwd(Math.min(m,AFM.mMax)).toFixed(3)} m`);
  if(cg>AFM.aft+1e-4)errs.push(`CG aft of limit ${AFM.aft} m`);
  return {cg,errs,cat:m<=AFM.mUtil?'Utility & Normal':'Normal'}}
function envelopeSVG(pts){
  const W=520,H=360,P={l:56,r:16,t:16,b:44};const x0=2.38,x1=2.61,y0=750,y1=1180;
  const X=v=>P.l+(v-x0)/(x1-x0)*(W-P.l-P.r),Y=v=>H-P.b-(v-y0)/(y1-y0)*(H-P.t-P.b);
  const env=[[2.40,780],[2.40,980],[2.46,1150],[2.59,1150],[2.59,780]].map(p=>X(p[0])+','+Y(p[1])).join(' ');
  let g='';for(let v=2.40;v<=2.601;v+=0.05)g+=`<line x1="${X(v)}" y1="${Y(y0)}" x2="${X(v)}" y2="${Y(y1)}" class="gr"/><text x="${X(v)}" y="${H-P.b+16}" text-anchor="middle">${v.toFixed(2)}</text>`;
  for(let v=800;v<=1150;v+=50)g+=`<line x1="${X(x0)}" y1="${Y(v)}" x2="${X(x1)}" y2="${Y(v)}" class="gr"/><text x="${P.l-6}" y="${Y(v)+4}" text-anchor="end">${v}</text>`;
  const ok=pts.every(p=>!p.bad);
  const line=pts.filter(p=>isFinite(p.cg)).map(p=>X(p.cg)+','+Y(p.m)).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" class="env" role="img" aria-label="CG envelope">${g}
   <polygon points="${env}" class="envp"/><line x1="${X(2.40)}" y1="${Y(980)}" x2="${X(2.59)}" y2="${Y(980)}" class="u"/>
   <text x="${X(2.525)}" y="${Y(1060)}" text-anchor="middle" class="lbl">Normal</text><text x="${X(2.50)}" y="${Y(880)}" text-anchor="middle" class="lbl">Utility &amp; Normal</text>
   <polyline points="${line}" class="path ${ok?'':'bad'}"/>
   ${pts.map(p=>isFinite(p.cg)?`<circle cx="${X(p.cg)}" cy="${Y(p.m)}" r="6" class="pt ${p.bad?'bad':''}"/><text x="${X(p.cg)+9}" y="${Y(p.m)-8}" class="pl">${p.n}</text>`:'').join('')}
   <text x="${(W+P.l)/2}" y="${H-6}" text-anchor="middle" class="ax">CG position [m aft of datum]</text>
   <text x="14" y="${(H-P.b)/2}" text-anchor="middle" class="ax" transform="rotate(-90 14 ${(H-P.b)/2})">Flight mass [kg]</text></svg>`;
}
function renderMB(){
  const box=$('ac_mb');
  if(!FLEET.length){box.innerHTML=`<div class="card"><span class="pill warn">Add an aircraft first</span><p>Mass and balance needs each aircraft's empty mass and moment from its current Mass and Balance Report. Add them under <b>Fleet</b>.</p><button type="button" class="primary" data-go="fleet">Open Fleet</button></div>`;return}
  const r=mbCalc();const a=r.a;const f=v=>isFinite(v)?v.toFixed(1):'—',f2=v=>isFinite(v)?v.toFixed(2):'—',f3=v=>isFinite(v)?v.toFixed(3):'—';
  const zc=check(r.zf[0],r.zf[1]),tc=check(r.to[0],r.to[1]),lc=check(r.ld[0],r.ld[1]);
  const all=[...tc.errs.map(e=>'Take-off: '+e),...lc.errs.map(e=>'Landing: '+e),...zc.errs.map(e=>'Zero fuel: '+e)];
  const capL=num(a.cap);const overCap=isFinite(capL)&&num(MB.fuel)>capL;const bagMax=num(a.bagmax);const overBag=isFinite(bagMax)&&num(MB.bag)>bagMax;
  if(overCap)all.push(`Fuel ${MB.fuel} L exceeds usable ${capL} L`);if(overBag)all.push(`Baggage exceeds ${bagMax} kg`);
  const tripAuto=NL._route&&num(NL.ff)>0?(NL._route*num(NL.ff)/60).toFixed(1):'';
  const LB=2.20462,INLB=86.796;const lb=v=>isFinite(v)?Math.round(v*LB).toLocaleString('en'):'',il=v=>isFinite(v)?Math.round(v*INLB).toLocaleString('en'):'';
  const k1=v=>isFinite(v)?(Math.round(v*10)/10).toString():'',k2=v=>isFinite(v)?(Math.round(v*100)/100).toString():'';
  const R=r.rows,fm=r.fuelKg*AFM.arms.fuel;const IN=[null,90.6,128.0,143.7];const L0=v=>Math.round(v*LB);const ilb=(kg,arm)=>L0(kg)*arm;
  const mi=[Math.round(R[0][2]*INLB),ilb(R[1][1],90.6),ilb(R[2][1],128.0),ilb(R[3][1],143.7)];const mz=mi.reduce((a,b)=>a+b,0),mf=ilb(r.fuelKg,103.5),mt=mz+mf;const fmt=v=>isFinite(v)?Math.round(v).toLocaleString('en'):'';
  const ok=!all.length;
  const row=(n,label,ex,mine)=>`<tr><td class="lbl"><span class="no">${n}.</span>${label}</td><td>${ex[0]}<i>${ex[1]}</i></td><td>${ex[2]}<i>${ex[3]}</i></td><td class="mine">${mine[0]}<i>${mine[1]}</i></td><td class="mine">${mine[2]}<i>${mine[3]}</i></td></tr>`;
  box.innerHTML=`<div class="card">
    <div class="row between"><h2 style="margin:0">Loading · ${esc(a.reg)}</h2><div class="row"><span class="pill ${ok?'good':'bad'}">${ok?'Within limits':'Out of limits'}</span><button type="button" class="primary" id="mb_print">Print / PDF</button></div></div>
    <div class="fields five" style="margin-top:10px">
     <label>Aircraft<select id="mb_acft">${FLEET.map(x=>`<option ${x.reg===a.reg?'selected':''}>${esc(x.reg)}</option>`).join('')}</select></label>
     <label>Front seats kg<input id="mb_front" inputmode="decimal" value="${esc(MB.front)}"></label>
     <label>Rear seats kg<input id="mb_rear" inputmode="decimal" value="${esc(MB.rear)}"></label>
     <label>Baggage kg<input id="mb_bag" inputmode="decimal" value="${esc(MB.bag)}"></label>
     <label>Usable fuel L<input id="mb_fuel" inputmode="decimal" value="${esc(MB.fuel)}" placeholder="${isFinite(capL)?'max '+capL:''}"></label>
    </div>
    ${a.warn?`<p><span class="pill warn">Check</span> ${esc(a.warn)}</p>`:''}${all.length?`<ul class="errs">${all.map(e=>`<li>${esc(e)}</li>`).join('')}</ul>`:''}
    <div class="row" style="gap:16px;flex-wrap:wrap">
     <label style="max-width:180px">Trip fuel L (landing)<input id="mb_trip" inputmode="decimal" value="${esc(MB.trip)}" placeholder="${tripAuto?'navlog: '+tripAuto:''}"></label>
     ${tripAuto&&!MB.trip?`<button type="button" id="mb_usetrip">Use navlog trip fuel (${tripAuto} L)</button>`:''}
     <span class="sub" style="margin:0">Landing: ${k1(r.ld[0])} kg, CG ${isFinite(lc.cg)?lc.cg.toFixed(3):'—'} m · vR ${Math.round(interp(AFM.vr,r.to[0]))} · initial climb ${Math.round(interp(AFM.climb,r.to[0]))} · approach ${Math.round(interp(AFM.vapp,r.ld[0]))} KIAS</span>
    </div></div>
   <div class="paperwrap"><div class="mbp">
    <div class="mbp-hd"><b>DA 40 D · Mass and Balance</b><span>${esc(a.reg)} · ${esc((NL.date||E.todayISO()).split('-').reverse().join('/'))}${NL.pic?' · '+esc(NL.pic):''}</span></div>
    <div class="mbp-grid">
    <table class="mbt"><colgroup><col style="width:42%"><col style="width:11.5%"><col style="width:14.5%"><col style="width:13%"><col style="width:19%"></colgroup>
     <tr class="h1"><th rowspan="2" class="ttl">CALCULATION OF<br>LOADING CONDITION</th><th colspan="2">DA 40 D<br>(Example)</th><th colspan="2">Your DA 40 D</th></tr>
     <tr class="h2"><th>Mass<br>[kg]<i>[lb]</i></th><th>Moment<br>[kgm]<i>[in.lb]</i></th><th>Mass<br>[kg]<i>[lb]</i></th><th>Moment<br>[kgm]<i>[in.lb]</i></th></tr>
     ${row(1,'Empty mass (from Mass and Balance Report)',['735','1620','1820','158,000'],[k1(R[0][1]),lb(R[0][1]),k2(R[0][2]),fmt(mi[0])])}
     ${row(2,'Front seats<br>Lever arm: 2.30 m <small>(90.6 in)</small>',['150','331','345','29,989'],[k1(R[1][1]),lb(R[1][1]),k2(R[1][2]),fmt(mi[1])])}
     ${row(3,'Rear seats<br>Lever arm: 3.25 m <small>(128.0 in)</small>',['150','331','487.5','42,368'],[k1(R[2][1]),lb(R[2][1]),k2(R[2][2]),fmt(mi[2])])}
     ${row(4,'Baggage<br>Lever arm: 3.65 m <small>(143.7 in)</small>',['0','0','0','0'],[k1(R[3][1]),lb(R[3][1]),k2(R[3][2]),fmt(mi[3])])}
     ${row(5,'Total mass and total moment with empty fuel tanks (Total of 1.-4.)',['1035','2282','2652.5','230,357'],[k1(r.zf[0]),lb(r.zf[0]),k2(r.zf[1]),fmt(mz)])}
     ${row(6,`On-board usable fuel <small>(0.84 kg/liter) (7.01 lb/US gal)</small><br>Lever arm: 2.63 m <small>(103.5 in)</small>${MB.fuel?` <b class="ltr">${esc(MB.fuel)} L</b>`:''}`,['100.8','222','265.10','23,001'],[k1(r.fuelKg),lb(r.fuelKg),k2(fm),fmt(mf)])}
     ${row(7,'Total mass and total moment with full fuel tanks (Total 5. plus 6.)',['1135.8','2504','2917.60','253,357'],[k1(r.to[0]),lb(r.to[0]),k2(r.to[1]),fmt(mt)])}
     <tr><td colspan="5" class="r8"><span class="no">8.</span>The total moments from rows 5 and 7 (${k2(r.zf[1])} and ${k2(r.to[1])} kgm) must be divided by the related total mass (${k1(r.zf[0])} and ${k1(r.to[0])} kg) and then located in Diagram 6.4.4 - PERMISSIBLE CENTER OF GRAVITY RANGE.<br>
      The CG positions are <b>${isFinite(zc.cg)?zc.cg.toFixed(3):'—'} m</b> and <b>${isFinite(tc.cg)?tc.cg.toFixed(3):'—'} m</b> <small>(${isFinite(zc.cg)?(zc.cg*39.3701).toFixed(2):'—'} and ${isFinite(tc.cg)?(tc.cg*39.3701).toFixed(2):'—'} in)</small>${ok?'; masses and CG fall into the permitted area, so this loading condition is <b>allowable</b>.':'; this loading condition is <b class="no-go">NOT allowable</b>.'}</td></tr>
    </table>
    <div class="mbd">${afmDiagram([{m:r.zf[0],cg:zc.cg,n:'5'},{m:r.to[0],cg:tc.cg,n:'7',main:1},{m:r.ld[0],cg:lc.cg,n:'LDG'}])}
     <p>The flight CG position must be within the following limits:</p>
     <p>Most forward flight CG:<br>&nbsp;&nbsp;2.40 m (94.5 in) aft of Datum Plane at 780 to 980 kg (1720 to 2161 lb)<br>&nbsp;&nbsp;2.46 m (96.9 in) aft of Datum Plane at 1150 kg (2535 lb)<br>&nbsp;&nbsp;linear variation between these values</p>
     <p>Most rearward flight CG:<br>&nbsp;&nbsp;2.59 m (102.0 in) aft of Datum Plane</p></div>
    </div></div></div>`;
}
function afmDiagram(pts){
  const W=600,H=440,L=95,Rr=505,T=80,B=375;const x0=2.40,x1=2.60,y0=750,y1=1150;
  const X=v=>L+(v-x0)/(x1-x0)*(Rr-L),Y=v=>B-(v-y0)/(y1-y0)*(B-T);
  let g='';
  for(let v=750;v<=1150;v+=50){g+=`<line x1="${L}" x2="${Rr}" y1="${Y(v)}" y2="${Y(v)}" class="g"/><text x="${L-8}" y="${Y(v)+6}" text-anchor="end" class="n">${v}</text>`}
  for(let v=2.40;v<=2.6001;v+=0.05)g+=`<line x1="${X(v)}" x2="${X(v)}" y1="${B}" y2="${B+6}" class="k"/><text x="${X(v)}" y="${B+26}" text-anchor="middle" class="n">${v.toFixed(2)}</text>`;
  for(let i=94;i<=102;i+=2){const m=i/39.3701;g+=`<line x1="${X(m)}" x2="${X(m)}" y1="${T-22}" y2="${T-28}" class="k"/><text x="${X(m)}" y="${T-32}" text-anchor="middle" class="n">${i}</text>`}
  for(let i=1800;i<=2600;i+=200){const kg=i/2.20462;g+=`<line x1="${Rr+20}" x2="${Rr+26}" y1="${Y(kg)}" y2="${Y(kg)}" class="k"/><text x="${Rr+30}" y="${Y(kg)+6}" class="n">${i}</text>`}
  const env=[[2.40,780],[2.40,980],[2.46,1150],[2.59,1150],[2.59,780]].map(p=>X(p[0])+','+Y(p[1])).join(' ');
  const mk=p=>{if(!isFinite(p.cg)||!isFinite(p.m))return'';const x=X(p.cg),y=Y(p.m);const s=p.main?9:7;
    return `<g class="${p.main?'cgm':'cgo'}"><rect x="${x-s}" y="${y-s}" width="${2*s}" height="${2*s}"/><line x1="${x-s}" y1="${y-s}" x2="${x+s}" y2="${y+s}"/><line x1="${x+s}" y1="${y-s}" x2="${x-s}" y2="${y+s}"/></g><text x="${x+s+3}" y="${y+(p.n==='LDG'?18:4)}" class="pl">${p.n}</text>`};
  return `<svg viewBox="0 0 ${W} ${H}" class="afmd">
   <text x="${(L+Rr)/2}" y="16" text-anchor="middle" class="t">Center of Gravity Position [in]</text>
   <line x1="${L}" x2="${Rr}" y1="${T-22}" y2="${T-22}" class="ax"/>
   <line x1="${Rr+20}" x2="${Rr+20}" y1="${T-22}" y2="${B+4}" class="ax"/>
   <rect x="${L}" y="${T}" width="${Rr-L}" height="${B-T}" class="frame"/>${g}
   <polygon points="${env}" class="env"/><line x1="${X(2.40)}" x2="${X(2.59)}" y1="${Y(980)}" y2="${Y(980)}" class="envl"/>
   <rect x="${X(2.458)}" y="${Y(1146)}" width="${X(2.585)-X(2.458)}" height="20" class="lb"/><text x="${X(2.515)}" y="${Y(1146)+15}" text-anchor="middle" class="s">1150 kg / 2535 lb</text>
   <text x="${X(2.52)}" y="${Y(1080)}" text-anchor="middle" class="s2">Normal</text>
   <rect x="${X(2.45)}" y="${Y(976)}" width="${X(2.58)-X(2.45)}" height="20" class="lb"/><text x="${X(2.515)}" y="${Y(976)+15}" text-anchor="middle" class="s">980 kg / 2161 lb</text>
   <text x="${X(2.50)}" y="${Y(875)}" text-anchor="middle" class="s2">Utility &amp; Normal</text>
   <rect x="${X(2.45)}" y="${Y(776)}" width="${X(2.58)-X(2.45)}" height="20" class="lb"/><text x="${X(2.515)}" y="${Y(776)+15}" text-anchor="middle" class="s">780 kg / 1720 lb</text>
   ${pts.map(mk).join('')}
   <text x="${(L+Rr)/2}" y="${H-14}" text-anchor="middle" class="t">Center of Gravity Position [m]</text>
   <text x="24" y="${(T+B)/2}" text-anchor="middle" class="t" transform="rotate(-90 24 ${(T+B)/2})">Flight Mass [kg]</text>
   <text x="${W-8}" y="${(T+B)/2}" text-anchor="middle" class="t" transform="rotate(-90 ${W-8} ${(T+B)/2})">Flight Mass [lb]</text>
  </svg>`;
}
$('ac_mb').addEventListener('input',e=>{const id=e.target.id;if(!id||!id.startsWith('mb_')||id==='mb_acft')return;MB[id.slice(3)]=e.target.value;saveMB();clearTimeout(renderMB._t);renderMB._t=setTimeout(()=>{const f=document.activeElement&&document.activeElement.id;renderMB();if(f&&$(f)){$(f).focus();const v=$(f).value;try{$(f).setSelectionRange(v.length,v.length)}catch(x){}}},500)});
$('ac_mb').addEventListener('change',e=>{if(e.target.id==='mb_acft'){NL.acft=e.target.value;const f=FLEET.find(x=>x.reg===NL.acft);if(f&&f.ff)NL.ff=f.ff;saveNL();renderMB()}});
$('ac_mb').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='mb_print'){printSheets(['mb']);return}if(b.dataset.go)tab(b.dataset.go);if(b.id==='mb_usetrip'){MB.trip=(NL._route*num(NL.ff)/60).toFixed(1);saveMB();renderMB()}});

/* ---------- fleet ---------- */
function renderFleet(){
  $('ac_fleet').innerHTML=`<div class="card"><h2>Fleet</h2><p class="sub">From the school's Aircraft Significant Technical Information sheet (issue 02-10-23, rev. 01). Empty moment = empty mass × CG arm. Edit any value to match the aircraft's current Mass and Balance Report.</p>
   <div class="tbl"><table><thead><tr><th>Reg</th><th>Basic empty mass kg</th><th>CG arm m</th><th>Moment kgm</th><th>Usable fuel L</th><th>Max baggage kg</th><th>Fuel flow L/h</th><th></th></tr></thead><tbody>
   ${FLEET.map((f,i)=>{const arm=num(f.arm)||num(f.emom)/num(f.em);return `<tr><td><input data-x="reg" data-i="${i}" value="${esc(f.reg)}" style="min-width:90px"></td><td><input data-x="em" data-i="${i}" value="${esc(f.em)}" inputmode="decimal"></td><td><input data-x="arm" data-i="${i}" value="${esc(f.arm||(isFinite(arm)?arm.toFixed(3):''))}" inputmode="decimal"></td><td>${isFinite(num(f.emom))?num(f.emom).toFixed(2):'—'}</td><td><input data-x="cap" data-i="${i}" value="${esc(f.cap||'')}" inputmode="decimal"></td><td><input data-x="bagmax" data-i="${i}" value="${esc(f.bagmax||'')}" inputmode="decimal"></td><td><input data-x="ff" data-i="${i}" value="${esc(f.ff||'')}" inputmode="decimal"></td><td><button type="button" class="x" data-del="${i}" aria-label="Delete aircraft">×</button></td></tr>
     ${f.warn?`<tr><td colspan="8" class="wrap"><span class="pill warn">Check</span> ${esc(f.warn)}</td></tr>`:''}`}).join('')||'<tr><td colspan="8" class="wrap" style="color:var(--muted)">No aircraft yet.</td></tr>'}
   </tbody></table></div>
   <div class="row" style="margin-top:10px"><button type="button" class="primary" id="fl_add">Add aircraft</button><button type="button" id="fl_school">Restore school fleet values</button><button type="button" id="fl_ex">Add AFM example (practice)</button></div></div>
   <div class="card"><h2>Flight plan items</h2><div class="tbl"><table><thead><tr><th>Item 7</th><th>Item 8</th><th>Item 9</th><th>Item 10</th><th>Item 15</th><th>Item 19 E/</th><th>Item 19 A/</th></tr></thead><tbody>
   ${FLEET.filter(f=>f.fpl).map(f=>`<tr><td><b>${esc(f.reg.replace('-',''))}</b></td><td>${esc(f.fpl.rules)}</td><td>${esc(f.fpl.type)}/${esc(f.fpl.wtc)}</td><td>${esc(f.fpl.equip)}</td><td>${esc(f.fpl.speed)}</td><td>${esc(f.fpl.endur)}</td><td class="wrap">${esc(f.fpl.colour)}</td></tr>`).join('')}
   </tbody></table></div><p class="sub">Endurance with full fuel ≈ 6 h 30 min, average consumption ≈ 19 L/h (5.0 USG/h) at 60 % power, Jet A-1, max oil 6.0 L.</p></div>`;
}
$('ac_fleet').addEventListener('change',e=>{const t=e.target;if(t.dataset.x==null)return;const f=FLEET[+t.dataset.i];const k=t.dataset.x;let v=t.value.trim();if(k==='reg')v=v.toUpperCase();f[k]=v;
  if((k==='em'||k==='arm')&&isFinite(num(f.em))&&isFinite(num(f.arm)))f.emom=(num(f.em)*num(f.arm)).toFixed(2);
  if(k==='em'||k==='arm')delete f.warn;saveFleet();renderFleet();if(window.EFB)E.calcNav()});
$('ac_fleet').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.id==='fl_add'){FLEET.push({reg:'',em:'',arm:'',emom:'',cap:'106',bagmax:'30',ff:'19'});saveFleet();renderFleet()}
  if(b.id==='fl_school'){SCHOOL_FLEET.forEach(s=>{const k=FLEET.findIndex(f=>f.reg===s.reg);const c=JSON.parse(JSON.stringify(s));if(k>=0)FLEET[k]=c;else FLEET.push(c)});saveFleet();renderFleet()}
  if(b.id==='fl_ex'){if(!FLEET.some(f=>f.reg==='EXAMPLE')){FLEET.push({reg:'EXAMPLE',em:'735',arm:'2.476',emom:'1820',cap:'',bagmax:''});saveFleet()}renderFleet()}
  if(b.dataset.del!=null){const i=+b.dataset.del;if(b.textContent!=='Delete?'){b.textContent='Delete?';setTimeout(()=>{if(b.isConnected)b.textContent='×'},3000);return}FLEET.splice(i,1);saveFleet();renderFleet()}});

/* ---------- performance (computed from digitised AFM charts) ---------- */
let PF=S.get('pf2',{});const savePF=()=>S.set('pf2',PF);
const PE=window.PerfEngine&&window.EFB_PERF?window.PerfEngine(window.EFB_PERF):null;
const DECL=window.EFB_DECLARED||{};
const GRASS={none:'Paved',short:'Grass ≤ 5 cm',mid:'Grass 5–10 cm',long:'Grass > 10 cm'};
function rwyList(icao){const a=E.BY[icao];const d=DECL[icao]||[];const oa=[];
  (a&&a.rwys||[]).forEach(x=>{const h=x.hdg!=null?x.hdg:num(x.le)*10+5;oa.push({id:x.le,h});if(x.he)oa.push({id:x.he,h:(h+180)%360})});
  const L=(d.length?d:oa.map(o=>({rwy:o.id}))).map(r=>{const m=oa.find(o=>o.id===r.rwy);const n=num(String(r.rwy).replace(/[LRC]/,''));
    return Object.assign({},r,{id:r.rwy,h:m?m.h:(n*10+5)%360,approx:!m})});
  return L}
function side(k){const W=E.wpts;const def=k==='dep'?(W[0]&&E.BY[W[0].n]?W[0].n:'LGIR'):(W.length>1&&E.BY[W[W.length-1].n]?W[W.length-1].n:(W[0]&&E.BY[W[0].n]?W[0].n:'LGIR'));
  const s=PF[k]=PF[k]||{};if(!s.apt||!E.BY[s.apt])s.apt=def;const rl=rwyList(s.apt);const wd0=num(s.wd),ws0=num(s.ws)||0;
  let rw=s.rwyUser?rl.find(r=>r.id===s.rwy):null;
  if(!rw){rw=rl.slice().sort((p,q)=>isFinite(wd0)?Math.cos(rad(wd0-q.h))-Math.cos(rad(wd0-p.h)):0)[0]||{id:'',h:0}}
  s.rwy=rw.id;
  const a=E.BY[s.apt];const qnh=num(s.qnh),oat=num(s.oat),wd=num(s.wd),ws=num(s.ws)||0;
  const pa=isFinite(qnh)?a.elev+(1013.25-qnh)*27:a.elev,isa=15-2*pa/1000,T=isFinite(oat)?oat:isa,da=pa+120*(T-isa);
  const hw=isFinite(wd)?ws*Math.cos(rad(wd-rw.h)):0,xw=isFinite(wd)?ws*Math.sin(rad(wd-rw.h)):0;
  const gust=num(s.wg);const hwF=hw>=0?hw*0.5:hw*1.5; /* conservative factoring: 50 % headwind, 150 % tailwind */
  return {s,a,rl,rw,pa,T,isa,da,hw,xw,hwUsed:PF.factorWind!=='off'?hwF:hw,qnhSet:isFinite(qnh),oatSet:isFinite(oat)}}
function calcPerf(){
  if(!PE)return null;const r=FLEET.length?mbCalc():null;const tom=r?Math.max(r.to[0],0):1150,ldm=r?r.ld[0]:1150;
  const D=side('dep'),A=side('arr');const sf=num(PF.sf)||1;
  const g=k=>PF[k]||'none';
  const to50=PE.dist('to50',D.pa,D.T,tom,D.hwUsed),tor=PE.dist('toroll',D.pa,D.T,tom,D.hwUsed);
  const flaps=PF.flaps==='up'?'up':'ldg';
  const l50=PE.dist(flaps==='up'?'ldg50up':'ldg50',A.pa,A.T,ldm,A.hwUsed),lr=PE.dist(flaps==='up'?'ldgrollup':'ldgroll',A.pa,A.T,ldm,A.hwUsed);
  const grT=AFM.grassTO[g('dep_sfc')]/100,grL=AFM.grassLDG[g('arr_sfc')]/100;
  const slT=Math.max(0,num(D.s.slope)||0)*0.05,slL=Math.max(0,-(num(A.s.slope)||0))*0.05;
  const torC=tor.v*(1+grT),to50C=(to50.v+tor.v*grT)*(1+slT),lrC=lr.v*(1+grL),l50C=(l50.v+lr.v*grL)*(1+slL);
  const climbTO=PE.climb('climbTO',D.pa,D.T,tom);
  const cpa=num(PF.cpa)||4000,coat=isFinite(num(PF.coat))?num(PF.coat):15-2*cpa/1000;const climbCR=PE.climb('climbCR',cpa,coat,tom);
  const load=num(PF.load)||60,ff=PE.fuelflow(load);
  const rows=[
    {n:'Take-off distance over 50 ft',chart:to50.v,corr:to50C,f:to50C*sf,avail:D.rw.toda,availN:'TODA',warn:to50.warn},
    {n:'Take-off ground roll',chart:tor.v,corr:torC,f:torC*sf,avail:D.rw.tora,availN:'TORA',warn:tor.warn},
    {n:`Landing distance over 50 ft · flaps ${flaps.toUpperCase()}`,chart:l50.v,corr:l50C,f:l50C*sf,avail:A.rw.lda,availN:'LDA',warn:l50.warn},
    {n:`Landing ground roll · flaps ${flaps.toUpperCase()}`,chart:lr.v,corr:lrC,f:lrC*sf,avail:A.rw.lda,availN:'LDA',warn:lr.warn}];
  rows.forEach(x=>{x.block=x.warn.some(w=>/tailwind|above 1150/.test(w))});
  return {r,tom,ldm,D,A,sf,rows,climbTO,climbCR,cpa,coat,load,ff,flaps}}
function sideCard(k,title,X){const s=X.s;return `<div class="card"><div class="row between"><h2 style="margin:0">${title}</h2><button type="button" data-metar="${k}">Load METAR</button></div>
   <div class="fields three" style="margin-top:10px">
    <label>Aerodrome<select data-p="${k}.apt">${E.APTS.map(x=>`<option ${x.icao===s.apt?'selected':''}>${x.icao}</option>`).join('')}</select></label>
    <label>Runway<select data-p="${k}.rwy">${X.rl.map(x=>`<option ${x.id===s.rwy?'selected':''}>${esc(x.id)}</option>`).join('')}</select></label>
    <label>Surface<select data-p="${k}_sfc">${Object.entries(GRASS).map(([v,t])=>`<option value="${v}" ${PF[k+'_sfc']===v?'selected':''}>${t}</option>`).join('')}</select></label>
    <label>QNH hPa<input data-p="${k}.qnh" inputmode="decimal" value="${esc(s.qnh||'')}" placeholder="1013"></label>
    <label>OAT °C<input data-p="${k}.oat" inputmode="decimal" value="${esc(s.oat||'')}" placeholder="ISA ${Math.round(X.isa)}"></label>
    <label>Slope % ${k==='dep'?'(+ uphill)':'(− downhill)'}<input data-p="${k}.slope" inputmode="decimal" value="${esc(s.slope||'')}" placeholder="0"></label>
    <label>Wind from °T<input data-p="${k}.wd" inputmode="decimal" value="${esc(s.wd||'')}"></label>
    <label>Wind kt<input data-p="${k}.ws" inputmode="decimal" value="${esc(s.ws||'')}"></label>
    <label>&nbsp;<span class="sub" style="margin:0;text-transform:none;letter-spacing:0">${X.s.metar?esc(X.s.metar):''}</span></label>
   </div>
   <div class="facts">
    <div class="ro"><div class="k">Elevation</div><div class="v">${X.a.elev}<small> ft</small></div></div>
    <div class="ro"><div class="k">Pressure alt</div><div class="v">${Math.round(X.pa)}<small> ft</small></div></div>
    <div class="ro"><div class="k">Density alt</div><div class="v">${Math.round(X.da)}<small> ft</small></div></div>
    <div class="ro"><div class="k">${X.hw<0?'Tailwind':'Headwind'}</div><div class="v"${X.hw<0?' style="color:var(--bad)"':''}>${Math.abs(X.hw).toFixed(0)}<small> kt</small></div></div>
    <div class="ro"><div class="k">Crosswind</div><div class="v">${Math.abs(X.xw).toFixed(0)}<small> kt</small></div></div>
    <div class="ro"><div class="k">${k==='dep'?'TORA / TODA':'LDA'}</div><div class="v">${k==='dep'?`${X.rw.tora||'—'}<small>/</small>${X.rw.toda||'—'}`:(X.rw.lda||'—')}<small> m</small></div></div>
   </div>${X.qnhSet&&X.oatSet?'':'<p class="sub">QNH or OAT not entered: 1013 hPa and ISA temperature are being used.</p>'}${X.rw.approx?'<p class="sub">Runway heading estimated from the runway number.</p>':''}</div>`}
function renderPerf(){
  const box=$('ac_perf');if(!PE){box.innerHTML='<div class="card"><p>Performance data failed to load. Reopen the app.</p></div>';return}
  const P=calcPerf();const st=x=>x.block?'bad':!isFinite(x.avail)?'':x.f>x.avail?'bad':x.f>x.avail*0.8?'warn':'good';
  const anyBad=P.rows.some(x=>st(x)==='bad');
  box.innerHTML=`<div class="card"><div class="row between"><div><h2 style="margin:0">Performance · ${esc(P.r?P.r.a.reg:'no aircraft')}</h2>
     <p class="sub">T/O mass ${Math.round(P.tom)} kg · LDG mass ${Math.round(P.ldm)} kg (from Mass &amp; balance)</p></div>
     <div class="row"><span class="pill ${anyBad?'bad':'good'}">${anyBad?'Check runway / conditions':'Runways adequate'}</span><button type="button" class="primary" id="pf_print">Print / PDF</button></div></div>
    <div class="fields four" style="margin-top:10px">
     <label>Landing flaps<select data-p="flaps"><option value="ldg">LDG</option><option value="up" ${P.flaps==='up'?'selected':''}>UP</option></select></label>
     <label>Wind factoring<select data-p="factorWind"><option value="on">50 % head / 150 % tail</option><option value="off" ${PF.factorWind==='off'?'selected':''}>Reported wind</option></select></label>
     <label>School safety factor<input data-p="sf" inputmode="decimal" value="${esc(PF.sf||'')}" placeholder="1.0"></label>
     <label>Cruise power %<input data-p="load" inputmode="decimal" value="${esc(PF.load||'')}" placeholder="60"></label>
    </div></div>
   <div class="grid2">${sideCard('dep','Departure',P.D)}${sideCard('arr','Arrival',P.A)}</div>
   <div class="card"><h2>Distances</h2><div class="tbl"><table class="perft"><thead><tr><th>Item</th><th>AFM chart</th><th>+ surface / slope</th><th>× ${P.sf}</th><th>Available</th><th>Margin</th><th></th></tr></thead><tbody>
    ${P.rows.map(x=>`<tr><td class="wrap">${x.n}${x.warn.length?`<span class="sub" style="display:block;color:var(--warn)">${esc(x.warn.join('; '))}</span>`:''}</td><td>${Math.round(x.chart)} m</td><td>${Math.round(x.corr)} m</td><td><b>${Math.round(x.f)} m</b></td><td>${isFinite(x.avail)?x.avail+' m <span class="sub">'+x.availN+'</span>':'—'}</td><td>${isFinite(x.avail)?Math.round(x.avail-x.f)+' m':'—'}</td><td>${st(x)?`<span class="pill ${st(x)}">${x.block?'Not allowed':st(x)==='bad'?'Too long':st(x)==='warn'?'Over 80 %':'OK'}</span>`:''}</td></tr>`).join('')}
   </tbody></table></div>
   <p class="sub">Charts digitised from AFM 5.3.7 and 5.3.11. Each reproduces the AFM's own worked example within +1 % to +5 % (always on the long side). Grass adds ${AFM.grassTO[PF.dep_sfc||'none']} % T/O roll and ${AFM.grassLDG[PF.arr_sfc||'none']} % landing roll; slope adds 5 % per 1 %. Wet or soft surfaces are not covered: allow extra. Declared distances from AIP AD 2.13.</p></div>
   <div class="grid2"><div class="card"><h2>Climb and fuel</h2>
     <div class="fields three"><label>Cruise PA ft<input data-p="cpa" inputmode="decimal" value="${esc(PF.cpa||'')}" placeholder="4000"></label><label>Cruise OAT °C<input data-p="coat" inputmode="decimal" value="${esc(PF.coat||'')}" placeholder="ISA ${Math.round(15-2*P.cpa/1000)}"></label><label>&nbsp;<button type="button" id="pf_ff">Use ${P.ff.toFixed(1)} L/h in navlog</button></label></div>
     <div class="facts">
      <div class="ro"><div class="k">Take-off climb</div><div class="v">${Math.round(P.climbTO/10)*10}<small> ft/min</small></div></div>
      <div class="ro"><div class="k">Cruise climb at ${P.cpa} ft</div><div class="v">${Math.round(P.climbCR/10)*10}<small> ft/min</small></div></div>
      <div class="ro"><div class="k">Fuel flow ${P.load} %</div><div class="v">${P.ff.toFixed(1)}<small> L/h</small></div></div>
      <div class="ro"><div class="k">vR / climb</div><div class="v">${Math.round(interp(AFM.vr,P.tom))}/${Math.round(interp(AFM.climb,P.tom))}<small> KIAS</small></div></div>
      <div class="ro"><div class="k">Approach ${P.flaps.toUpperCase()}</div><div class="v">${Math.round(interp(AFM.vapp,P.ldm))}<small> KIAS</small></div></div>
     </div><p class="sub">Climb rates at departure conditions and T/O mass. The school sheet plans ≈ 19 L/h; the AFM fuel flow chart gives ${P.ff.toFixed(1)} L/h at ${P.load} % load.</p></div>
    <div class="card"><h2>AFM charts</h2><div class="chips">${[['to-charts','Take-off distance & roll'],['to-notes','Take-off notes 5.3.7'],['climb','Climb performance'],['da-fuelflow','Density altitude & fuel flow'],['ldg-flapsldg','Landing · flaps LDG'],['ldg-flapsup','Landing · flaps UP'],['ldg-notes','Landing notes 5.3.11'],['mb','Mass & balance 6.4']].map(([f,n])=>`<button type="button" class="chip" data-afm="${f}">${n}</button>`).join('')}</div>
     <p class="sub">Open a chart to cross-check any result against the book.</p></div></div>`;
  window._lastPerf=P;
}
$('ac_perf').addEventListener('change',e=>{const k=e.target.dataset.p;if(!k)return;const v=e.target.value.trim();
  if(k.includes('.')){const [a,b]=k.split('.');PF[a]=PF[a]||{};PF[a][b]=v;if(b==='apt'){PF[a].rwy='';PF[a].rwyUser=false;PF[a].metar=''}if(b==='rwy')PF[a].rwyUser=true;}else PF[k]=v;savePF();renderPerf()});
$('ac_perf').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.afm){openAFM(b.dataset.afm,b.textContent);return}
  if(b.id==='pf_print'){printSheets(['perf']);return}
  if(b.id==='pf_ff'){NL.ff=window._lastPerf.ff.toFixed(1);saveNL();b.textContent='Navlog fuel flow set';return}
  if(b.dataset.metar){const k=b.dataset.metar,s=PF[k];b.textContent='Loading…';
    try{const w=(await E.getWx([s.apt]))[s.apt];const m=w&&w.metar;if(!m){b.textContent='No METAR';return}
      if(m.altim)s.qnh=String(Math.round(m.altim));if(m.temp!=null)s.oat=String(Math.round(m.temp));if(isFinite(num(m.wdir))){s.wd=String(m.wdir);s.ws=String(m.wspd||0)}else{s.wd='';s.ws=String(m.wspd||0)}
      s.metar=m.rawOb;savePF();renderPerf()}catch(x){b.textContent='Weather unavailable'}}});
function openAFM(f,title){const img=new Image();img.onload=()=>E.viewImage('afm/'+f+'.webp',img.naturalWidth,img.naturalHeight,'DA40 D AFM · '+title);img.src='afm/'+f+'.webp'}

/* ---------- printable sheets and the preflight pack ---------- */
function perfSheet(){const P=window._lastPerf||(renderPerf(),window._lastPerf);if(!P)return'';
  const sd=(t,X)=>`<tr><th>${t}</th><td>${X.s.apt} RWY ${esc(X.s.rwy)}</td><td>QNH ${esc(X.s.qnh||'1013*')}</td><td>OAT ${esc(X.s.oat||Math.round(X.isa)+'*')} °C</td><td>PA ${Math.round(X.pa)} ft</td><td>DA ${Math.round(X.da)} ft</td><td>${X.hw<0?'Tail':'Head'} ${Math.abs(X.hw).toFixed(0)} kt · X ${Math.abs(X.xw).toFixed(0)} kt</td><td>${GRASS[PF[(t==='Departure'?'dep':'arr')+'_sfc']||'none']}</td></tr>`;
  return `<div class="psheet"><div class="ps-hd"><b>DA 40 D · Pre-flight Performance</b><span>${esc(P.r?P.r.a.reg:'')} · ${esc((NL.date||E.todayISO()).split('-').reverse().join('/'))}${NL.pic?' · '+esc(NL.pic):''}</span></div>
   <table class="pt">${sd('Departure',P.D)}${sd('Arrival',P.A)}</table>
   <p class="ps-n">T/O mass ${Math.round(P.tom)} kg · LDG mass ${Math.round(P.ldm)} kg · wind ${PF.factorWind==='off'?'as reported':'factored 50 % head / 150 % tail'} · safety factor ${P.sf}${(!P.D.qnhSet||!P.D.oatSet||!P.A.qnhSet||!P.A.oatSet)?' · * standard values used':''}</p>
   <table class="pt"><tr><th>Item</th><th>AFM chart</th><th>Corrected</th><th>Factored</th><th>Available</th><th>Margin</th></tr>
    ${P.rows.map(x=>`<tr><td style="text-align:left">${x.n}</td><td>${Math.round(x.chart)} m</td><td>${Math.round(x.corr)} m</td><td><b>${Math.round(x.f)} m</b></td><td>${isFinite(x.avail)?x.avail+' m '+x.availN:'—'}</td><td>${isFinite(x.avail)?Math.round(x.avail-x.f)+' m':'—'}</td></tr>`).join('')}</table>
   <table class="pt"><tr><th>Take-off climb</th><td>${Math.round(P.climbTO/10)*10} ft/min</td><th>Cruise climb (${P.cpa} ft)</th><td>${Math.round(P.climbCR/10)*10} ft/min</td><th>Fuel flow ${P.load} %</th><td>${P.ff.toFixed(1)} L/h</td></tr>
    <tr><th>vR</th><td>${Math.round(interp(AFM.vr,P.tom))} KIAS</td><th>Initial climb</th><td>${Math.round(interp(AFM.climb,P.tom))} KIAS</td><th>Approach (${P.flaps.toUpperCase()})</th><td>${Math.round(interp(AFM.vapp,P.ldm))} KIAS</td></tr></table>
   <p class="ps-n">Values from AFM 5.3.7, 5.3.8 and 5.3.11 charts as digitised by DA40 D Flight Bag; each chart's worked example is reproduced within +1 % to +5 %. Grass and slope corrections per AFM notes. Wet or soft surfaces not included. Declared distances: AIP Greece AD 2.13, AMDT 09/26.</p>
   <div class="ps-sig"><span>Student signature</span><span>Instructor signature</span></div></div>`}
function checklistSheet(){const st=S.get('pp',{t:'dual',c:{}});const L={dual:'Dual training flight',solo:'First / local solo',nav:'Navigation solo'};
  const items=(window._PP_LISTS||{})[st.t]||[];
  return `<div class="psheet"><div class="ps-hd"><b>Student Preflight Checklist and Guide</b><span>${L[st.t]||''}</span></div>
   <table class="pt"><tr><th>Full name</th><td>${esc(NL.pic||'')}</td><th>Date</th><td>${esc((NL.date||E.todayISO()).split('-').reverse().join('/'))}</td><th>Aircraft</th><td>${esc(NL.acft||'')}</td><th>Type of flight</th><td>${L[st.t]||''}</td></tr></table>
   <table class="pt">${items.map((x,i)=>`<tr><td style="width:6%">${i+1}</td><td style="text-align:left">${esc(x)}</td><td style="width:8%">${st.c[st.t+i]?'✓':''}</td></tr>`).join('')}</table>
   <p class="ps-n">Risk assessment (CEA-SFT-10): ${window.RISKM?(()=>{const T=window.RISKM.total();return T.n===16?T.t+' points':'not complete'})():''}</p>
   <p class="ps-n">NOTE</p><div style="border:1px solid #000;height:120px"></div></div>`}
function printSheets(which){if(window.PACK)window.PACK.open(which)}
window.addEventListener('afterprint',()=>document.body.classList.remove('packprint'));
window.EFB.printPack=()=>printSheets(['all']);

/* ---------- tabs ---------- */
function tab(t){document.querySelectorAll('#ac_tabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===t));['mb','perf','fleet'].forEach(k=>$('ac_'+k).hidden=k!==t);
  if(t==='mb')renderMB();if(t==='perf')renderPerf();if(t==='fleet')renderFleet();S.set('actab',t)}
$('ac_tabs').addEventListener('click',e=>{const b=e.target.closest('button');if(b)tab(b.dataset.t)});
$('ac_pack').onclick=()=>window.EFB.printPack();
window.addEventListener('hashchange',()=>{if(location.hash==='#acft')tab(S.get('actab','mb'));if(location.hash==='#nav'){E.calcNav()}});

window.PLAN={renderLog,loadWx,AFM,mbCalc,check,calcPerf,interp,renderMB,get NL(){return NL},get MB(){return MB},get PF(){return PF},get FLEET(){return FLEET}};
tab(S.get('actab','mb'));E.calcNav();
})();
/* ---------- school preflight paperwork (Student Preflight Checklist and Guide) ---------- */
(function(){
const S=window.EFB.S,esc=window.EFB.esc;
const LISTS=window._PP_LISTS={
  dual:['General Declaration (2 copies)','METAR / TAF','NOTAMs','Preflight risk assessment matrix (CEA-SFT-10)','Flight plan'],
  solo:['General Declaration (2 copies)','METAR / TAF','NOTAMs','Preflight risk assessment matrix (CEA-SFT-10)','Mass and balance','Pre-flight performance','Flight plan','Student solo authorization form (CEA-TRN-06)'],
  nav:['General Declaration (2 copies)','METAR / TAF','NOTAMs','Preflight risk assessment matrix (CEA-SFT-10)','Mass and balance','Pre-flight performance','Navigation log (CEA-OPS-06)','Flight plan','Solo qualifying cross country training form (CEA-TRN-05), if required','Student solo authorization form (CEA-TRN-06)']};
const page=document.querySelector('#v-brief .page');if(!page)return;
const card=document.createElement('div');card.className='card';card.id='pp';page.insertBefore(card,page.children[1]);
function render(){const st=S.get('pp',{}),today=window.EFB.todayISO();if(st.d!==today){st.d=today;st.t=st.t||'dual';st.c={}}
  const l=LISTS[st.t];const n=l.filter((_,i)=>st.c[st.t+i]).length;
  card.innerHTML=`<div class="row between"><h2 style="margin:0">Preflight paperwork</h2><div class="row"><span class="pill ${n===l.length?'good':'warn'}">${n}/${l.length}</span><button type="button" class="primary" id="pp_print">Print preflight pack</button></div></div>
   <div class="seg" style="margin:10px 0">${[['dual','Dual training'],['solo','First / local solo'],['nav','Navigation solo']].map(([k,t])=>`<button type="button" data-pt="${k}" aria-pressed="${st.t===k}">${t}</button>`).join('')}</div>
   ${l.map((x,i)=>`<label class="chk"><input type="checkbox" data-pi="${i}" ${st.c[st.t+i]?'checked':''}><span class="grow">${i+1}. ${esc(x)}</span></label>`).join('')}`;
  S.set('pp',st)}
card.addEventListener('click',e=>{if(e.target.id==='pp_print'){window.EFB.printPack();return}const b=e.target.closest('[data-pt]');if(!b)return;const st=S.get('pp',{});st.t=b.dataset.pt;S.set('pp',st);render()});
card.addEventListener('change',e=>{const i=e.target.dataset.pi;if(i==null)return;const st=S.get('pp',{});st.c[st.t+i]=e.target.checked;S.set('pp',st);render()});
render();
})();
