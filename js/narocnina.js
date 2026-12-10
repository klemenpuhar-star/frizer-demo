/* Slotbee – stran /narocnina: izbira paketa, plačilo (Stripe ali UPN), dodatni SMS, zgodovina plačil (10. 12. 2026) */
(function(){
'use strict';
var sb = supabase.createClient(APP.supabaseUrl, APP.supabaseKey);
var $ = function(id){ return document.getElementById(id); };
var EUR = new Intl.NumberFormat('sl-SI', {style:'currency', currency:'EUR'});
var TEL = '040 326 769';
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function datum(iso){ if(!iso) return ''; var p=String(iso).slice(0,10).split('-'); return (+p[2])+'. '+(+p[1])+'. '+p[0]; }
function danes(){ var d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function dniDo(iso){ return Math.round((Date.parse(String(iso).slice(0,10)+'T00:00:00Z')-Date.parse(danes()+'T00:00:00Z'))/864e5); }
function sporoci(id, t, ok){ var m=$(id); m.innerHTML=t||''; m.className='sporocilo'+(t?(ok?' ok':' err'):''); }
function pokazi(id, v){ $(id).classList.toggle('hidden', !v); }

var SALON = null, M = null, C = null, NACINI = {stripe:false, upn:false};
var izb = {paket:'salon', obdobje:'mesecno', dodatni:0}, smsIzb = null;

function klic(telo){
  return sb.functions.invoke('placila', {body: telo}).then(function(r){
    if(r.error){
      var ctx = r.error.context;
      if(ctx && typeof ctx.json === 'function') return ctx.json().catch(function(){ return {ok:false}; });
      return {ok:false, napaka:'Povezave ni bilo mogoče vzpostaviti. Poskusite znova.'};
    }
    return r.data || {ok:false};
  });
}

/* ───────── zagon ───────── */
sb.auth.getSession().then(function(r){
  var seja = r.data && r.data.session;
  if(!seja){ pokazi('nalagam', false); pokazi('prijava', true); return; }
  sb.from('app_salon_members').select('vloga, app_salons(id,slug,ime)').eq('user_id', seja.user.id).then(function(x){
    var v = (x.data||[]).filter(function(c){ return c.app_salons && (c.vloga==='lastnik' || c.vloga==='admin'); });
    if(!v.length){ $('nalagam').textContent = 'Naročnino lahko pregleda lastnik ali skrbnik salona.'; return; }
    var zelen = new URLSearchParams(location.search).get('s'); var zadnji=''; try{ zadnji = localStorage.getItem('admin_salon')||''; }catch(e){}
    var c = v.filter(function(c){ return c.app_salons.slug===(zelen||zadnji); })[0] || v[0];
    SALON = c.app_salons;
    $('naslov').textContent = 'Naročnina · ' + SALON.ime;
    document.title = 'Naročnina · ' + SALON.ime + ' – Slotbee';
    povratek().then(nalozi);
  });
});

/* vrnitev iz plačilnega okna Stripe */
function povratek(){
  var q = new URLSearchParams(location.search);
  if(q.get('preklic')){ history.replaceState(null,'',location.pathname+location.hash); sessionStorage.setItem('nar_sp','preklic'); return Promise.resolve(); }
  if(!q.get('uspeh')) return Promise.resolve();
  var vrsta = q.get('uspeh'), seja = q.get('seja');
  history.replaceState(null,'',location.pathname);
  sessionStorage.setItem('nar_sp', vrsta==='sms' ? 'sms' : 'narocnina');
  return seja ? klic({akcija:'preveri_sejo', salon:SALON.id, seja:seja}).catch(function(){}) : Promise.resolve();
}

function nalozi(){
  return Promise.all([
    sb.rpc('app_moja_narocnina', {s: SALON.id}),
    sb.rpc('app_cenik'),
    klic({akcija:'nacini'})
  ]).then(function(r){
    pokazi('nalagam', false);
    if(r[0].error || !r[0].data || r[1].error){ $('nalagam').classList.remove('hidden'); $('nalagam').innerHTML = 'Podatkov o naročnini ni bilo mogoče naložiti. Pokličite nas na <a href="tel:+38640326769">'+TEL+'</a>.'; return; }
    M = r[0].data; C = r[1].data; NACINI = r[2] && r[2].ok ? r[2] : {stripe:false, upn:false};
    privzetaIzbira();
    izrisiStanje(); izrisiUpn(); izrisiPakete(); izrisiSms(); izrisiZgodovino();
    var sp = sessionStorage.getItem('nar_sp'); sessionStorage.removeItem('nar_sp');
    if(sp==='preklic') sporoci('spPaket', 'Plačilo je bilo prekinjeno – nič ni bilo zaračunano.', false);
    if(sp==='narocnina') sporociStanje('Hvala! Plačilo je potrjeno, naročnina je aktivna. Račun prejmete po e-pošti.');
    if(sp==='sms') sporociStanje('Hvala! Dodatni SMS so dodani.');
    if(location.hash==='#sms' && !$('kartaSms').classList.contains('hidden')) $('kartaSms').scrollIntoView();
  });
}
function sporociStanje(t){ var d=document.createElement('div'); d.className='sporocilo ok'; d.setAttribute('role','status'); d.textContent=t; $('kartaStanje').appendChild(d); }

function placujeSamodejno(){ return M.samodejno && (M.status==='placuje' || M.status==='ustanovna'); }
function poDogovoru(){ return (M.status==='placuje' || M.status==='ustanovna') && !M.samodejno; }

function privzetaIzbira(){
  var pk = C.paketi || {};
  izb.paket = (M.paket && pk[M.paket] && M.status!=='poskus') ? M.paket : (pk.salon ? 'salon' : Object.keys(pk)[0]);
  izb.obdobje = M.obdobje==='letno' ? 'letno' : 'mesecno';
  izb.dodatni = (M.status!=='poskus' && M.dodatni) ? M.dodatni : predlogDodatnih(izb.paket);
}
function predlogDodatnih(paket){
  var p = C.paketi[paket]; if(!p || !(+p.dod>0)) return 0;
  return Math.max(0, (M.koledarji||1) - (+p.zap||0));
}

/* ───────── stanje ───────── */
function imePaketa(k){ return (C.paketi[k]||{}).ime || k || ''; }
function izrisiStanje(){
  var h='', zn='', gumbi='';
  var st=M.status, obd = M.obdobje==='letno' ? 'letno' : 'mesečno';
  var caka = (M.cakajoca||[]).filter(function(p){ return p.vrsta==='narocnina'; })[0];
  if(st==='poskus' && M.preizkus_do){
    var n = dniDo(M.preizkus_do), kdaj = n>1?'še '+n+' dni':(n===1?'še 1 dan':(n===0?'danes je zadnji dan':'izteka se'));
    zn='<span class="znacka">Brezplačni preizkus</span>';
    h='<p>Preizkus traja do <b>'+datum(M.preizkus_do)+'</b> ('+kdaj+'). Da bodo stranke lahko naročale tudi po tem, izberite paket.'
      +(NACINI.stripe?' Če plačate s kartico že zdaj, bo prvo plačilo šele po koncu preizkusa.':'')+'</p>';
  } else if(st==='poskus'){
    zn='<span class="znacka">Brez časovne omejitve</span>'; h='<p>Uporaba je trenutno brezplačna po dogovoru.</p>';
  } else if(st==='neaktiven'){
    zn='<span class="znacka err">Spletno naročanje je izklopljeno</span>';
    h='<p>Preizkus ali naročnina je potekla, zato se stranke ne morejo naročiti. Izberite paket – spletno naročanje se vklopi takoj po plačilu s kartico ali ob naročilu položnice UPN.'
      +(M.izbris_do?' Podatke hranimo do <b>'+datum(M.izbris_do)+'</b>.':'')+'</p>';
  } else if(poDogovoru()){
    zn='<span class="znacka ok">Aktivna naročnina</span>';
    h='<p>Paket <b>'+esc(imePaketa(M.paket))+'</b> po dogovoru'+(st==='ustanovna'?' (ustanovna cena)':'')+'. Za spremembo paketa nas pokličite na <a href="tel:+38640326769">'+TEL+'</a> ali pišite na <a href="mailto:info@slotbee.si">info@slotbee.si</a>.</p>';
  } else if(M.nacin==='stripe'){
    var dodTxt = M.dodatni ? ' + '+M.dodatni+' dodatni koledar'+(M.dodatni===1?'':(M.dodatni===2?'ja':'ji')) : '';
    if(M.stripe_status==='past_due'){
      zn='<span class="znacka err">Plačilo ni uspelo</span>';
      h='<p>Zadnjega plačila za paket <b>'+esc(imePaketa(M.paket))+'</b> ni bilo mogoče izvesti. Posodobite kartico – plačilo bomo samodejno poskusili znova.</p>';
    } else if(M.odpoved_ob_koncu){
      zn='<span class="znacka">Odpovedano</span>';
      h='<p>Naročnina je odpovedana in velja do <b>'+datum(M.placano_do)+'</b>. Nato se spletno naročanje izklopi. Odpoved lahko prekličete.</p>';
    } else {
      zn='<span class="znacka ok">Aktivna naročnina</span>';
      h='<p>Paket <b>'+esc(imePaketa(M.paket))+'</b>'+dodTxt+' · '+obd+' · kartica/SEPA. '
        +(M.stripe_status==='trialing'?'Prvo plačilo':'Naslednje plačilo')+': <b>'+datum(M.placano_do)+'</b>.</p>';
    }
    if(M.lastnik) gumbi='<button class="gumb svetel mali" type="button" id="gPortal">'+(M.odpoved_ob_koncu?'Prekliči odpoved':'Kartica, računi in odpoved')+'</button>';
  } else if(M.nacin==='upn'){
    zn = caka && caka.aktiviral ? '<span class="znacka">Čaka na plačilo</span>' : '<span class="znacka ok">Aktivna naročnina</span>';
    h='<p>Paket <b>'+esc(imePaketa(M.paket))+'</b> · '+obd+' · plačilo z UPN. '
      +(caka && caka.aktiviral ? 'Spletno naročanje je vklopljeno – plačajte položnico do <b>'+datum(caka.rok)+'</b>.'
        : 'Plačano do <b>'+datum(M.placano_do)+'</b>.'+(M.odpoved_ob_koncu?' Naročnina se ne bo podaljšala.':' Položnico za naslednje obdobje prejmete 7 dni prej.'))+'</p>';
    if(M.lastnik && !(caka && caka.aktiviral))
      gumbi='<button class="gumb svetel mali" type="button" id="gUpnOdpoved">'+(M.odpoved_ob_koncu?'Vseeno podaljšuj':'Ne podaljšuj')+'</button>';
  }
  if(!M.lastnik) h+='<p style="color:var(--muted);font-size:.9rem">Paket in plačilo ureja lastnik računa.</p>';
  $('kartaStanje').innerHTML='<div class="stanje"><div class="vsebina">'+zn+h+'</div>'+(gumbi?'<div class="gumbi-v">'+gumbi+'</div>':'')+'</div><div class="sporocilo" id="spStanje" role="status"></div>';
  pokazi('kartaStanje', true);
  var gp=$('gPortal'); if(gp) gp.addEventListener('click', function(){
    gp.disabled=true; klic({akcija:'portal', salon:SALON.id}).then(function(r){
      if(r.ok && r.url){ location.href=r.url; return; } gp.disabled=false; sporoci('spStanje', esc(r.napaka||'Ni uspelo.'), false);
    });
  });
  var go=$('gUpnOdpoved'); if(go) go.addEventListener('click', function(){
    var odp=!M.odpoved_ob_koncu;
    if(odp && !confirm('Naročnina velja do '+datum(M.placano_do)+', nato se spletno naročanje izklopi. Nadaljujem?')) return;
    go.disabled=true; sb.rpc('app_upn_odpoved',{s:SALON.id, p_odpoved:odp}).then(function(r){
      if(r.error||!r.data||!r.data.ok){ go.disabled=false; sporoci('spStanje', esc((r.data&&r.data.napaka)||'Ni uspelo.'), false); return; }
      nalozi();
    });
  });
}

/* ───────── UPN položnica ───────── */
var ISO2 = {'Č':0xC8,'č':0xE8,'Š':0xA9,'š':0xB9,'Ž':0xAE,'ž':0xBE,'Ć':0xC6,'ć':0xE6,'Đ':0xD0,'đ':0xF0,'€':0x45};
function v8859(s){ return Array.prototype.map.call(String(s||''), function(ch){ var c=ch.charCodeAt(0); if(ISO2[ch]) return String.fromCharCode(ISO2[ch]); return c<256 ? ch : '?'; }).join(''); }
function razdeliNaslov(n){ var d=String(n||'').split(','); var kraj=d.length>1?d.pop().trim():''; return [d.join(',').trim(), kraj]; }
/* UPN QR (standard ZBS): 19 polj + kontrolna vsota, ISO 8859-2, QR verzija 15, popravek napak M */
function upnBesedilo(pl, iz){
  var pr = razdeliNaslov(iz.naslov), cut = function(s,n){ return String(s||'').slice(0,n); };
  var zn = String(Math.round(Number(pl.znesek)*100)).padStart(11,'0');
  var rok = pl.rok ? String(pl.rok).slice(0,10).split('-').reverse().join('.') : '';
  var polja = ['UPNQR','','','','', '', '', '', zn, '', '', 'OTHR', cut(pl.namen,42), rok,
    String(iz.iban||'').replace(/\s/g,''), String(pl.sklic||'').replace(/\s/g,''), cut(iz.naziv,33), cut(pr[0],33), cut(pr[1],33)];
  var t = v8859(polja.join('\n') + '\n');
  t = t + String(t.length).padStart(3,'0') + '\n';
  while(t.length < 411) t += ' ';
  return t;
}
function izrisiUpn(){
  var pl = (M.cakajoca||[])[0];
  if(!pl || !C.izdajatelj || !C.izdajatelj.iban){ pokazi('kartaUpn', false); return; }
  var iz=C.izdajatelj, iban=String(iz.iban).replace(/(.{4})/g,'$1 ').trim();
  var kop=function(v){ return ' <button class="kopiraj ne-tiskaj" type="button" data-kopiraj="'+esc(v)+'">Kopiraj</button>'; };
  $('upnUvod').innerHTML = pl.vrsta==='sms'
    ? 'Dodatne SMS dodamo takoj, ko prejmemo plačilo (običajno v 1–2 delovnih dneh).'
    : (pl.aktiviral ? 'Spletno naročanje je vklopljeno. Plačajte do roka z mobilno banko (QR koda) ali v spletni banki.'
       : 'Plačajte z mobilno banko (skenirajte QR kodo) ali v spletni banki s spodnjimi podatki.');
  $('upnPodatki').innerHTML =
    '<tr><td>Prejemnik</td><td>'+esc(iz.naziv)+'<br><span style="font-weight:400">'+esc(iz.naslov)+'</span></td></tr>'
   +'<tr><td>IBAN</td><td>'+esc(iban)+kop(iban.replace(/\s/g,''))+'</td></tr>'
   +'<tr><td>Sklic</td><td>'+esc(pl.sklic)+kop(pl.sklic)+'</td></tr>'
   +'<tr><td>Znesek</td><td>'+EUR.format(+pl.znesek)+'</td></tr>'
   +'<tr><td>Namen</td><td>'+esc(pl.namen)+'</td></tr>'
   +'<tr><td>Koda namena</td><td>OTHR</td></tr>'
   +'<tr><td>Rok plačila</td><td>'+datum(pl.rok)+'</td></tr>';
  try{
    var qr = qrcode(15,'M'); qr.addData(upnBesedilo(pl, iz),'Byte'); qr.make();
    $('upnQr').innerHTML = qr.createSvgTag({cellSize:3, margin:12, scalable:true});
  }catch(e){ $('upnQr').innerHTML='<p>QR kode ni bilo mogoče pripraviti – uporabite podatke levo.</p>'; }
  $('upnPodatki').querySelectorAll('[data-kopiraj]').forEach(function(b){
    b.addEventListener('click', function(){ try{ navigator.clipboard.writeText(b.getAttribute('data-kopiraj')); b.textContent='Kopirano'; setTimeout(function(){ b.textContent='Kopiraj'; },1500); }catch(e){} });
  });
  $('gPosljiUpn').onclick = function(){
    var g=this; g.disabled=true;
    klic({akcija:'upn_ponovno', salon:SALON.id, id:pl.id}).then(function(r){ g.disabled=false;
      sporoci('spUpn', r.ok?'Položnica je poslana na e-pošto.':esc(r.napaka||'Pošiljanje ni uspelo.'), !!r.ok); });
  };
  pokazi('gPosljiUpn', !!M.lastnik);
  pokazi('kartaUpn', true);
}
$('gNatisni').addEventListener('click', function(){ window.print(); });

/* ───────── paketi ───────── */
function kol(n){ n=+n; var m=n%100; return n+' '+(m===1?'koledar':(m===2?'koledarja':(m===3||m===4?'koledarji':'koledarjev'))); }
function kolAkt(n){ n=+n; var m=n%100; return n+' '+(m===1?'aktiven koledar':(m===2?'aktivna koledarja':(m===3||m===4?'aktivne koledarje':'aktivnih koledarjev'))); }
function koledarjiOpis(p){ var z=+p.zap||0; return z===0 ? 'Neomejeno koledarjev (zaposlenih)' : kol(z)+(+p.dod>0?' + dodatni po '+EUR.format(+p.dod):''); }
function cenaPaketa(k, obd, dod){ var p=C.paketi[k]; if(!p) return 0; var e = obd==='letno' ? (+p.cena_letno + (dod||0)*(+p.dod_letno)) : (+p.cena + (dod||0)*(+p.dod)); return Math.round(e*100)/100; }
function izrisiPakete(){
  var vidno = M.lastnik && !poDogovoru();
  pokazi('kartaPaket', vidno); if(!vidno) return;
  var stripeAkt = !!M.stripe;
  $('paketNaslov').textContent = (placujeSamodejno() ? 'Zamenjajte paket' : 'Izberite paket');
  var red=['solo','salon','pro'].filter(function(k){ return C.paketi[k]; }).concat(Object.keys(C.paketi).filter(function(k){ return ['solo','salon','pro'].indexOf(k)<0; }));
  $('paketi').innerHTML = red.map(function(k){
    var p=C.paketi[k], letno=izb.obdobje==='letno';
    var opoz = (+p.zap>0 && !(+p.dod>0) && (M.koledarji||1) > +p.zap) ? '<div class="opoz">Imate '+kolAkt(M.koledarji)+' – paket vključuje '+kol(p.zap)+'.</div>' : '';
    return '<button type="button" class="paket" role="radio" data-paket="'+k+'" aria-checked="'+(izb.paket===k)+'">'
      +((placujeSamodejno() && M.paket===k)?'<span class="trenutni">Vaš paket</span>':'')
      +'<span class="ime">'+esc(p.ime)+'</span>'
      +'<span class="cena">'+EUR.format(letno?+p.cena_letno:+p.cena)+' <small>/ '+(letno?'leto':'mesec')+'</small></span>'
      +(letno?'<span class="pod" style="margin:0;font-size:.82rem">'+EUR.format(+p.cena_letno/12)+' na mesec</span>':'')
      +'<ul><li>'+koledarjiOpis(p)+'</li><li>'+(+p.sms)+' SMS na mesec'+(+p.dodSms>0?' (+'+p.dodSms+' na dodatni koledar)':'')+'</li><li>Spletna stran za naročanje</li><li>Potrditve in opomniki</li></ul>'+opoz+'</button>';
  }).join('');
  $('paketi').querySelectorAll('[data-paket]').forEach(function(b){
    b.addEventListener('click', function(){ izb.paket=b.getAttribute('data-paket'); izb.dodatni = (M.paket===izb.paket && placujeSamodejno()) ? M.dodatni : predlogDodatnih(izb.paket); izrisiPakete(); });
  });
  document.querySelectorAll('[data-obd]').forEach(function(b){ b.setAttribute('aria-pressed', String(b.getAttribute('data-obd')===izb.obdobje)); });
  var p=C.paketi[izb.paket], imaDod=+p.dod>0;
  pokazi('dodatniVr', imaDod);
  if(imaDod){
    $('dodSt').textContent=izb.dodatni; $('dodMinus').disabled = izb.dodatni<=0; $('dodPlus').disabled = izb.dodatni>=30;
    $('dodatniCena').textContent = EUR.format(izb.obdobje==='letno'?+p.dod_letno:+p.dod)+' / '+(izb.obdobje==='letno'?'leto':'mesec')+' na koledar · skupaj '+kol((+p.zap||0)+izb.dodatni);
  }
  // načini plačila
  var mS=$('nacinStripe'), mU=$('nacinUpn'), iS=mS.querySelector('input'), iU=mU.querySelector('input');
  iS.disabled = !NACINI.stripe; mS.classList.toggle('ni', !NACINI.stripe);
  iU.disabled = !NACINI.upn || stripeAkt; mU.classList.toggle('ni', iU.disabled);
  mS.querySelector('span span').textContent = NACINI.stripe ? 'Samodejno vsak mesec ali leto. Račun po e-pošti.' : 'Trenutno ni na voljo.';
  mU.querySelector('span span').textContent = stripeAkt ? 'Najprej odpovejte naročnino s kartico.' : (NACINI.upn ? 'Položnico prejmete takoj in pred vsakim obdobjem. Rok 8 dni.' : 'Trenutno ni na voljo.');
  if(!document.querySelector('input[name="nacin"]:checked') || document.querySelector('input[name="nacin"]:checked').disabled){
    var priv = stripeAkt || M.nacin==='stripe' ? iS : (M.nacin==='upn' ? iU : (NACINI.stripe ? iS : iU));
    if(priv.disabled) priv = iS.disabled ? iU : iS;
    if(!priv.disabled) priv.checked=true;
  }
  if(stripeAkt){ $('soglasje').checked=true; $('soglasje').closest('label').classList.add('hidden'); }
  osveziPovzetek();
}
function nacin(){ var i=document.querySelector('input[name="nacin"]:checked'); return i && !i.disabled ? i.value : ''; }
function osveziPovzetek(){
  var zn = cenaPaketa(izb.paket, izb.obdobje, izb.dodatni), n = nacin(), stripeAkt = !!M.stripe;
  $('skupaj').textContent = EUR.format(zn); $('skupajObd').textContent = izb.obdobje==='letno' ? '/ leto' : '/ mesec';
  var op='', gumb='Potrdi in plačaj';
  if(stripeAkt){
    var enako = izb.paket===M.paket && izb.obdobje===M.obdobje && izb.dodatni===(M.dodatni||0);
    gumb = 'Zamenjaj paket'; $('gPotrdi').disabled = enako;
    op = enako ? 'To je vaš trenutni paket.' : (M.stripe_status==='trialing' ? 'Sprememba velja takoj, prvo plačilo ostane '+datum(M.placano_do)+'.' : 'Razlika do konca obdobja se obračuna sorazmerno.');
  } else {
    $('gPotrdi').disabled = !n;
    if(n==='stripe'){
      gumb='Nadaljuj na plačilo';
      if(M.status==='poskus' && M.preizkus_do && dniDo(M.preizkus_do) >= 3) op='Kartico vnesete zdaj, prvo plačilo bo '+datum(M.preizkus_do)+' ob koncu preizkusa. Odpoveste kadarkoli.';
      else op='Plačilo v varnem oknu Stripe. Naročnina se podaljšuje samodejno, odpoveste kadarkoli.';
    } else if(n==='upn'){
      gumb='Naroči in prejmi položnico';
      op = (M.nacin==='upn' && M.status==='placuje' && !((M.cakajoca||[]).some(function(p){return p.aktiviral;})))
        ? 'Položnica za naslednje obdobje (od '+datum(M.placano_do ? (function(){var d=new Date(String(M.placano_do).slice(0,10)+'T00:00:00Z'); d.setUTCDate(d.getUTCDate()+1); return d.toISOString();})() : danes())+'). Nov paket začne veljati ob plačilu.'
        : 'Položnico prejmete takoj (tudi po e-pošti). Spletno naročanje ostane vklopljeno do roka plačila (8 dni).';
    }
  }
  $('gPotrdi').textContent = gumb; $('opomba').textContent = op;
}
document.querySelectorAll('[data-obd]').forEach(function(b){ b.addEventListener('click', function(){ izb.obdobje=b.getAttribute('data-obd'); izrisiPakete(); }); });
$('dodMinus').addEventListener('click', function(){ if(izb.dodatni>0){ izb.dodatni--; izrisiPakete(); } });
$('dodPlus').addEventListener('click', function(){ if(izb.dodatni<30){ izb.dodatni++; izrisiPakete(); } });
document.querySelectorAll('input[name="nacin"]').forEach(function(i){ i.addEventListener('change', osveziPovzetek); });
$('gPotrdi').addEventListener('click', function(){
  sporoci('spPaket','');
  var n = M.stripe ? 'stripe' : nacin();
  if(!n){ sporoci('spPaket','Izberite način plačila.', false); return; }
  if(!$('soglasje').checked){ sporoci('spPaket','Za nadaljevanje potrdite strinjanje s Splošnimi pogoji.', false); $('soglasje').focus(); return; }
  if(M.stripe && !confirm('Zamenjam paket na '+imePaketa(izb.paket)+' ('+EUR.format(cenaPaketa(izb.paket,izb.obdobje,izb.dodatni))+(izb.obdobje==='letno'?' / leto':' / mesec')+')?')) return;
  var g=$('gPotrdi'), t=g.textContent; g.disabled=true; g.textContent='Pripravljam …';
  klic({akcija:'narocnina', salon:SALON.id, paket:izb.paket, obdobje:izb.obdobje, dodatni:izb.dodatni, nacin:n}).then(function(r){
    if(r.ok && r.url){ location.href = r.url; return; }
    g.disabled=false; g.textContent=t;
    if(!r.ok){ sporoci('spPaket', esc(r.napaka||'Naročilo ni uspelo.')+' Pomoč: <a href="tel:+38640326769">'+TEL+'</a>.', false); return; }
    if(r.zamenjano){ nalozi().then(function(){ sporociStanje('Paket je zamenjan.'); }); return; }
    nalozi().then(function(){
      sporoci('spUpn', (r.poslano?'Položnico smo poslali tudi na e-pošto. ':'')+(r.vklopljeno?'Spletno naročanje je vklopljeno do roka plačila.':''), true);
      $('kartaUpn').scrollIntoView({behavior:'smooth', block:'start'});
    });
  });
});

/* ───────── SMS ───────── */
function izrisiSms(){
  pokazi('kartaSms', true);
  var por=+M.sms_mesec||0, kv=+M.sms_kvota||0, zal=+M.sms_dobroimetje||0, pct=0;
  if(M.status==='poskus' && M.preizkus_do){
    var u=+M.sms_preizkus||0; pct=Math.min(100, Math.round(100*u/Math.max(1,kv)));
    $('smsStanje').innerHTML='V preizkusu je porabljenih <b>'+u+' od '+kv+'</b> SMS. Ko izberete paket, dobite SMS paketa in lahko kupite dodatne.';
  } else if(placujeSamodejno()){
    pct=Math.min(100, Math.round(100*por/Math.max(1,kv)));
    $('smsStanje').innerHTML='Ta mesec: <b>'+por+' od '+kv+'</b> SMS v paketu · kupljenih na zalogi: <b>'+zal+'</b>.'
      +(por>=kv && zal===0 ? ' <span style="color:#7a2a1d;font-weight:600">SMS so porabljeni – potrditve in opomniki gredo samo po e-pošti.</span>' : '');
  } else {
    $('smsStanje').innerHTML='Ta mesec poslanih: <b>'+por+'</b> SMS.';
  }
  $('smsTrak').style.width=pct+'%';
  var nakup = M.lastnik && placujeSamodejno() && (C.sms_paketi||[]).length && (NACINI.stripe || NACINI.upn);
  pokazi('smsNakup', !!nakup); if(!nakup) return;
  var sd=+C.sms_paketi[0].cena/+C.sms_paketi[0].sms;
  $('smsPaketi').innerHTML = C.sms_paketi.map(function(p){
    var cena1=+p.cena/+p.sms, prih=Math.round((1-cena1/sd)*100);
    return '<button type="button" class="sms-paket" role="radio" data-sms="'+p.sms+'" aria-checked="'+(smsIzb===+p.sms)+'"><b>'+p.sms+' SMS</b><span>'+EUR.format(+p.cena)+(prih>=5?' · '+prih+' % ceneje':'')+'</span></button>';
  }).join('');
  $('smsPaketi').querySelectorAll('[data-sms]').forEach(function(b){ b.addEventListener('click', function(){ smsIzb=+b.getAttribute('data-sms'); izrisiSms(); }); });
  var iS=$('smsNacinStripe').querySelector('input'), iU=$('smsNacinUpn').querySelector('input');
  iS.disabled=!NACINI.stripe; $('smsNacinStripe').classList.toggle('ni', iS.disabled);
  iU.disabled=!NACINI.upn; $('smsNacinUpn').classList.toggle('ni', iU.disabled);
  if(!document.querySelector('input[name="smsNacin"]:checked')){ (iS.disabled?iU:iS).checked=true; }
}
$('gSms').addEventListener('click', function(){
  sporoci('spSms','');
  var i=document.querySelector('input[name="smsNacin"]:checked');
  if(!smsIzb){ sporoci('spSms','Izberite količino SMS.', false); return; }
  if(!i){ sporoci('spSms','Izberite način plačila.', false); return; }
  var g=this, t=g.textContent; g.disabled=true; g.textContent='Pripravljam …';
  klic({akcija:'sms', salon:SALON.id, sms:smsIzb, nacin:i.value}).then(function(r){
    if(r.ok && r.url){ location.href=r.url; return; }
    g.disabled=false; g.textContent=t;
    if(!r.ok){ sporoci('spSms', esc(r.napaka||'Nakup ni uspel.'), false); return; }
    nalozi().then(function(){ sporoci('spUpn', 'Položnica za SMS je pripravljena'+(r.poslano?' in poslana na e-pošto':'')+'. SMS dodamo ob prejemu plačila.', true); $('kartaUpn').scrollIntoView({behavior:'smooth'}); });
  });
});

/* ───────── zgodovina ───────── */
var STATUS = {placano:'plačano', preklicano:'preklicano', poteklo:'neplačano', neuspesno:'ni uspelo'};
function izrisiZgodovino(){
  var v=M.placila||[]; pokazi('kartaZgod', v.length>0); if(!v.length) return;
  $('zgodovina').innerHTML = v.map(function(p){
    var opis = p.vrsta==='sms' ? 'Dodatni SMS ('+p.sms+')' : 'Paket '+esc(imePaketa(p.paket))+(p.obdobje==='letno'?', letno':', mesečno')+(p.obdobje_od?'<br><small style="color:var(--muted)">'+datum(p.obdobje_od)+' – '+datum(p.obdobje_do)+'</small>':'');
    return '<tr><td>'+datum(p.placano_dne||p.ustvarjeno)+'</td><td>'+opis+(p.status!=='placano'?' <small style="color:var(--muted)">('+(STATUS[p.status]||p.status)+')</small>':'')+'</td>'
      +'<td>'+(p.nacin==='stripe'?'kartica/SEPA':(p.nacin==='upn'?'UPN':'po dogovoru'))+'</td><td class="d">'+EUR.format(+p.znesek)+'</td>'
      +'<td>'+(p.racun_url?'<a href="'+esc(p.racun_url)+'" target="_blank" rel="noopener">Odpri</a>':'<span style="color:var(--muted)">po e-pošti</span>')+'</td></tr>';
  }).join('');
}
})();
