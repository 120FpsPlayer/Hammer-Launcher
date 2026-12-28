/* /admin – a calendar with the hour for every date field of the panel (the owner, 20 December: „żebym mógł wybrać
 * datę lepiej – taki kalendarz mi wyskakuje i godzina”). Each <input type="datetime-local"> keeps its value and can
 * still be typed into; beside it a gold calendar button, and a click on the field opens a popup in the panel's look:
 * the month with ‹ ›, the days (today ringed, the picked one lit, the past greyed out where the field wants the
 * future), the hour and the minute, quick picks where the field asks for them, „Gotowe”. Works the same in every
 * browser, a phone gets it as a sheet at the bottom. Loaded before admin.js – it uses window.HSDates.
 *
 * Field attributes: data-dt-future (no day before today, nothing earlier than now + a minute), data-dt-quick
 * („Za godzinę”, „Jutro 18:00”, „Za 3 dni”, „Za tydzień”…), data-dt-said="<id>" (an element that says the picked
 * time in words: „sobota, 26 grudnia 2026, 18:30 · za 5 dni i 3 godz.”).
 */
(function () {
  'use strict';
  var MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
  var MONTHS_OF = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
  var DAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
  var WEEK = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];
  var MINUTE = 60000;
  var HOUR = 60 * MINUTE;
  var DAY = 24 * HOUR;

  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  /** ms → the field's own text 'YYYY-MM-DDTHH:MM' in the browser's time (the minute, seconds dropped). */
  function local(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  /** The field's text → ms, or null when empty or unreadable. */
  function parse(text) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(text || ''));
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    return isNaN(d.getTime()) ? null : d.getTime();
  }
  /** „sobota, 26 grudnia 2026, 18:30” */
  function words(ms) {
    var d = new Date(ms);
    return DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS_OF[d.getMonth()] + ' ' + d.getFullYear() + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  /** „za 5 dni i 3 godz.”, „za 2 godz. i 15 min”, „za 4 min”, „to już minęło” */
  function until(ms, now) {
    var left = ms - (now || Date.now());
    if (left < MINUTE) return left > -MINUTE ? 'teraz' : 'to już minęło';
    var days = Math.floor(left / DAY);
    var hours = Math.floor((left % DAY) / HOUR);
    var minutes = Math.round((left % HOUR) / MINUTE);
    if (minutes === 60) { hours += 1; minutes = 0; }
    if (hours === 24) { days += 1; hours = 0; }
    if (days) return 'za ' + days + ' ' + (days === 1 ? 'dzień' : 'dni') + (hours ? ' i ' + hours + ' godz.' : '');
    if (hours) return 'za ' + hours + ' godz.' + (minutes ? ' i ' + minutes + ' min' : '');
    return 'za ' + minutes + ' min';
  }
  var startOfDay = function (ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
  var sameDay = function (a, b) { return a !== null && b !== null && startOfDay(a) === startOfDay(b); };
  /** The next full hour from now (+ hours). */
  function fullHour(hours) {
    var d = new Date(Date.now() + (hours || 0) * HOUR);
    if (d.getMinutes() || d.getSeconds() || d.getMilliseconds()) d.setHours(d.getHours() + 1);
    d.setMinutes(0, 0, 0);
    return d.getTime();
  }
  function at(daysAhead, hour, minute) {
    var d = new Date();
    d.setDate(d.getDate() + daysAhead);
    d.setHours(hour, minute || 0, 0, 0);
    return d.getTime();
  }

  function node(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) n.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  /** A small calendar drawn in SVG (no picture file, no inline style). */
  function icon() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    [['rect', { x: '3.5', y: '5', width: '17', height: '15.5', rx: '3' }], ['path', { d: 'M3.5 10h17M8 3v4M16 3v4' }], ['circle', { cx: '8.5', cy: '14.5', r: '1.2', class: 'dot' }], ['circle', { cx: '12', cy: '14.5', r: '1.2', class: 'dot' }], ['circle', { cx: '15.5', cy: '14.5', r: '1.2', class: 'dot' }]].forEach(function (p) {
      var e = document.createElementNS(ns, p[0]);
      Object.keys(p[1]).forEach(function (k) { e.setAttribute(k, p[1][k]); });
      svg.appendChild(e);
    });
    return svg;
  }

  var open = null; // the one popup shown now: { input, pop, close }
  var fields = new WeakMap(); // input → its controller

  function attach(input, options) {
    if (!input || fields.has(input)) return fields.get(input) || null;
    options = options || {};
    var future = options.future !== undefined ? options.future : input.hasAttribute('data-dt-future');
    var quick = options.quick !== undefined ? options.quick : input.hasAttribute('data-dt-quick');
    var saidId = options.said || input.getAttribute('data-dt-said');
    var said = saidId ? document.getElementById(saidId) : null;
    var label = (input.closest('label') && input.closest('label').firstChild && input.closest('label').firstChild.nodeType === 3 ? input.closest('label').firstChild.textContent.trim() : '') || 'data';

    var wrap = node('span', { class: 'dt' });
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    input.classList.add('dt-input');
    var button = node('button', { type: 'button', class: 'dt-open', 'aria-label': 'Kalendarz – ' + label, title: 'Wybierz w kalendarzu', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, [icon()]);
    wrap.appendChild(button);

    var view = null; // the first day of the month shown
    var pop = null;
    var parts = {};

    var value = function () { return parse(input.value); };
    var earliest = function () { return future ? Date.now() + MINUTE : null; };
    function set(ms, quiet) {
      var text = ms === null || ms === undefined ? '' : local(ms);
      if (input.value === text) { describe(); return; }
      input.value = text;
      describe();
      if (!quiet) {
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    function describe() {
      var ms = value();
      if (said) {
        said.textContent = ms === null ? (future ? 'Wybierz dzień i godzinę w kalendarzu.' : '') : words(ms) + ' · ' + until(ms);
        said.classList.toggle('bad', ms !== null && future && ms < Date.now() + MINUTE);
      }
      if (pop) draw();
    }

    function build() {
      parts.month = node('span', { class: 'dt-month', 'aria-live': 'polite' });
      parts.grid = node('div', { class: 'dt-grid', role: 'grid', 'aria-label': 'Dni miesiąca' });
      parts.hour = node('select', { class: 'dt-hour', 'aria-label': 'Godzina', onchange: function () { setTime(); } });
      parts.minute = node('select', { class: 'dt-minute', 'aria-label': 'Minuty', onchange: function () { setTime(); } });
      for (var h = 0; h < 24; h += 1) parts.hour.appendChild(node('option', { value: String(h), text: pad(h) }));
      parts.sum = node('span', { class: 'dt-sum' });
      var chips = null;
      if (quick) {
        var picks = [
          ['Za godzinę', function () { return fullHour(1); }],
          ['Dziś 20:00', function () { return new Date().getHours() < 19 ? at(0, 20) : null; }],
          ['Jutro 18:00', function () { return at(1, 18); }],
          ['Za 3 dni', function () { return fullHour(72); }],
          ['Za tydzień', function () { return fullHour(168); }],
          ['Za 2 tygodnie', function () { return fullHour(336); }],
        ];
        chips = node('div', { class: 'dt-quick', role: 'group', 'aria-label': 'Szybki wybór' }, picks.map(function (p) {
          var chip = node('button', { type: 'button', class: 'dt-chip', text: p[0], onclick: function () { var ms = p[1](); if (ms !== null) { set(ms); view = null; draw(); } } });
          parts.chips = (parts.chips || []).concat([[chip, p[1]]]);
          return chip;
        }));
      }
      pop = node('div', { class: 'dt-pop', role: 'dialog', 'aria-label': 'Wybierz datę i godzinę – ' + label, hidden: true }, [
        node('div', { class: 'dt-head' }, [
          node('button', { type: 'button', class: 'dt-prev', 'aria-label': 'Poprzedni miesiąc', text: '‹', onclick: function () { move(-1); } }),
          parts.month,
          node('button', { type: 'button', class: 'dt-next', 'aria-label': 'Następny miesiąc', text: '›', onclick: function () { move(1); } }),
        ]),
        node('div', { class: 'dt-week', 'aria-hidden': 'true' }, WEEK.map(function (d) { return node('span', { text: d }); })),
        parts.grid,
        node('div', { class: 'dt-time' }, [node('span', { class: 'dt-time-label', text: '🕒 Godzina' }), parts.hour, node('b', { text: ':' }), parts.minute]),
        chips,
        node('div', { class: 'dt-foot' }, [
          parts.sum,
          input.required ? null : node('button', { type: 'button', class: 'btn small dt-clear', text: 'Wyczyść', onclick: function () { set(null); close(true); } }),
          node('button', { type: 'button', class: 'btn small primary dt-done', text: 'Gotowe', onclick: function () { close(true); } }),
        ]),
      ]);
      pop.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
        var day = event.target.closest && event.target.closest('.dt-day');
        var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
        if (day && step) {
          event.preventDefault();
          var d = new Date(Number(day.getAttribute('data-day')));
          d.setDate(d.getDate() + step);
          var next = d.getTime();
          if (new Date(next).getMonth() !== new Date(view).getMonth()) { view = new Date(new Date(next).getFullYear(), new Date(next).getMonth(), 1).getTime(); draw(); }
          var target = pop.querySelector('.dt-day[data-day="' + next + '"]');
          if (target) target.focus();
        }
      });
      // in a window (a modal <dialog>) only what is inside it can be clicked – and a popover stands above the window's own edge
      var home = input.closest('dialog') || document.body;
      if (home !== document.body && typeof pop.showPopover === 'function') pop.popover = 'manual';
      home.appendChild(pop);
    }
    function move(months) {
      var d = new Date(view);
      d.setMonth(d.getMonth() + months, 1);
      view = d.getTime();
      draw();
    }
    /** The time picked in the selects, kept on the picked day (today when no day is picked yet). */
    function setTime() {
      var ms = value();
      var d = new Date(ms === null ? Date.now() : ms);
      d.setHours(Number(parts.hour.value), Number(parts.minute.value), 0, 0);
      set(d.getTime());
    }
    function pickDay(dayMs) {
      var ms = value();
      var d = new Date(dayMs);
      var hour = ms === null ? new Date(fullHour(1)).getHours() : new Date(ms).getHours();
      var minute = ms === null ? 0 : new Date(ms).getMinutes();
      d.setHours(hour, minute, 0, 0);
      var min = earliest();
      if (min !== null && d.getTime() < min) d = new Date(fullHour(1)); // today with an hour already gone → the next full hour
      set(d.getTime());
    }
    function draw() {
      if (!pop) return;
      var ms = value();
      if (view === null) {
        var base = new Date(ms === null ? Date.now() : ms);
        view = new Date(base.getFullYear(), base.getMonth(), 1).getTime();
      }
      var first = new Date(view);
      parts.month.textContent = MONTHS[first.getMonth()] + ' ' + first.getFullYear();
      var min = earliest();
      var minDay = min === null ? null : startOfDay(min);
      var prevEnd = new Date(first.getFullYear(), first.getMonth(), 0);
      pop.querySelector('.dt-prev').disabled = minDay !== null && prevEnd.getTime() < minDay;
      // Monday first: how many days of the month before stand in the first row
      var lead = (first.getDay() + 6) % 7;
      var day = new Date(first.getFullYear(), first.getMonth(), 1 - lead);
      var today = Date.now();
      parts.grid.textContent = '';
      for (var row = 0; row < 6; row += 1) {
        var line = node('div', { class: 'dt-row', role: 'row' });
        for (var col = 0; col < 7; col += 1) {
          var stamp = day.getTime();
          var out = day.getMonth() !== first.getMonth();
          var before = minDay !== null && stamp < minDay;
          var on = sameDay(stamp, ms);
          var cls = 'dt-day' + (out ? ' out' : '') + (sameDay(stamp, today) ? ' today' : '') + (on ? ' on' : '') + (col >= 5 ? ' weekend' : '');
          line.appendChild(node('button', {
            type: 'button', class: cls, role: 'gridcell', 'data-day': String(stamp), text: String(day.getDate()), disabled: before,
            'aria-selected': on ? 'true' : 'false', 'aria-label': words(stamp).replace(/, \d\d:\d\d$/, ''), tabindex: on || (ms === null && sameDay(stamp, today)) ? '0' : '-1',
            onclick: (function (s) { return function () { pickDay(s); }; })(stamp),
          }));
          day.setDate(day.getDate() + 1);
        }
        parts.grid.appendChild(line);
      }
      // the hour and the minute: every 5 minutes, and the field's own minute when it is between them
      var shown = new Date(ms === null ? fullHour(1) : ms);
      var minutes = [];
      for (var m = 0; m < 60; m += 5) minutes.push(m);
      if (minutes.indexOf(shown.getMinutes()) < 0) minutes.push(shown.getMinutes());
      minutes.sort(function (a, b) { return a - b; });
      if (parts.minute.options.length !== minutes.length || [].some.call(parts.minute.options, function (o, i) { return Number(o.value) !== minutes[i]; })) {
        parts.minute.textContent = '';
        minutes.forEach(function (mm) { parts.minute.appendChild(node('option', { value: String(mm), text: pad(mm) })); });
      }
      parts.hour.value = String(shown.getHours());
      parts.minute.value = String(shown.getMinutes());
      // „Dziś 20:00” only while today's 20:00 is still ahead
      (parts.chips || []).forEach(function (c) { c[0].hidden = c[1]() === null; });
      parts.sum.textContent = ms === null ? 'Kliknij dzień' : words(ms).replace(/^[^,]+, /, '') + ' · ' + until(ms);
      parts.sum.classList.toggle('bad', ms !== null && min !== null && ms < min);
    }
    function place() {
      if (!pop || pop.hidden) return;
      if (window.matchMedia('(max-width: 560px)').matches) { pop.classList.add('sheet'); pop.style.removeProperty('top'); pop.style.removeProperty('left'); return; }
      pop.classList.remove('sheet');
      var r = wrap.getBoundingClientRect();
      var width = pop.offsetWidth;
      var height = pop.offsetHeight;
      var left = Math.min(Math.max(8, r.left), document.documentElement.clientWidth - width - 8);
      var below = r.bottom + 8;
      var top = below + height > window.innerHeight - 8 && r.top - height - 8 > 8 ? r.top - height - 8 : below;
      pop.style.setProperty('left', Math.round(left + window.scrollX) + 'px');
      pop.style.setProperty('top', Math.round(top + window.scrollY) + 'px');
    }
    function show() {
      if (open && open.input === input) return;
      if (open) open.close(false);
      if (!pop) build();
      view = null;
      draw();
      pop.hidden = false;
      if (pop.popover && !pop.matches(':popover-open')) pop.showPopover();
      button.setAttribute('aria-expanded', 'true');
      wrap.classList.add('opened');
      open = { input: input, pop: pop, close: close };
      place();
      var focus = pop.querySelector('.dt-day[tabindex="0"]') || pop.querySelector('.dt-day:not([disabled])');
      if (focus && !window.matchMedia('(hover: none)').matches) focus.focus({ preventScroll: true });
    }
    function close(back) {
      if (!pop || pop.hidden) return;
      if (pop.popover && pop.matches(':popover-open')) pop.hidePopover();
      pop.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      wrap.classList.remove('opened');
      if (open && open.input === input) open = null;
      if (back) button.focus({ preventScroll: true });
    }

    button.addEventListener('click', function () { if (pop && !pop.hidden) close(true); else show(); });
    // a click on the field opens the calendar too; typing into it still works
    input.addEventListener('click', function () { if (!input.disabled && !input.readOnly) show(); });
    input.addEventListener('keydown', function (event) { if ((event.key === 'ArrowDown' && event.altKey) || event.key === 'F4') { event.preventDefault(); show(); } });
    input.addEventListener('input', describe);
    input.addEventListener('change', describe);
    window.addEventListener('resize', place);
    var dialog = input.closest('dialog');
    if (dialog) dialog.addEventListener('close', function () { close(false); });

    var controller = {
      input: input,
      set: function (ms) { set(ms, true); },
      get: value,
      refresh: describe,
      close: function () { close(false); },
      disabled: function (yes) { input.disabled = Boolean(yes); button.disabled = Boolean(yes); if (yes) close(false); },
    };
    fields.set(input, controller);
    describe();
    // „za 5 dni” stays true while the page is open
    if (said) setInterval(function () { if (!document.hidden) describe(); }, 30000);
    return controller;
  }

  // a click or a tap anywhere else closes the open calendar
  document.addEventListener('mousedown', function (event) {
    if (!open) return;
    if (open.pop.contains(event.target) || (event.target.closest && event.target.closest('.dt') && event.target.closest('.dt').contains(open.input))) return;
    open.close(false);
  });
  document.addEventListener('touchstart', function (event) {
    if (!open) return;
    if (open.pop.contains(event.target) || (event.target.closest && event.target.closest('.dt') && event.target.closest('.dt').contains(open.input))) return;
    open.close(false);
  }, { passive: true });

  window.HSDates = { attach: attach, local: local, parse: parse, words: words, until: until, fullHour: fullHour, of: function (input) { return fields.get(input) || null; } };
  [].forEach.call(document.querySelectorAll('input[type="datetime-local"]'), function (input) { attach(input); });
})();
