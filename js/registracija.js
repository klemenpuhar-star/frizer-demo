/* Slotbee – samostojna registracija salona (registracija.html), 10. 12. 2026 */
(function () {
  'use strict';
  var URL_FN = 'https://lzbmdmdtycgimqirzknu.supabase.co/functions/v1/registracija';
  var $ = function (id) { return document.getElementById(id); };
  var NAPAKA_SPLOSNA = 'Prišlo je do napake. Poskusite znova ali pišite na info@slotbee.si.';

  function klic(telo) {
    return fetch(URL_FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(telo) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, napaka: NAPAKA_SPLOSNA }; }); })
      .catch(function () { return { ok: false, napaka: 'Ni povezave. Preverite internet in poskusite znova.' }; });
  }
  function pokazi(id) {
    ['obrazec', 'poslano', 'geslo', 'koncano', 'neveljavno'].forEach(function (x) { $(x).classList.toggle('hidden', x !== id); });
  }
  function datumSI(iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return (+p[2]) + '. ' + (+p[1]) + '. ' + p[0]; }

  /* naslov strani iz imena: "Frizerstvo Ana" → "frizerstvo-ana" */
  function vSlug(t) {
    return String(t || '').toLowerCase()
      .replace(/[čć]/g, 'c').replace(/š/g, 's').replace(/ž/g, 'z').replace(/đ/g, 'd')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  }
  var slugRocno = false;
  function prikaziPovezavo() { $('r-pov-slug').textContent = $('r-slug').value || 'vas-salon'; }
  function odpriSlug() { $('r-slug-polje').classList.remove('hidden'); $('r-pov').classList.add('hidden'); }
  $('r-pov-uredi').addEventListener('click', function () { odpriSlug(); $('r-slug').focus(); });
  $('r-salon').addEventListener('input', function () { if (!slugRocno) $('r-slug').value = vSlug($('r-salon').value); prikaziPovezavo(); });
  $('r-slug').addEventListener('input', function () {
    slugRocno = true;
    var v = $('r-slug').value.toLowerCase().replace(/[čć]/g, 'c').replace(/š/g, 's').replace(/ž/g, 'z').replace(/đ/g, 'd').replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-{2,}/g, '-');
    if (v !== $('r-slug').value) $('r-slug').value = v;
  });

  /* napaka polja izgine, ko ga uporabnik popravi */
  [['r-salon','ime_salona'],['r-tip','tip'],['r-slug','slug'],['r-ime','ime'],['r-email','email'],['r-soglasje','soglasje']].forEach(function (x) {
    var el = $(x[0]); if (!el) return;
    el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', function () {
      el.removeAttribute('aria-invalid'); var n = document.querySelector('[data-napaka="' + x[1] + '"]'); if (n) n.textContent = '';
      if (x[1] === 'slug') $('r-naslov').classList.remove('slabo');
    });
  });
  function pocistiNapake() {
    document.querySelectorAll('[data-napaka]').forEach(function (e) { e.textContent = ''; });
    document.querySelectorAll('[aria-invalid]').forEach(function (e) { e.removeAttribute('aria-invalid'); });
    $('r-naslov').classList.remove('slabo');
    $('r-err').classList.add('hidden');
  }
  function napakaPolja(polje, besedilo) {
    var el = document.querySelector('[data-napaka="' + polje + '"]');
    var vnos = { ime_salona: 'r-salon', tip: 'r-tip', slug: 'r-slug', ime: 'r-ime', email: 'r-email', soglasje: 'r-soglasje' }[polje];
    if (el) el.textContent = besedilo;
    if (vnos) { $(vnos).setAttribute('aria-invalid', 'true'); if (polje === 'slug') { odpriSlug(); $('r-naslov').classList.add('slabo'); } }
    return vnos;
  }
  function splosnaNapaka(id, t) { var e = $(id); e.textContent = t; e.classList.remove('hidden'); }

  /* ── 1. oddaja obrazca ── */
  $('obrazec').addEventListener('submit', function (e) {
    e.preventDefault();
    pocistiNapake();
    var p = {
      akcija: 'oddaj',
      ime_salona: $('r-salon').value.trim(), tip: $('r-tip').value === 'drugo' ? '' : $('r-tip').value,
      slug: $('r-slug').value.trim(), ime: $('r-ime').value.trim(), telefon: $('r-tel').value.trim(),
      email: $('r-email').value.trim(), soglasje: $('r-soglasje').checked, web: $('r-web').value
    };
    var prvi = null, zabelezi = function (polje, t) { var v = napakaPolja(polje, t); if (!prvi) prvi = v; };
    if (p.ime_salona.length < 2) zabelezi('ime_salona', 'Vpišite ime salona ali podjetja.');
    if (!$('r-tip').value) zabelezi('tip', 'Izberite dejavnost.');
    if (p.ime_salona.length >= 2 && (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug) || p.slug.length < 3)) zabelezi('slug', 'Povezava naj ima vsaj 3 znake: male črke, številke in vezaji.');
    if (p.ime.length < 2) zabelezi('ime', 'Vpišite svoje ime in priimek.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) zabelezi('email', 'E-poštni naslov ni pravilen.');
    if (!p.soglasje) zabelezi('soglasje', 'Za registracijo potrdite splošne pogoje.');
    if (prvi) { $(prvi).focus(); return; }

    var g = $('r-gumb'), t = g.innerHTML; g.disabled = true; g.textContent = 'Pošiljam …';
    klic(p).then(function (r) {
      g.disabled = false; g.innerHTML = t;
      if (r && r.ok) { $('p-email').textContent = r.email || p.email; pokazi('poslano'); window.scrollTo(0, 0); return; }
      if (r && r.polje) { var v = napakaPolja(r.polje, r.napaka); if (v) $(v).focus(); return; }
      splosnaNapaka('r-err', (r && r.napaka) || NAPAKA_SPLOSNA);
    });
  });

  /* ── 2. povezava iz e-pošte ── */
  var zeton = new URLSearchParams(location.search).get('t');
  function neveljavno(vrsta, slug) {
    if (vrsta === 'potrjeno') {
      $('n-naslov').textContent = 'Registracija je že potrjena';
      $('n-besedilo').textContent = 'Vaša stran za naročanje že obstaja' + (slug ? ' (slotbee.si/' + slug + ')' : '') + '. Prijavite se z e-pošto in geslom.';
      $('n-gumb').textContent = 'Prijava'; $('n-gumb').href = '/admin';
    } else if (vrsta === 'poteklo') {
      $('n-naslov').textContent = 'Povezava je potekla';
      $('n-besedilo').textContent = 'Povezava za potrditev velja 48 ur. Registrirajte se znova – traja le minuto.';
    }
    pokazi('neveljavno');
  }
  if (zeton) {
    if (history.replaceState) history.replaceState(null, '', location.pathname);   // žeton ne ostane v naslovu
    pokazi('');
    klic({ akcija: 'preveri', t: zeton }).then(function (r) {
      if (!r || !r.ok) { neveljavno(r && r.napaka, r && r.slug); return; }
      $('g-salon').textContent = r.ime_salona; $('g-email').textContent = r.email; $('g-user').value = r.email;
      pokazi('geslo'); $('g-1').focus();
    });
  }

  /* ── 3. geslo → salon ── */
  $('geslo').addEventListener('submit', function (e) {
    e.preventDefault();
    $('g-err').classList.add('hidden');
    var g1 = $('g-1').value, g2 = $('g-2').value;
    if (g1.length < 8) { splosnaNapaka('g-err', 'Geslo naj ima vsaj 8 znakov.'); $('g-1').focus(); return; }
    if (g1 !== g2) { splosnaNapaka('g-err', 'Gesli se ne ujemata.'); $('g-2').focus(); return; }
    var b = $('g-gumb'), t = b.innerHTML; b.disabled = true; b.textContent = 'Pripravljam stran …';
    klic({ akcija: 'potrdi', t: zeton, geslo: g1 }).then(function (r) {
      b.disabled = false; b.innerHTML = t;
      if (!r || !r.ok) { splosnaNapaka('g-err', (r && r.napaka) || NAPAKA_SPLOSNA); return; }
      var url = location.origin + '/' + r.slug;
      $('k-url').textContent = url.replace(/^https?:\/\//, ''); $('k-url').href = url;
      $('k-do').textContent = datumSI(r.preizkus_do);
      pokazi('koncano'); window.scrollTo(0, 0);
    });
  });
})();
