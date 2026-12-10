var SB_URL=APP.supabaseUrl;
var SB_KEY=APP.supabaseKey;
var sb=supabase.createClient(SB_URL,SB_KEY);

var SLOT_STEP=15, MIN_LEAD_MIN=240;
var DCW={0:{},1:{},2:{}};   /* urnik po tednih: 0=vsak, 1=lihi, 2=sodi ISO teden */
/* Teden A ali B se steje od fiksnega ponedeljka 5.10.2026 – tako se izmenjava
   ne zalomi ob letih s 53 tedni (enako kot v bazi: app_teden_vrsta). */
function tedenVrsta(ds){
  var p=String(ds).split('-');
  var dni=Math.floor((Date.UTC(+p[0],+p[1]-1,+p[2]) - Date.UTC(2026,9,5))/86400000);
  var teden=Math.floor(dni/7);
  return (((teden%2)+2)%2===0) ? 1 : 2;
}
/* zaposleni pri terminu (če ga ima): njegov urnik, storitve, cene in trajanja */
var ZAPN=null, URNZ=[];
function dcZa(ds){
  var p=String(ds).split('-');
  var dow=new Date(+p[0],+p[1]-1,+p[2]).getDay();
  var par=tedenVrsta(ds);
  if(URNZ.length){
    var x=URNZ.filter(function(r){ return +r.dan===dow && +r.teden===par; })[0]||URNZ.filter(function(r){ return +r.dan===dow && +r.teden===0; })[0];
    if(!x) return 'zaprto';
    if(x.nacin==='odprto'&&x.od&&x.do_) return {start:String(x.od).substring(0,5), end:String(x.do_).substring(0,5)};
    return x.nacin==='dogovor'?'dogovor':'zaprto';
  }
  return (DCW[par]&&DCW[par][dow])||(DCW[0]&&DCW[0][dow])||DC[dow];
}
var DC={1:{start:'14:00',end:'20:00'},2:{start:'08:00',end:'15:00'},3:{start:'14:00',end:'20:00'},4:{start:'14:00',end:'20:00'},5:{start:'08:00',end:'15:00'},6:'dogovor',0:'zaprto'};
var DOW_SI=['Nedelja','Ponedeljek','Torek','Sreda','Četrtek','Petek','Sobota'];
var DOW_GEN=['nedelje','ponedeljka','torka','srede','četrtka','petka','sobote'];
var MON_SI=['januarja','februarja','marca','aprila','maja','junija','julija','avgusta','septembra','oktobra','novembra','decembra'];

function pad(n){ return (n<10?'0':'')+n; }
function timeToMin(t){ var p=String(t).split(':'); return (+p[0])*60+(+p[1]); }
function minToTime(m){ return pad(Math.floor(m/60))+':'+pad(m%60); }
function isoDate(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
function parseISO(s){ var p=String(s).split('-'); return new Date(+p[0],(+p[1])-1,+p[2]); }
function fmtDateSI(iso){ if(!iso) return '—'; var d=parseISO(iso); return DOW_SI[d.getDay()]+', '+d.getDate()+'. '+MON_SI[d.getMonth()]+' '+d.getFullYear(); }
function fmtRokSI(rok){ if(!rok) return 'polnoči dan pred terminom'; var d=new Date(new Date(rok).getTime()-60000); return DOW_GEN[d.getDay()]+', '+d.getDate()+'. '+MON_SI[d.getMonth()]+' '+d.getFullYear()+', do polnoči'; }
/* kontakt salona za besedilo »pokličite nas«: telefon, sicer e-pošta */
function kontaktSalona(){
  if(APP.telefon) return 'pokličite na <a class="tel" href="tel:'+APP.telefonIntl+'">'+esc(APP.telefon)+'</a>';
  if(APP.email) return 'pišite na <a class="tel" href="mailto:'+esc(APP.email)+'">'+esc(APP.email)+'</a>';
  return 'se obrnite na '+(APP.ime?esc(APP.ime):'ponudnika storitve');
}
function fmtTime(t){ return String(t).substring(0,5); }
/* dodaj v koledar: Google (povezava) in .ics (Apple, Outlook) – čas Ljubljane */
function koledarHtml(b){
  if(!b.booking_date||!b.start_time||b.status==='preklicano'||b.status==='opravljeno') return '';
  var d=String(b.booking_date).replace(/-/g,''), t1=fmtTime(b.start_time).replace(':','')+'00', t2=fmtTime(b.end_time||b.start_time).replace(':','')+'00';
  var naslov=(b.services_text||b.service_name||'Termin')+(APP.ime?' – '+APP.ime:'');
  var q='action=TEMPLATE&text='+encodeURIComponent(naslov)+'&dates='+d+'T'+t1+'/'+d+'T'+t2+'&ctz=Europe/Ljubljana&details='+encodeURIComponent('Sprememba ali preklic: '+location.href);
  return '<div class="koledar"><span>Dodaj v koledar:</span>'
    +'<a class="btn btn-ghost" href="https://calendar.google.com/calendar/render?'+q+'" target="_blank" rel="noopener">Google</a>'
    +'<button type="button" class="btn btn-ghost" id="btnIcs">Apple / Outlook (.ics)</button></div>';
}
function prenesiIcs(b){
  var d=String(b.booking_date).replace(/-/g,''), t1=fmtTime(b.start_time).replace(':','')+'00', t2=fmtTime(b.end_time||b.start_time).replace(':','')+'00';
  var tx=function(v){ return String(v||'').replace(/\\/g,'\\\\').replace(/[,;]/g,function(c){return '\\'+c;}).replace(/\n/g,'\\n'); };
  var ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Slotbee//SL','CALSCALE:GREGORIAN','BEGIN:VEVENT',
    'UID:'+(b.id||Date.now())+'@slotbee.si','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z',
    'DTSTART;TZID=Europe/Ljubljana:'+d+'T'+t1,'DTEND;TZID=Europe/Ljubljana:'+d+'T'+t2,
    'SUMMARY:'+tx((b.services_text||b.service_name||'Termin')+(APP.ime?' – '+APP.ime:'')),
    'DESCRIPTION:'+tx('Sprememba ali preklic: '+location.href),'BEGIN:VALARM','TRIGGER:-PT2H','ACTION:DISPLAY','DESCRIPTION:Termin','END:VALARM',
    'END:VEVENT','END:VCALENDAR'].join('\r\n');
  var url=URL.createObjectURL(new Blob([ics],{type:'text/calendar;charset=utf-8'}));
  var a=document.createElement('a'); a.href=url; a.download='termin.ics'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(url); },1000);
}
function eur(n){ if(n==null||isNaN(n)) return ''; return Number(n).toFixed(2).replace('.',',')+' €'; }
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

var TOKEN=(new URLSearchParams(location.search).get('id')) || (new URLSearchParams(location.search).get('t'));
var BOOKING=null, SERVICES=[], SEL={}, QTY={}, EDIT_START=null;
var app=document.getElementById('app');

function selArr(){ var out=[]; for(var k in SEL){ if(SEL.hasOwnProperty(k)) out.push(SEL[k]); } return out; }
function qtyOf(s){ return QTY[s.id]||1; }
function isChild(s){ return APP.katVecOseb(s.category||''); }
function svcLabel(s){ var q=qtyOf(s); return s.name+(q>1?(' ×'+q):''); }
function sumPrice(){ return selArr().reduce(function(a,s){ return a+(parseFloat(s.price)||0)*qtyOf(s); },0); }
function sumDur(){ return selArr().reduce(function(a,s){ return a+(parseInt(s.duration_min)||0)*qtyOf(s); },0); }

/* Slovenski dela prosti prazniki (datum -> naziv). Streznik (narocilo_popravi preko
   app_delovni_cas) to vedno preveri tudi sam, tole je le za pravilen prikaz tukaj. */
var PRAZNIKI={};
function nalozPraznike(){
  sb.from('prazniki').select('datum,naziv').then(function(res){
    if(res.error||!res.data) return;
    var novi={};
    res.data.forEach(function(r){ novi[r.datum]=r.naziv||'praznik'; });
    PRAZNIKI=novi;
    loadSlots();
  });
}

/* Prosti termini (enaka logika kot na javni strani: vrzel + 4h vnaprej + 15-min mreza) */
function calcFreeSlots(ds,dow,busyRaw,dur){
  if(PRAZNIKI[ds]) return [];
  var dc=dcZa(ds);
  if(!dc||dc==='dogovor'||dc==='zaprto') return [];
  var wS=timeToMin(dc.start), wE=timeToMin(dc.end);
  var busy=[];
  busyRaw.forEach(function(b){
    var s=timeToMin(String(b.start_time).substring(0,5));
    var d=parseInt(b.duration_min)||0;
    var ga=parseInt(b.gap_after_min)||0;
    var gd=parseInt(b.gap_duration_min)||0;
    if(gd>0&&ga>0&&(ga+gd)<=d){ busy.push({s:s,e:s+ga}); busy.push({s:s+ga+gd,e:s+d}); }
    else { busy.push({s:s,e:s+d}); }
  });
  busy=busy.filter(function(b){ return b.e>wS&&b.s<wE; });
  var minStart=wS;
  var leadTs=new Date().getTime()+MIN_LEAD_MIN*60000;
  var dp=ds.split('-');
  var dayStartTs=new Date(+dp[0],(+dp[1])-1,+dp[2],0,0,0,0).getTime();
  var leadMinOfDay=Math.ceil((leadTs-dayStartTs)/60000);
  if(leadMinOfDay>minStart) minStart=leadMinOfDay;
  if(minStart>wS){ var rem=(minStart-wS)%SLOT_STEP; if(rem!==0) minStart+=(SLOT_STEP-rem); }
  var slots=[];
  for(var t=minStart;t+dur<=wE;t+=SLOT_STEP){
    var ok=true;
    for(var i=0;i<busy.length;i++){ if(busy[i].s<t+dur&&busy[i].e>t){ ok=false; break; } }
    if(ok) slots.push(t);
  }
  return slots;
}

function init(){
  if(!TOKEN){ zacni(); return; }
  app.innerHTML='<div class="loading">Nalagam vaše naročilo…</div>';
  /* salon se prepozna po žetonu naročila */
  sb.rpc('app_salon_po_zetonu',{zeton:TOKEN}).then(function(r){
    var slug = r && !r.error ? r.data : null;
    return APP.naloziSalon(slug);
  }).then(function(){
    APP.vstavi();
    var p=APP.pravila||{};
    if(p.korak_min) SLOT_STEP=parseInt(p.korak_min)||15;
    if(p.min_ur_vnaprej!=null) MIN_LEAD_MIN=Math.round(parseFloat(p.min_ur_vnaprej)*60)||0;
    zacni();
  }, function(){ zacni(); });
}

function zacni(){
  if(!TOKEN){ app.innerHTML='<div class="note note-bad">Povezava ni veljavna. Odprite jo iz potrditvenega sporočila ali '+kontaktSalona()+'.</div>'; return; }
  sb.from('delovni_cas').select('dan,teden,nacin,od,do_').eq('salon_id', APP.salonId).then(function(dres){
    if(!dres.error && dres.data && dres.data.length){
      var novi={0:{},1:{},2:{}};
      dres.data.forEach(function(r){
        var d=parseInt(r.dan), t=parseInt(r.teden)||0;
        if(r.nacin==='odprto' && r.od && r.do_) novi[t][d]={start:String(r.od).substring(0,5), end:String(r.do_).substring(0,5)};
        else if(r.nacin==='dogovor') novi[t][d]='dogovor';
      });
      DCW=novi;
    }
  });
  nalozPraznike();
  sb.from('services').select('id,name,description,price,category,sort_order,duration_min,gap_after_min,gap_duration_min')
    .eq('active',true).eq('salon_id', APP.salonId).order('category').order('sort_order')
    .then(function(res){ SERVICES=res.data||[]; loadBooking(); });
}

function loadBooking(){
  app.innerHTML='<div class="loading">Nalagam vaše naročilo…</div>';
  sb.rpc('narocilo_pridobi',{zeton:TOKEN}).then(function(res){
    if(res.error){ app.innerHTML='<div class="note note-bad">Napaka: '+esc(res.error.message)+'</div>'; return; }
    BOOKING=(res.data&&res.data[0])||null;
    if(!BOOKING){ renderView(); return; }
    sb.rpc('app_narocilo_zaposleni',{zeton:TOKEN}).then(function(zr){
      ZAPN=(zr&&!zr.error&&zr.data&&zr.data.id)?zr.data:null;
      if(!ZAPN){ renderView(); return; }
      return Promise.all([
        sb.from('app_zaposleni_storitve').select('service_id,cena,trajanje_min').eq('zaposleni_id',ZAPN.id),
        sb.from('app_urnik_zaposlenih').select('dan,teden,nacin,od,do_').eq('zaposleni_id',ZAPN.id)
      ]).then(function(r){
        URNZ=(r[1]&&r[1].data)||[];
        var m={}; ((r[0]&&r[0].data)||[]).forEach(function(x){ m[x.service_id]=x; });
        if(r[0]&&!r[0].error) SERVICES=SERVICES.filter(function(sv){ return !!m[sv.id]; }).map(function(sv){
          var o=Object.assign({},sv), x=m[sv.id];
          if(x.cena!=null) o.price=x.cena; if(x.trajanje_min!=null) o.duration_min=x.trajanje_min; return o;
        });
        renderView();
      });
    }, function(){ renderView(); });
  });
}

function statusBadge(st){
  var map={nova:['b-nova','Čaka potrditev'],potrjeno:['b-potrjeno','Potrjeno'],opravljeno:['b-opravljeno','Opravljeno'],preklicano:['b-preklicano','Preklicano']};
  var m=map[st]||['b-dogovor', st||'—'];
  return '<span class="badge '+m[0]+'">'+esc(m[1])+'</span>';
}

function renderView(){
  if(!BOOKING){ app.innerHTML='<div class="note note-bad">Naročila ni mogoče najti. Preverite povezavo ali '+kontaktSalona()+'.</div>'; return; }
  var b=BOOKING;
  var stor=b.services_text||b.service_name||'—';
  var h='<h1>Vaše naročilo</h1><p class="sub">'+APP.ime+'</p>';
  h+='<div class="row"><span class="k">Storitev</span><span class="v">'+esc(stor)+'</span></div>';
  if(ZAPN) h+='<div class="row"><span class="k">Pri</span><span class="v">'+esc(ZAPN.ime)+'</span></div>';
  h+='<div class="row"><span class="k">Datum</span><span class="v">'+fmtDateSI(b.booking_date)+'</span></div>';
  if(b.booking_date) h+='<div class="row"><span class="k">Ura</span><span class="v">'+fmtTime(b.start_time)+'–'+fmtTime(b.end_time)+'</span></div>';
  if(b.total_price!=null) h+='<div class="row"><span class="k">Cena</span><span class="v">'+eur(b.total_price)+'</span></div>';
  h+=koledarHtml(b);

  if(b.status==='preklicano'){
    h+='<div class="note note-bad">Ta termin je <strong>preklican</strong>. Za nov termin obiščite našo spletno stran.</div>';
  } else if(b.status==='opravljeno'){
    h+='<div class="note note-ok">Ta termin je zaključen. Hvala za obisk!</div>';
  } else if(!b.je_urejanje_mozno){
    h+='<div class="note note-warn">Rok za spremembe in preklic je <strong>potekel</strong> (bil je do '+fmtRokSI(b.rok)+'). Za spremembe '+kontaktSalona()+'.</div>';
  } else {
    h+='<div class="note note-info">Termin lahko spremenite ali prekličete do <strong>'+fmtRokSI(b.rok)+'</strong>.</div>';
    h+='<div class="actions">'
      +'<button class="btn btn-primary" id="btnEdit">Spremeni naročilo</button>'
      +'<button class="btn btn-danger" id="btnCancel">Prekliči termin</button>'
      +'</div>';
  }
  app.innerHTML=h;
  var be=document.getElementById('btnEdit'); if(be) be.onclick=showEdit;
  var bc=document.getElementById('btnCancel'); if(bc) bc.onclick=cancelFlow;
  var bi=document.getElementById('btnIcs'); if(bi) bi.onclick=function(){ prenesiIcs(b); };
}

function cancelFlow(){
  if(!window.confirm('Ste prepričani, da želite preklicati ta termin? Tega ni mogoče razveljaviti.')) return;
  var bc=document.getElementById('btnCancel'); if(bc){ bc.disabled=true; bc.textContent='Preklicujem…'; }
  sb.rpc('narocilo_preklici',{zeton:TOKEN}).then(function(res){
    var r=res.data||{};
    if(res.error||!r.ok){
      var msg='Preklic ni uspel.';
      if(r.napaka==='rok-potekel') msg='Rok za preklic je potekel.';
      else if(r.napaka==='ni-mozno') msg='Tega termina ni mogoče preklicati.';
      app.insertAdjacentHTML('beforeend','<div class="note note-bad">'+esc(msg)+'</div>');
      if(bc){ bc.disabled=false; bc.textContent='Prekliči termin'; }
      return;
    }
    loadBooking();
  });
}

/* ---------- UREJANJE ---------- */
function preselectFromBooking(){
  SEL={}; QTY={};
  var txt=BOOKING.services_text;
  var tokens=[];
  if(txt&&txt.trim()) tokens=txt.split(' + ');
  else if(BOOKING.service_name) tokens=[BOOKING.service_name];
  tokens.forEach(function(tk){
    tk=tk.trim(); if(!tk) return;
    var q=1; var m=tk.match(/\s*×\s*(\d+)\s*$/);
    if(m){ q=parseInt(m[1])||1; tk=tk.replace(/\s*×\s*\d+\s*$/,'').trim(); }
    var svc=null;
    for(var i=0;i<SERVICES.length;i++){ if(SERVICES[i].name===tk){ svc=SERVICES[i]; break; } }
    if(svc){ SEL[svc.id]=svc; QTY[svc.id]=q; }
  });
}

function showEdit(){
  preselectFromBooking();
  var defDate=BOOKING.booking_date||isoDate(new Date());
  var today=isoDate(new Date());
  var h='<h1>Spremeni naročilo</h1><p class="sub">Izberite storitve in nov termin</p>';
  h+='<div class="acc" id="accBox"></div>';
  h+='<div class="field"><label>Datum termina</label><input type="date" id="edDate" min="'+today+'" value="'+esc(defDate)+'"></div>';
  h+='<div class="field"><label>Prosti termini</label><div id="slotArea"><div class="slotmsg">Izberite datum.</div></div></div>';
  h+='<div class="summary" id="edSum"></div>';
  h+='<div class="actions">'
    +'<button class="btn btn-ghost" id="btnBack">Nazaj</button>'
    +'<button class="btn btn-primary" id="btnSave" disabled>Shrani spremembe</button>'
    +'</div>';
  h+='<div id="edMsg"></div>';
  app.innerHTML=h;
  EDIT_START=null;
  buildAccordion();
  document.getElementById('btnBack').onclick=renderView;
  document.getElementById('btnSave').onclick=saveEdit;
  document.getElementById('edDate').onchange=function(){ EDIT_START=null; loadSlots(); };
  updateSum();
  loadSlots();
}

function buildAccordion(){
  var box=document.getElementById('accBox');
  var cats=[]; var byCat={};
  SERVICES.forEach(function(s){ var c=s.category||'Ostalo'; if(!byCat[c]){ byCat[c]=[]; cats.push(c); } byCat[c].push(s); });
  var h='';
  cats.forEach(function(c){
    var anySel=byCat[c].some(function(s){ return SEL[s.id]; });
    h+='<details'+(anySel?' open':'')+'><summary>'+esc(c)+'<span class="ar">＋</span></summary>';
    byCat[c].forEach(function(s){
      var checked=SEL[s.id]?'checked':'';
      h+='<div class="item">'
        +'<input type="checkbox" id="svc-'+s.id+'" '+checked+' data-svc="'+s.id+'">'
        +'<label for="svc-'+s.id+'"><span class="nm">'+esc(s.name)+'</span>'
        +(s.price!=null?(' <span class="meta">· '+eur(s.price)+'</span>'):'')
        +(s.duration_min?(' <span class="meta">· '+s.duration_min+' min</span>'):'')+'</label>';
      if(isChild(s)){
        var q=qtyOf(s);
        h+='<div class="qty" id="qty-'+s.id+'" style="'+(SEL[s.id]?'':'display:none')+'">'
          +'<button type="button" data-qty="'+s.id+'" data-d="-1" aria-label="Manj">−</button>'
          +'<span id="qv-'+s.id+'">'+q+'</span>'
          +'<button type="button" data-qty="'+s.id+'" data-d="1" aria-label="Več">＋</button></div>';
      }
      h+='</div>';
    });
    h+='</details>';
  });
  box.innerHTML=h;
}

function findSvc(id){ for(var i=0;i<SERVICES.length;i++){ if(SERVICES[i].id===id) return SERVICES[i]; } return null; }

function toggleSvc(id,on){
  var s=findSvc(id); if(!s) return;
  if(on){ SEL[id]=s; if(!QTY[id]) QTY[id]=1; } else { delete SEL[id]; delete QTY[id]; }
  var qb=document.getElementById('qty-'+id); if(qb) qb.style.display=on?'flex':'none';
  EDIT_START=null;
  updateSum(); loadSlots();
}
function bumpQty(id,d){
  var q=(QTY[id]||1)+d; if(q<1)q=1; if(q>6)q=6; QTY[id]=q;
  var qv=document.getElementById('qv-'+id); if(qv) qv.textContent=q;
  EDIT_START=null;
  updateSum(); loadSlots();
}

function updateSum(){
  var el=document.getElementById('edSum'); if(!el) return;
  var arr=selArr();
  if(!arr.length){ el.innerHTML='<span class="slotmsg">Izberite vsaj eno storitev.</span>'; return; }
  var h='';
  arr.forEach(function(s){ h+='<div class="row" style="padding:5px 0"><span class="k">'+esc(svcLabel(s))+'</span><span class="v">'+eur((parseFloat(s.price)||0)*qtyOf(s))+'</span></div>'; });
  h+='<div class="tot"><span>Skupaj'+(sumDur()?(' · '+sumDur()+' min'):'')+'</span><span>'+eur(sumPrice())+'</span></div>';
  el.innerHTML=h;
}

function loadSlots(){
  var area=document.getElementById('slotArea'); if(!area) return;
  var di=document.getElementById('edDate'); if(!di||!di.value){ area.innerHTML='<div class="slotmsg">Izberite datum.</div>'; checkSave(); return; }
  var arr=selArr();
  if(!arr.length){ area.innerHTML='<div class="slotmsg">Najprej izberite storitev.</div>'; checkSave(); return; }
  var ds=di.value; var d=parseISO(ds); var dow=d.getDay();
  if(dow===0&&!URNZ.length){ area.innerHTML='<div class="slotmsg">Nedelja smo zaprti.</div>'; checkSave(); return; }
  if(URNZ.length&&dcZa(ds)==='zaprto'){ area.innerHTML='<div class="slotmsg">'+esc(ZAPN.ime)+' ta dan ne dela. Izberite drug datum.</div>'; checkSave(); return; }
  if(PRAZNIKI[ds]){ area.innerHTML='<div class="slotmsg">Ta dan smo zaprti zaradi praznika ('+esc(PRAZNIKI[ds])+').</div>'; checkSave(); return; }
  if(dcZa(ds)==='dogovor'){ area.innerHTML='<div class="slotmsg">Ta dan je po dogovoru — '+kontaktSalona()+'.</div>'; checkSave(); return; }
  area.innerHTML='<div class="slotmsg">Preverjam proste ure…</div>';
  var dur=sumDur()||30;
  sb.rpc('zasedeni_intervali_brez',{izbrani_datum:ds,izvzeti_zeton:TOKEN}).then(function(res){
    if(res.error){ area.innerHTML='<div class="note note-bad">Napaka: '+esc(res.error.message)+'</div>'; return; }
    var slots=calcFreeSlots(ds,dow,res.data||[],dur);
    if(!slots.length){ area.innerHTML='<div class="slotmsg">Ta dan ni prostih terminov. Izberite drug datum.</div>'; checkSave(); return; }
    var h='<div class="slots">';
    slots.forEach(function(t){ var ts=minToTime(t); h+='<button type="button" class="slot'+(EDIT_START===ts?' sel':'')+'" data-slot="'+ts+'">'+ts+'</button>'; });
    h+='</div>';
    area.innerHTML=h;
    checkSave();
  });
}

function pickSlot(ts){
  EDIT_START=ts;
  var btns=document.querySelectorAll('#slotArea .slot');
  for(var i=0;i<btns.length;i++){ btns[i].classList.toggle('sel', btns[i].textContent===ts); }
  checkSave();
}

function checkSave(){
  var btn=document.getElementById('btnSave'); if(!btn) return;
  var di=document.getElementById('edDate');
  btn.disabled=!(selArr().length>0 && EDIT_START && di && di.value);
}

function saveEdit(){
  var btn=document.getElementById('btnSave');
  var ds=document.getElementById('edDate').value;
  var arr=selArr().map(function(s){ return {id:s.id, qty:qtyOf(s)}; });
  if(!arr.length||!EDIT_START||!ds) return;
  btn.disabled=true; btn.textContent='Shranjujem…';
  sb.rpc('narocilo_popravi',{zeton:TOKEN, storitve:arr, nov_datum:ds, nov_start:EDIT_START}).then(function(res){
    var r=res.data||{};
    var msg=document.getElementById('edMsg');
    if(res.error||!r.ok){
      var t='Sprememba ni uspela.';
      if(r.napaka==='rok-potekel') t='Rok za spremembe je potekel.';
      else if(r.napaka==='zasedeno') t='Ta termin je bil pravkar zaseden. Prosimo, izberite drug termin.';
      else if(r.napaka==='prepozno') t='Termin je premalo vnaprej – izberite termin vsaj '+(Math.round(MIN_LEAD_MIN/6)/10).toString().replace('.',',')+' h vnaprej.';
      else if(r.napaka==='izven-delovnega-casa' || r.napaka==='zaprto') t='Izbrani termin je izven delovnega časa.';
      else if(r.napaka==='ni-mozno') t='Tega termina ni mogoče spreminjati.';
      else if(r.napaka==='neveljavna-storitev') t='Izbrana storitev ni veljavna.';
      else if(r.napaka==='zaposleni-ne-opravlja') t='Te storitve ne opravlja '+(ZAPN?ZAPN.ime:'izbrani zaposleni')+'. Za spremembo nas pokličite.';
      else if(r.napaka==='predalec') t='Termin je predaleč vnaprej. Izberite bližji datum.';
      else if(r.napaka==='ni-storitev') t='Izberite vsaj eno storitev.';
      else if(res.error) t='Napaka: '+res.error.message;
      if(msg) msg.innerHTML='<div class="note note-bad">'+esc(t)+'</div>';
      btn.disabled=false; btn.textContent='Shrani spremembe';
      return;
    }
    loadBooking();
    setTimeout(function(){ app.insertAdjacentHTML('afterbegin','<div class="note note-ok">Spremembe so shranjene.</div>'); },350);
  });
}

window.toggleSvc=toggleSvc; window.bumpQty=bumpQty; window.pickSlot=pickSlot;
/* dogodki prek delegiranja (brez vgrajenih onclick/onchange) */
document.addEventListener('change', function(e){ var t=e.target; if(t && t.matches && t.matches('input[data-svc]')) toggleSvc(+t.getAttribute('data-svc'), t.checked); });
document.addEventListener('click', function(e){
  var q=e.target.closest && e.target.closest('[data-qty]'); if(q){ bumpQty(+q.getAttribute('data-qty'), +q.getAttribute('data-d')); return; }
  var sl=e.target.closest && e.target.closest('[data-slot]'); if(sl){ pickSlot(sl.getAttribute('data-slot')); }
});
init();
