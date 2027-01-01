/* The admin panel's „Hammer+” tab, the money part: the packs of młotki (PUT shop/packs – the same setting the launcher
   reads), the owner's offers for real money (src/web/offersadmin.js) and the subscriptions people hold. Uses the
   helpers admin.js gives (window.HSAdmin). */
(function () {
  'use strict';
  var A = window.HSAdmin;
  var $ = function (id) { return document.getElementById(id); };
  if (!A || !$('offers-card')) return;
  var el = A.el;
  var pl = function (n) { return Number(n).toLocaleString('pl-PL'); };
  var zl = function (grosze) { return (Number(grosze) / 100).toFixed(2); };
  /** „19,99” / „19.99” / „19” → grosze (whole) | NaN */
  var grosze = function (text) {
    var n = Number(String(text).trim().replace(',', '.'));
    return String(text).trim() === '' || !isFinite(n) ? NaN : Math.round(n * 100);
  };
  var state = { packs: null, offers: null, editing: null, things: [], iconPic: null, bannerPic: null, iconUrl: null, bannerUrl: null };

  // ───────────── Paczki młotków 🔨 (Stripe) ─────────────
  function packRow(p, currency, canEdit) {
    var row = el('div', { class: 'plan-row pack-row' }, [
      el('label', {}, ['Ile młotków', el('input', { type: 'number', min: '10', max: '1000000', step: '1', required: '', value: p.hammers ? String(p.hammers) : '', 'data-k': 'hammers', placeholder: 'np. 1000', inputmode: 'numeric' })]),
      el('label', {}, ['Cena (' + String(currency).toUpperCase() + ')', el('input', { type: 'text', required: '', value: p.price ? zl(p.price) : '', 'data-k': 'price', placeholder: '10.00', inputmode: 'decimal', autocomplete: 'off' })]),
      el('label', {}, ['Znaczek (opcjonalnie)', el('input', { type: 'text', maxlength: '24', value: p.badge || '', 'data-k': 'badge', placeholder: 'np. Najlepsza cena', autocomplete: 'off' })]),
      el('span', { class: 'muted small shop-pack-bonus', 'data-k': 'bonus' }),
      el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () { row.remove(); packHints(); } }),
    ]);
    row.querySelectorAll('input').forEach(function (i) { i.disabled = !canEdit; i.addEventListener('input', packHints); });
    row.querySelector('button').disabled = !canEdit;
    return row;
  }
  /** Beside each row: what one 1 zł buys there and how much more than the dearest pack (as the launcher counts it). */
  function packHints() {
    var rows = Array.prototype.slice.call($('shop-packs').children);
    var rates = rows.map(function (row) {
      var h = Number(row.querySelector('[data-k="hammers"]').value);
      var g = grosze(row.querySelector('[data-k="price"]').value);
      return h > 0 && g > 0 ? g / h : null;
    });
    var dearest = Math.max.apply(null, rates.filter(function (r) { return r != null; }).concat([0]));
    rows.forEach(function (row, i) {
      var box = row.querySelector('[data-k="bonus"]');
      var r = rates[i];
      if (r == null) { box.textContent = ''; return; }
      var bonus = Math.round((dearest / r - 1) * 100);
      box.textContent = pl(Math.round(100 / r)) + ' 🔨 za 1 zł' + (bonus > 0 ? ' · +' + bonus + '% młotków' : '');
    });
  }
  function loadPacks() {
    return A.api('GET', 'shop').then(function (r) {
      state.packs = r;
      var canEdit = Boolean(r.canEdit);
      $('packs-owner').hidden = canEdit;
      var box = $('shop-packs');
      box.textContent = '';
      r.packs.forEach(function (p) { box.appendChild(packRow(p, r.currency, canEdit)); });
      $('shop-packs-note').textContent = r.standardPacks ? 'To paczki standardowe.' : '';
      $('shop-pack-add').disabled = !canEdit;
      $('shop-packs-form').querySelector('button[type="submit"]').disabled = !canEdit;
      packHints();
    });
  }
  $('shop-pack-add').addEventListener('click', function () {
    if (!state.packs) return;
    $('shop-packs').appendChild(packRow({}, state.packs.currency, true));
    packHints();
  });
  $('shop-packs-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var bad = null;
    var packs = Array.prototype.map.call($('shop-packs').children, function (row) {
      var get = function (key) { return row.querySelector('[data-k="' + key + '"]').value; };
      var price = grosze(get('price'));
      if (!(price > 0) && !bad) bad = row.querySelector('[data-k="price"]');
      return { hammers: Number(get('hammers')), price: price, badge: get('badge').trim() };
    });
    if (bad) { A.toast('Cena paczki: kwota w złotych, np. 10.00.', true); bad.focus(); return; }
    A.busy(event.target, A.api('PUT', 'shop/packs', { packs: packs })).then(function () {
      A.toast(packs.length ? 'Paczki zapisane – launcher pokaże je w Sklepie.' : 'Wróciły paczki standardowe.');
      return loadPacks();
    }).catch(A.oops);
  });

  // ───────────── Oferty ─────────────
  var BILLING = function () { var c = document.querySelector('input[name="offer-billing"]:checked'); return c ? c.value : 'once'; };
  function thingName(key) {
    var t = (state.offers && state.offers.things || []).filter(function (x) { return x.key === key; })[0];
    return t ? t.name : key;
  }
  function givesText(o) {
    var parts = [];
    if (o.plus === 'days' && o.plusDays) parts.push('Hammer+ na ' + o.plusDays + ' ' + (Number(o.plusDays) === 1 ? 'dzień' : 'dni'));
    if (o.plus === 'forever') parts.push('Hammer+ na zawsze');
    if (o.plus === 'month') parts.push('Hammer+ na każdy opłacony miesiąc');
    if (o.hammers > 0) parts.push(pl(o.hammers) + ' 🔨' + (o.billing === 'month' ? ' co miesiąc' : ''));
    if (o.pass) parts.push('Battle pass' + (o.billing === 'month' ? ' co miesiąc' : ''));
    o.things.forEach(function (k) { parts.push(thingName(k)); });
    return parts.join(' + ');
  }
  /** The banner as the launcher draws it (views/shop.js): the picture or the gradient, the icon, the name, the price. */
  function banner(o) {
    var box = el('div', { class: 'offer-banner' + (o.bannerUrl ? ' has-picture' : '') });
    if (o.bannerUrl) box.style.setProperty('--offer-picture', 'url("' + o.bannerUrl + '")');
    box.style.setProperty('--offer-a', o.colors[0]);
    box.style.setProperty('--offer-b', o.colors[1]);
    var icon = o.iconUrl ? el('img', { class: 'offer-icon-img', src: o.iconUrl, alt: '' }) : el('span', { class: 'offer-icon-emoji', text: o.icon || '🎁' });
    box.appendChild(el('div', { class: 'offer-banner-body' }, [
      el('span', { class: 'offer-icon' + (o.iconBg === false ? ' bare' : '') }, [icon]),
      el('div', { class: 'offer-banner-text' }, [
        o.badge ? el('span', { class: 'offer-badge', text: o.badge }) : null,
        el('b', { class: 'offer-name', text: o.name || 'Nazwa oferty' }),
        el('span', { class: 'offer-line', text: o.line || givesText(o) || 'Krótki opis oferty' }),
        el('span', { class: 'offer-price' }, [el('b', { text: o.priceText || '—' }), o.billing === 'month' ? el('small', { text: ' / miesiąc' }) : null]),
      ]),
      el('span', { class: 'offer-buy', text: o.billing === 'month' ? 'Subskrybuj' : 'Kup teraz' }),
    ]));
    return box;
  }
  var currency = function () { return (state.offers && state.offers.currency) || 'pln'; };
  /** What the form holds now, in the shape the server takes. */
  function formValue() {
    return {
      name: $('offer-name').value.trim(), line: $('offer-line').value.trim(), badge: $('offer-badge').value.trim(), billing: BILLING(),
      price: grosze($('offer-price').value), order: $('offer-order').value.trim() === '' ? '' : Number($('offer-order').value),
      plus: $('offer-plus').value, plusDays: Number($('offer-days').value), hammers: Number($('offer-hammers').value || 0), pass: $('offer-pass').checked, things: state.things.slice(),
      icon: $('offer-icon').value.trim(), iconPic: state.iconPic, iconBg: $('offer-icon-bg').value !== 'none', bannerPic: state.bannerPic, colors: [$('offer-color-a').value, $('offer-color-b').value],
      active: $('offer-active').checked, featured: $('offer-featured').checked,
    };
  }
  function preview() {
    var f = formValue();
    var monthly = f.billing === 'month';
    // Hammer+ choices follow the kind of payment (a subscription gives it per month, one payment for days or forever)
    Array.prototype.forEach.call($('offer-plus').options, function (o) { o.disabled = monthly ? (o.value === 'days' || o.value === 'forever') : o.value === 'month'; });
    if ($('offer-plus').selectedOptions[0] && $('offer-plus').selectedOptions[0].disabled) $('offer-plus').value = monthly ? 'month' : 'none';
    f.plus = $('offer-plus').value;
    $('offer-days-row').hidden = f.plus !== 'days';
    $('offer-hammers-when').textContent = monthly ? '(co miesiąc)' : '(od razu)';
    $('offer-pass-when').textContent = f.pass && f.plus !== 'none' ? '– Hammer+ ma już w sobie złotą ścieżkę, więc battle pass przyda się tylko wtedy, gdy Hammer+ się skończy' : monthly ? '– z każdą płatnością: na trwający sezon, a kto go już ma, na następny' : '– złota ścieżka trwającego sezonu, a kto ją już ma, dostaje następny';
    $('offer-price-label').textContent = monthly ? 'Cena za miesiąc (zł)' : 'Cena (zł)';
    var d = state.offers;
    $('offer-price-hint').textContent = d ? 'Od ' + A.money(d.minimum, d.currency) + ' do ' + A.money(d.max, d.currency) + '. Ok. ' + (f.price > 0 ? pl(f.price) + ' 🔨 w paczkach (100 🔨 ≈ 1 zł).' : '100 🔨 ≈ 1 zł.') : '';
    f.priceText = f.price > 0 ? A.money(f.price, currency()) : '';
    f.iconUrl = state.iconUrl;
    f.bannerUrl = state.bannerUrl;
    var box = $('offer-preview');
    box.textContent = '';
    box.appendChild(banner(f));
    $('offer-gives').textContent = givesText(f) ? 'Daje: ' + givesText(f) + (monthly ? '. Rzeczy ze Sklepu – raz, przy pierwszej płatności.' : '.') : 'Oferta musi coś dawać: Hammer+, młotki, battle pass albo rzeczy ze Sklepu.';
    drawThings();
  }
  function drawThings() {
    var box = $('offer-things-chosen');
    box.textContent = '';
    state.things.forEach(function (key) {
      box.appendChild(el('span', { class: 'offer-thing' }, [thingName(key), el('button', { type: 'button', class: 'offer-thing-x', 'aria-label': 'Usuń: ' + thingName(key), text: '×', onclick: function () { state.things = state.things.filter(function (k) { return k !== key; }); preview(); } })]));
    });
    if (!state.things.length) box.appendChild(el('span', { class: 'muted small', text: 'Bez rzeczy ze Sklepu.' }));
    var max = (state.offers && state.offers.maxThings) || 6;
    $('offer-thing-add').disabled = state.things.length >= max;
  }
  function fillThingPicker() {
    var pick = $('offer-thing-pick');
    pick.textContent = '';
    (state.offers.things || []).filter(function (t) { return !t.over; }).forEach(function (t) { pick.appendChild(el('option', { value: t.key, text: t.name + (t.limited ? ' – ⏳ do ' + new Date(t.limited.until).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' }) : '') })); });
    $('offer-things-max').textContent = String(state.offers.maxThings);
  }
  function openForm(o) {
    state.editing = o ? o.id : null;
    state.things = o ? (o.things || []).slice() : [];
    state.iconPic = o ? o.iconPic || null : null;
    state.bannerPic = o ? o.bannerPic || null : null;
    state.iconUrl = o ? o.iconUrl || null : null;
    state.bannerUrl = o ? o.bannerUrl || null : null;
    $('offer-form').reset();
    $('offer-form-title').textContent = o ? 'Edycja: ' + o.name : 'Nowa oferta';
    $('offer-save').textContent = o ? 'Zapisz ofertę' : 'Dodaj ofertę';
    $('offer-name').value = o ? o.name : '';
    $('offer-line').value = o ? o.line || '' : '';
    $('offer-badge').value = o ? o.badge || '' : '';
    document.querySelectorAll('input[name="offer-billing"]').forEach(function (r) { r.checked = r.value === (o ? o.billing : 'once'); r.disabled = Boolean(o && o.sold); });
    $('offer-price').value = o ? zl(o.price) : '';
    $('offer-order').value = o ? String(o.order) : '';
    $('offer-plus').value = !o || !o.plus ? 'none' : o.plus.forever ? 'forever' : o.plus.monthly ? 'month' : 'days';
    $('offer-days').value = o && o.plus && o.plus.days ? String(o.plus.days) : '30';
    $('offer-hammers').value = o && o.hammers ? String(o.hammers) : '';
    $('offer-pass').checked = Boolean(o && o.pass);
    $('offer-icon').value = o ? o.icon || '' : '🎁';
    $('offer-icon-bg').value = o && o.iconBg === false ? 'none' : 'tile';
    var colors = (o && o.colors) || state.offers.defaultColors;
    $('offer-color-a').value = colors[0];
    $('offer-color-b').value = colors[1];
    $('offer-active').checked = o ? o.active : true;
    $('offer-featured').checked = o ? o.featured : false;
    $('offer-error').hidden = true;
    $('offer-form').hidden = false;
    preview();
    $('offer-name').focus();
  }
  function closeForm() {
    state.editing = null;
    $('offer-form').hidden = true;
  }
  function say(text) {
    $('offer-error').textContent = text;
    $('offer-error').hidden = !text;
  }

  // A picture → scaled in the browser first (an icon: a 256 px square PNG; a banner: at most 1500 px wide, at least 1.5×
  // wider than tall – cut from the middle – as a JPEG), then PUT offers/picture.
  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Tego pliku nie da się otworzyć jako obrazka.')); };
      img.src = url;
    });
  }
  function toBlob(canvas, type, quality) {
    return new Promise(function (resolve) { canvas.toBlob(resolve, type, quality); });
  }
  function scaled(img, kind) {
    var w = img.naturalWidth;
    var h = img.naturalHeight;
    var c = document.createElement('canvas');
    var ctx = c.getContext('2d');
    if (kind === 'icon') {
      var side = Math.min(w, h);
      c.width = c.height = Math.max(32, Math.min(256, side));
      ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, c.width, c.height);
      return toBlob(c, 'image/png').then(function (blob) { return { blob: blob, type: 'image/png' }; });
    }
    var cropH = Math.min(h, Math.floor(w / 1.5)); // at least 1.5× wider than tall
    var cropW = cropH * 3.2 < w ? Math.round(cropH * 3.2) : w; // and not wider than 3.2:1 (the launcher's banner)
    var outW = Math.max(480, Math.min(1500, cropW));
    c.width = outW;
    c.height = Math.max(120, Math.round(outW * cropH / cropW));
    ctx.drawImage(img, (w - cropW) / 2, (h - cropH) / 2, cropW, cropH, 0, 0, c.width, c.height);
    var tryQuality = function (q) {
      return toBlob(c, 'image/jpeg', q).then(function (blob) { return blob.size <= 1400 * 1024 || q <= 0.5 ? { blob: blob, type: 'image/jpeg' } : tryQuality(q - 0.12); });
    };
    return tryQuality(0.88);
  }
  function upload(kind, file) {
    if (!file) return;
    loadImage(file).then(function (img) {
      if (kind === 'banner' && (img.naturalWidth < 480 || img.naturalHeight < 120)) throw new Error('Baner: obrazek ma za mało pikseli – potrzeba co najmniej 480×120 (najlepiej 1200×400).');
      return scaled(img, kind);
    }).then(function (out) {
      return A.upload('offers/picture?kind=' + kind, out.blob, out.type);
    }).then(function (r) {
      if (kind === 'icon') { state.iconPic = r.file; state.iconUrl = r.url; } else { state.bannerPic = r.file; state.bannerUrl = r.url; }
      preview();
      A.toast(kind === 'icon' ? 'Ikona wgrana – zapisz ofertę.' : 'Baner wgrany – zapisz ofertę.');
    }).catch(function (err) { say(err.message); });
  }
  $('offer-icon-file').addEventListener('change', function (e) { upload('icon', e.target.files[0]); e.target.value = ''; });
  $('offer-banner-file').addEventListener('change', function (e) { upload('banner', e.target.files[0]); e.target.value = ''; });
  $('offer-icon-clear').addEventListener('click', function () { state.iconPic = null; state.iconUrl = null; preview(); });
  $('offer-banner-clear').addEventListener('click', function () { state.bannerPic = null; state.bannerUrl = null; preview(); });
  $('offer-thing-add').addEventListener('click', function () {
    var key = $('offer-thing-pick').value;
    if (key && state.things.indexOf(key) === -1) state.things.push(key);
    preview();
  });
  $('offer-form').addEventListener('input', function () { say(''); preview(); });
  $('offer-form').addEventListener('change', preview);
  $('offer-new').addEventListener('click', function () { if (state.offers) openForm(null); });
  $('offer-cancel').addEventListener('click', closeForm);
  $('offer-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var f = formValue();
    var d = state.offers;
    var wrong = !f.name ? ['Nazwij ofertę – tak zobaczą ją gracze.', 'offer-name']
      : !(f.price >= d.minimum && f.price <= d.max) ? ['Cena: od ' + A.money(d.minimum, d.currency) + ' do ' + A.money(d.max, d.currency) + ' – wpisz kwotę w złotych, np. 19.99.', 'offer-price']
        : f.plus === 'days' && !(Number.isInteger(f.plusDays) && f.plusDays >= 1 && f.plusDays <= 3650) ? ['Hammer+: liczba dni od 1 do 3650.', 'offer-days']
          : !(Number.isInteger(f.hammers) && f.hammers >= 0 && f.hammers <= d.maxHammers) ? ['Młotki: liczba od 0 do ' + pl(d.maxHammers) + '.', 'offer-hammers']
            : f.plus === 'none' && !f.hammers && !f.pass && !f.things.length ? ['Oferta musi coś dawać: Hammer+, młotki, battle pass albo rzeczy ze Sklepu.', 'offer-plus'] : null;
    if (wrong) { say(wrong[0]); $(wrong[1]).focus(); return; }
    var editing = state.editing;
    A.busy(event.target, editing ? A.api('PUT', 'offers/' + editing, f) : A.api('POST', 'offers', f)).then(function (r) {
      A.toast(editing ? 'Oferta zapisana – launcher pokaże ją w Sklepie.' : 'Oferta dodana' + (r.offer && r.offer.active ? ' – jest już w Sklepie launchera.' : ' – włącz „W sprzedaży”, gdy będzie gotowa.'));
      closeForm();
      draw(r);
    }, function (err) { say(err.message); }).catch(A.oops);
  });

  function offerRow(o, canEdit) {
    var toggle = function (key, label) {
      var box = el('input', { type: 'checkbox' });
      box.checked = Boolean(o[key]);
      box.disabled = !canEdit;
      box.addEventListener('change', function () {
        var body = {};
        body[key] = box.checked;
        A.api('PUT', 'offers/' + o.id, body).then(function (r) { A.toast(key === 'active' ? (box.checked ? 'W sprzedaży.' : 'Wycofana ze sprzedaży.') : box.checked ? 'Na banerze Sklepu.' : 'Zdjęta z banera.'); draw(r); }).catch(function (err) { box.checked = !box.checked; A.oops(err); });
      });
      return el('label', { class: 'check small' }, [box, ' ' + label]);
    };
    var look = Object.assign({}, o, { priceText: o.text, plus: !o.plus ? 'none' : o.plus.forever ? 'forever' : o.plus.monthly ? 'month' : 'days', plusDays: o.plus && o.plus.days });
    return el('div', { class: 'offer-row' + (o.active ? '' : ' off') }, [
      banner(look),
      el('div', { class: 'offer-row-info' }, [
        el('div', { class: 'offer-row-head' }, [
          el('b', { text: o.name }),
          el('span', { class: 'pill ' + (o.billing === 'month' ? 'gold' : ''), text: o.billing === 'month' ? 'Subskrypcja' : 'Jednorazowa' }),
          o.active && o.blocked ? el('span', { class: 'pill bad', title: o.blocked, text: 'Zdjęta – edycja limitowana' }) : o.active ? el('span', { class: 'pill ok', text: 'W sprzedaży' }) : el('span', { class: 'pill', text: 'Wyłączona' }),
          o.endsAt && !o.blocked ? el('span', { class: 'pill gold', title: 'Ma w sobie edycję limitowaną – znika razem z nią', text: '⏳ do ' + A.when(o.endsAt) }) : null,
          o.featured ? el('span', { class: 'pill warn', text: 'Na banerze' }) : null,
        ]),
        el('span', { class: 'muted small', text: 'Daje: ' + o.gives }),
        el('span', { class: 'muted small', text: 'Kupione: ' + (o.sold || 0) + (o.billing === 'month' ? ' · działających subskrypcji: ' + (o.subs || 0) : '') + ' · kolejność ' + o.order }),
        el('div', { class: 'row offer-row-actions' }, [
          toggle('active', 'W sprzedaży'),
          toggle('featured', 'Na banerze'),
          canEdit ? el('button', { class: 'btn small', type: 'button', text: 'Edytuj', onclick: function () { openForm(o); $('offer-form').scrollIntoView({ behavior: 'smooth', block: 'start' }); } }) : null,
          canEdit ? el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () {
            A.confirmBox('Usunąć ofertę „' + o.name + '”?', 'Zniknie z launchera. ' + (o.subs ? 'Działające subskrypcje (' + o.subs + ') nie znikną – odnawiają się dalej, dopóki ich nie anulujesz niżej albo gracz w launcherze.' : 'Kto ją kupił, zachowuje to, co dostał.')).then(function (yes) {
              if (!yes) return;
              A.api('DELETE', 'offers/' + o.id).then(function (r) { A.toast('Oferta usunięta.'); if (state.editing === o.id) closeForm(); draw(r); }).catch(A.oops);
            });
          } }) : null,
        ]),
      ]),
    ]);
  }

  // ───────────── Subskrypcje ─────────────
  var SUB_STATE = { active: ['Odnawia się', 'ok'], ending: ['Anulowana – do końca miesiąca', 'warn'], past_due: ['Płatność nie przeszła', 'bad'], ended: ['Zakończona', ''] };
  function subRow(s, canEdit) {
    var st = SUB_STATE[s.state] || [s.state, ''];
    var actions = [];
    if (canEdit && s.state === 'active') {
      actions.push(el('button', { class: 'btn small', type: 'button', text: 'Anuluj', onclick: function () {
        A.confirmBox('Anulować subskrypcję ' + s.nick + '?', '„' + s.name + '” zadziała do ' + (s.periodEnd ? A.when(s.periodEnd) : 'końca opłaconego miesiąca') + ' i więcej nic nie zostanie pobrane. Do tego dnia można ją wznowić.', 'Anuluj subskrypcję').then(function (yes) {
          if (yes) A.api('POST', 'subscriptions/' + encodeURIComponent(s.id) + '/cancel', {}).then(function (r) { A.toast('Anulowana – działa do końca opłaconego miesiąca.'); draw(r); }).catch(A.oops);
        });
      } }));
    }
    if (canEdit && s.state === 'ending') {
      actions.push(el('button', { class: 'btn small', type: 'button', text: 'Wznów', onclick: function () {
        A.api('POST', 'subscriptions/' + encodeURIComponent(s.id) + '/resume', {}).then(function (r) { A.toast('Wznowiona – odnowi się normalnie.'); draw(r); }).catch(A.oops);
      } }));
    }
    if (canEdit && s.state !== 'ended') {
      actions.push(el('button', { class: 'btn small danger', type: 'button', text: 'Zakończ teraz', onclick: function () {
        A.confirmBox('Zakończyć subskrypcję ' + s.nick + ' od razu?', 'Stripe zatrzyma ją teraz, bez zwrotu pieniędzy (zwrot zrobisz w panelu Stripe). Hammer+ i młotki, które już dostał, zostają.', 'Zakończ teraz').then(function (yes) {
          if (yes) A.api('POST', 'subscriptions/' + encodeURIComponent(s.id) + '/cancel', { now: true }).then(function (r) { A.toast('Subskrypcja zakończona.'); draw(r); }).catch(A.oops);
        });
      } }));
    }
    return el('tr', {}, [
      el('td', { class: 'mono', text: s.nick || '—' }),
      el('td', {}, [s.name, el('div', { class: 'muted small', text: s.gives })]),
      el('td', { class: 'nowrap', text: s.text }),
      el('td', {}, [el('span', { class: 'pill ' + st[1], text: st[0] })]),
      el('td', { class: 'nowrap muted small', text: s.periodEnd ? A.when(s.periodEnd) : '—' }),
      el('td', {}, [String(s.payments), el('div', { class: 'muted small', text: s.paidText })]),
      el('td', {}, [el('div', { class: 'row offer-sub-actions' }, actions)]),
    ]);
  }

  function draw(r) {
    state.offers = r;
    var canEdit = Boolean(r.canEdit);
    $('offers-owner').hidden = canEdit;
    $('offer-new').disabled = !canEdit;
    var setup = !r.ready ? 'Płatności kartą nie są jeszcze uruchomione (klucz Stripe i adres strony w .env) – oferty można przygotować, ale launcher pokaże je dopiero, gdy płatności zadziałają.'
      : !r.webhook ? 'Subskrypcje działają też bez webhooka Stripe (bot sprawdza je sam co kilka minut), ale z webhookiem odnowienia przychodzą od razu. W Stripe włącz zdarzenia: checkout.session.completed, invoice.paid, invoice.payment_failed, customer.subscription.updated, customer.subscription.deleted.' : '';
    $('offers-setup').textContent = setup;
    $('offers-setup').hidden = !setup;
    fillThingPicker();
    var list = $('offer-list');
    list.textContent = '';
    r.offers.forEach(function (o) { list.appendChild(offerRow(o, canEdit)); });
    if (!r.offers.length) list.appendChild(el('div', { class: 'empty-note' }, [el('b', { text: 'Nie ma jeszcze ofert.' }), el('span', { class: 'muted small', text: canEdit ? 'Kliknij „Nowa oferta” – np. „Pakiet startowy”: Hammer+ na 30 dni + 1000 🔨, albo subskrypcja „Hammer+ co miesiąc”.' : 'Oferty dodaje właściciel.' })]));
    var stats = $('subs-stats');
    stats.textContent = '';
    [[r.stats.running, 'działających subskrypcji'], [r.stats.renewing, 'odnawia się'], [r.stats.monthly, 'co miesiąc z subskrypcji'], [r.stats.sold, 'kupionych ofert']].forEach(function (x) {
      stats.appendChild(el('div', { class: 'stat' }, [el('b', { text: String(x[0]) }), el('span', { text: x[1] })]));
    });
    subsPager.load().catch(A.oops); // (its page and search stay – after a cancel the row shows its new state)
    if (!$('offer-form').hidden) preview();
  }
  // Every subscription, the newest first – a page at a time from the server, searched by nick (src/web/paging.js).
  var subsPager = A.pager({
    box: $('subs-list'), size: 25, cols: 7, fetch: A.served('subscriptions'), placeholder: 'Szukaj po nicku albo ofercie…', empty: 'Nikt nie ma jeszcze subskrypcji.',
    row: function (s) { return subRow(s, Boolean(state.offers && state.offers.canEdit)); },
  });
  function loadOffers() {
    return A.api('GET', 'offers').then(draw);
  }

  A.on('plus', function () { return Promise.all([loadPacks(), loadOffers()]); });
})();
