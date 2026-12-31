'use strict';
/* „Montaż” – a clip becomes a film for TikTok: a cut, slow motion, an upright or square picture, captions, music, the finished file. Opened from
   the clip's own window („Montuj”, views/clips.js). What one sees is drawn by js/clippaint.js, the same code that makes the film
   (js/clipexport.js); what a project may hold is in js/clipmath.js. Every change is kept at once (the launcher's folder), so one can go on
   another day; the clip itself is never touched. */

(() => {
  const { api, h, clear, icon, fmt, bus, attempt } = HS;
  const M = window.HS_CLIPMATH;
  const EXPORT = window.HS_CLIPEXPORT;
  const PAINT = window.HS_CLIPPAINT;

  const LOOP_NAMES = { kuznia: ['Kuźnia', 'mocna, ciężka', 'hammer'], neon: ['Neon', 'szybka, elektroniczna', 'bolt'], luz: ['Luz', 'spokojna', 'moon'] };
  const FORMAT_NAMES = { orig: ['Jak nagrany', 'YouTube, Discord'], tall: ['Pionowo 9:16', 'TikTok, Shorts, Reels'], square: ['Kwadrat 1:1', 'Instagram'] };
  const LOOK_NAMES = [{ value: 'outline', label: 'Obrys' }, { value: 'plate', label: 'Tło' }, { value: 'shadow', label: 'Cień' }];
  const TABS = [['cut', 'scissors', 'Przytnij'], ['speed', 'gauge', 'Tempo'], ['format', 'crop', 'Format'], ['text', 'font', 'Napisy'], ['sound', 'music', 'Dźwięk']];
  const THUMBS = 14;
  const dec = (v) => (HS.locale().startsWith('en') ? String(v) : String(v).replace('.', ','));
  const rateName = (r) => `${dec(r)}×`;
  /** 7.25 → „0:07,2” */
  const clock = (s) => {
    const t = Math.max(0, Math.round(s * 10));
    return `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}${dec('.')}${t % 10}`;
  };
  const pct = (v) => `${Math.round(v * 1e5) / 1e3}%`;

  let openNow = null;

  async function open(clip, onSaved = () => {}) {
    if (openNow) return;
    const E = { closed: false };
    openNow = E;
    let src = null; // js/clipexport.js source()
    let duration = 0;
    let p = null; // the project
    let list = []; // its stretches
    let s = 0; // the second of the clip one looks at
    let tab = 'cut';
    let chosen = -1; // the caption one works on
    let playing = false;
    let clipSound = null; // the unpacked sound (the wave, the export)
    let song = null; // { key, …music() }
    let work = null; // an export that runs: { abort }
    const undo = [];
    let undoAt = -1;

    const video = h('video', { playsInline: true, preload: 'auto', tabIndex: -1 });
    video.preservesPitch = false; // (slowed down it sounds deeper – as in the finished film)
    const canvas = h('canvas.ce-canvas');
    const frame = h('div.ce-frame', { tabIndex: 0, role: 'img', 'aria-label': 'Podgląd filmu' }, canvas);
    const over = h('div.ce-over');
    frame.append(over);
    const stage = h('div.ce-stage', frame);
    const panel = h('div.ce-panel.scroll');
    const tabsBox = h('div.ce-tabs', { role: 'tablist' });
    const line = h('div.ce-line');
    const time = h('span.ce-clock');
    const speed = h('span.chip.ce-speed');
    const playBtn = h('button.ce-play', { type: 'button', title: 'Odtwórz albo zatrzymaj (Spacja)', 'aria-label': 'Odtwórz', onclick: () => toggle() }, icon('play'));
    const small = (ic, title, run) => h('button.ce-mini', { type: 'button', title, 'aria-label': title, onclick: run }, icon(ic));
    const undoBtn = small('undo', 'Cofnij (Ctrl+Z)', () => step(-1));
    const redoBtn = small('redo', 'Ponów (Ctrl+Y)', () => step(1));
    const saveBtn = h('button.btn.primary', { type: 'button', disabled: true, onclick: () => exportFilm() }, icon('download'), 'Zapisz film');
    const again = h('button.btn.ghost.sm', { type: 'button', hidden: true, onclick: () => (change(() => M.fresh(duration)), (chosen = -1), drawPanel()) }, icon('broom'), 'Zacznij od nowa');
    const cover = h('div.ce-cover', h('span.spinner'), h('p', 'Wczytuję klip…'));
    const box = h(
      'div.lightbox.ce-box',
      { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Montaż klipu' },
      h('div.lb-top.ce-top', h('span.page-mark', icon('scissors')), h('div.grow.ellipsis', h('b', 'Montaż klipu'), ' ', HS.raw(h('span', clip.file.replace(/\.mp4$/i, '')))), undoBtn, redoBtn, again, saveBtn, h('button.btn.ghost.sm.icon', { type: 'button', title: 'Zamknij', 'aria-label': 'Zamknij', onclick: () => close() }, icon('close'))),
      h('div.ce-main',
        h('div.ce-left', stage, h('div.ce-transport', time, h('span.grow'), small('step-back', 'Klatka w tył (←)', () => nudge(-1)), playBtn, small('step-on', 'Klatka w przód (→)', () => nudge(1)), h('span.grow'), speed)),
        h('div.ce-side.glass-soft', tabsBox, panel)),
      line,
      cover,
    );

    /* ── the project ── */
    const keep = HS.debounce(() => {
      if (E.unsaved) attempt(() => api.clips.montage.save(clip.file, M.untouched(p, duration) ? null : p)); // (also after the window was closed)
      E.unsaved = false;
    }, 500);
    /** Everything that changes the project goes through here. quiet: a drag that is still going on – remembered once, at its end. */
    function change(make, { quiet = false } = {}) {
      const next = make(structuredClone(p));
      p = M.clean(next ?? p, duration);
      list = M.stretches(p);
      if (!quiet) remember();
      redraw();
    }
    function remember() {
      const text = JSON.stringify(p);
      if (undo[undoAt] !== text) {
        undo.splice(undoAt + 1);
        undo.push(text);
        if (undo.length > 80) undo.shift();
        undoAt = undo.length - 1;
      }
      E.unsaved = true;
      keep();
    }
    function step(d) {
      if (undoAt + d < 0 || undoAt + d >= undo.length) return;
      undoAt += d;
      p = JSON.parse(undo[undoAt]);
      list = M.stretches(p);
      if (chosen >= p.captions.length) chosen = -1;
      E.unsaved = true;
      keep();
      loadSong();
      drawPanel();
      redraw();
    }

    /* ── the picture ── */
    let dirty = false;
    function redraw() {
      if (dirty || E.closed) return;
      dirty = true;
      requestAnimationFrame(() => {
        dirty = false;
        if (E.closed || !p) return;
        paint();
        drawLine();
        time.textContent = `${clock(M.toFilm(list, s))} / ${clock(M.total(list))}`;
        const r = M.rateAt(list, s);
        speed.hidden = r === 1;
        speed.textContent = rateName(r);
        undoBtn.disabled = undoAt <= 0;
        redoBtn.disabled = undoAt >= undo.length - 1;
        again.hidden = M.untouched(p, duration);
      });
    }
    const size = () => M.outSize(p.format, video.videoWidth || 1280, video.videoHeight || 720);
    function fit() {
      if (!p) return;
      const { width, height } = size();
      const room = stage.getBoundingClientRect();
      const k = Math.min(room.width / width, room.height / height);
      const [w, hh] = [Math.max(2, Math.floor(width * k)), Math.max(2, Math.floor(height * k))];
      Object.assign(frame.style, { width: `${w}px`, height: `${hh}px` });
      const sharp = Math.min(1, (w * (window.devicePixelRatio || 1)) / width);
      const [cw, ch] = [Math.max(2, Math.round(width * sharp)), Math.max(2, Math.round(height * sharp))];
      if (canvas.width !== cw || canvas.height !== ch) [canvas.width, canvas.height] = [cw, ch];
    }
    function paint() {
      fit();
      if (video.readyState >= 2) PAINT.paint(canvas.getContext('2d', { alpha: false }), video, video.videoWidth, video.videoHeight, p, s, canvas.width, canvas.height, { still: !playing });
      drawOver();
    }
    const canPan = () => {
      const f = M.frame(p, video.videoWidth || 16, video.videoHeight || 9, canvas.width, canvas.height);
      return f.from.w < (video.videoWidth || 16) - 1 || f.from.h < (video.videoHeight || 9) - 1;
    };
    /** What one can grab on the picture: the captions, the frame TikTok leaves free, the lines in the middle. */
    let snapped = { x: false, y: false };
    const safe = h('div.ce-safe', { title: 'Poza tą ramką TikTok, Shorts i Reels pokazują swoje przyciski i opis', style: { left: pct(M.SAFE.x), top: pct(M.SAFE.y), width: pct(M.SAFE.w), height: pct(M.SAFE.h) } });
    const mids = { x: h('i.ce-mid.x'), y: h('i.ce-mid.y') };
    const caps = Array.from({ length: M.MAX_CAPTIONS }, (_, n) => h('div.ce-cap', { dataset: { n: String(n) }, hidden: true }));
    over.append(safe, mids.x, mids.y, ...caps); // (the same ones all the time: what is under the mouse is never swapped while it is pressed)
    function drawOver() {
      frame.classList.toggle('pan', canPan());
      safe.hidden = p.format !== 'tall';
      mids.x.hidden = !snapped.x;
      mids.y.hidden = !snapped.y;
      caps.forEach((el, i) => {
        const c = p.captions[i];
        el.hidden = !c || !(c.text.trim() ? s >= c.from && s < c.to : i === chosen);
        if (el.hidden) return;
        const b = PAINT.boxOf(c, canvas.width, canvas.height);
        Object.assign(el.style, { left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h) });
        el.classList.toggle('on', i === chosen);
      });
    }

    /* the mouse on the picture: a caption is moved, else the seen part of the clip */
    frame.addEventListener('pointerdown', (e) => {
      if (!p || e.button !== 0) return;
      const r = frame.getBoundingClientRect();
      const n = Number(e.target.closest?.('.ce-cap')?.dataset.n ?? -1);
      const from = structuredClone(p);
      let moved = false;
      if (n >= 0 && n !== chosen) {
        chosen = n;
        show('text');
      }
      if (n < 0 && !canPan()) return;
      frame.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const [dx, dy] = [(ev.clientX - e.clientX) / r.width, (ev.clientY - e.clientY) / r.height];
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return;
        moved = true;
        frame.classList.add('moving');
        if (n >= 0) {
          let [x, y] = [from.captions[n].x + dx, from.captions[n].y + dy];
          snapped = { x: Math.abs(x - 0.5) < 0.015, y: Math.abs(y - 0.5) < 0.012 };
          if (snapped.x) x = 0.5;
          if (snapped.y) y = 0.5;
          change((q) => (Object.assign(q.captions[n], { x, y }), q), { quiet: true });
        } else change((q) => Object.assign(q, M.pan(from, video.videoWidth, video.videoHeight, canvas.width, canvas.height, dx, dy)), { quiet: true });
      };
      const up = () => {
        frame.removeEventListener('pointermove', move);
        frame.classList.remove('moving');
        snapped = { x: false, y: false };
        if (moved) remember();
        redraw();
      };
      frame.addEventListener('pointermove', move);
      frame.addEventListener('pointerup', up, { once: true });
      frame.addEventListener('pointercancel', up, { once: true });
    });
    frame.addEventListener('dblclick', (e) => e.target.closest?.('.ce-cap') && panel.querySelector('textarea')?.focus());
    const wheelDone = HS.debounce(() => (remember(), tab === 'format' && drawPanel()), 400);
    frame.addEventListener('wheel', (e) => {
      if (!p) return;
      e.preventDefault();
      change((q) => ({ ...q, zoom: q.zoom - Math.sign(e.deltaY) * 0.05 }), { quiet: true });
      wheelDone();
    }, { passive: false });

    /* ── playing ── */
    function seek(to, { still = true } = {}) {
      s = M.clamp(to, 0, duration);
      if (still && playing) pause();
      video.currentTime = Math.min(s + 0.0005, duration); // (a hair later: exactly on the edge the browser shows the picture before)
      redraw();
    }
    video.addEventListener('seeked', redraw);
    video.addEventListener('loadeddata', redraw);
    let source = null; // the music that is heard
    let context = null;
    function startSong() {
      stopSong();
      if (!song || !p.music) return;
      context ??= new AudioContext();
      context.resume?.();
      const gain = context.createGain();
      source = context.createBufferSource();
      source.buffer = song.buffer;
      const at = M.toFilm(list, s) + p.music.start;
      if (song.loops) Object.assign(source, { loop: true, loopEnd: song.seconds });
      const now = context.currentTime;
      const left = M.total(list) - M.toFilm(list, s);
      const { fade, volume } = p.music;
      gain.gain.setValueAtTime(volume * (fade > 0 ? Math.min(1, left / fade) : 1), now);
      if (fade > 0 && left > fade) gain.gain.setValueAtTime(volume, now + left - fade);
      gain.gain.linearRampToValueAtTime(0, now + Math.max(0.05, left));
      source.connect(gain).connect(context.destination);
      source.start(0, song.loops ? at % song.seconds : Math.min(at, song.seconds));
      source.gain = gain;
    }
    function stopSong() {
      try {
        source?.stop();
      } catch {
        // it had not begun yet
      }
      source?.disconnect();
      source = null;
    }
    function pause() {
      playing = false;
      video.pause();
      stopSong();
      clear(playBtn, icon('play'));
      redraw();
    }
    async function play() {
      if (!p || playing || work) return;
      if (s < p.from || s >= p.to - 0.05) {
        s = p.from;
        video.currentTime = s;
      }
      playing = true;
      clear(playBtn, icon('pause'));
      video.volume = p.clip;
      video.playbackRate = M.rateAt(list, s);
      await video.play().catch(() => (playing = false));
      if (!playing) return pause();
      startSong();
      const tick = () => {
        if (!playing || E.closed) return;
        s = video.currentTime;
        if (s >= p.to || video.ended) {
          s = p.to;
          return pause();
        }
        const r = M.rateAt(list, s);
        if (video.playbackRate !== r) video.playbackRate = r;
        redraw();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      return undefined;
    }
    const toggle = () => (playing ? pause() : play());
    /** One picture on or back – by the clip's own times, however uneven they are. */
    let times = [];
    function nudge(d) {
      if (!times.length) return;
      let i = times.findIndex((t) => t > s + 0.002);
      i = (i < 0 ? times.length : i) - 1;
      seek(times[M.clamp(i + d, 0, times.length - 1)]);
    }

    /* ── the line of time ── */
    const strip = h('canvas.ce-strip');
    const wave = h('canvas.ce-wave');
    const film = h('div.ce-film', strip, wave);
    const lanes = h('div.ce-lanes');
    const marks = h('div.ce-marks');
    const head = h('div.ce-head', { 'aria-hidden': 'true' });
    const track = h('div.ce-track', lanes, film, head);
    line.append(track, marks);
    const secondsAt = (e) => {
      const r = film.getBoundingClientRect();
      return M.clamp((e.clientX - r.left) / r.width, 0, 1) * duration;
    };
    /** Something dragged along the line: from(e) → what is done with every move, end() once. */
    function drag(el, begin) {
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !p) return;
        e.stopPropagation();
        e.preventDefault();
        const move = begin(e);
        if (!move) return;
        if (playing) pause();
        el.setPointerCapture(e.pointerId);
        el.classList.add('held');
        const up = () => {
          el.removeEventListener('pointermove', move);
          el.classList.remove('held');
          remember();
          drawPanel();
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up, { once: true });
        el.addEventListener('pointercancel', up, { once: true });
      });
    }
    film.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !p || e.target.closest('.ce-edge')) return;
      seek(secondsAt(e));
      film.setPointerCapture(e.pointerId);
      const move = (ev) => seek(secondsAt(ev));
      film.addEventListener('pointermove', move);
      const up = () => film.removeEventListener('pointermove', move);
      film.addEventListener('pointerup', up, { once: true });
      film.addEventListener('pointercancel', up, { once: true });
    });
    const offA = h('div.ce-off.a');
    const offB = h('div.ce-off.b');
    const edgeA = h('button.ce-edge.a', { type: 'button', title: 'Początek filmu (I)', 'aria-label': 'Początek filmu' });
    const edgeB = h('button.ce-edge.b', { type: 'button', title: 'Koniec filmu (O)', 'aria-label': 'Koniec filmu' });
    film.append(offA, offB, h('div.ce-kept'), edgeA, edgeB);
    const setFrom = (to, o) => change((q) => ({ ...q, from: Math.min(to, q.to - M.SHORTEST) }), o);
    const setTo = (to, o) => change((q) => ({ ...q, to: Math.max(to, q.from + M.SHORTEST) }), o);
    drag(edgeA, () => (e) => (setFrom(secondsAt(e), { quiet: true }), seek(p.from)));
    drag(edgeB, () => (e) => (setTo(secondsAt(e), { quiet: true }), seek(Math.max(p.from, p.to - 0.03))));

    /** A bar over the film (a caption, a slowed part): moved whole, or by one of its ends. */
    function bar(kind, i, get, put, shortest) {
      const words = HS.raw(h('span.ellipsis'));
      const el = h(`div.ce-bar.${kind}`, { dataset: { n: String(i) } }, h('i.l'), words, h('i.r'));
      const grab = (end) => (e) => {
        const at = secondsAt(e);
        const o = { ...get() };
        if (kind === 'cap') (chosen = i), show('text');
        else show('speed');
        return (ev) => {
          const d = secondsAt(ev) - at;
          if (end === 'l') put({ from: M.clamp(o.from + d, 0, o.to - shortest) });
          else if (end === 'r') put({ to: M.clamp(o.to + d, o.from + shortest, duration) });
          else {
            const by = M.clamp(d, -o.from, duration - o.to);
            put({ from: o.from + by, to: o.to + by });
          }
        };
      };
      drag(el, grab('all'));
      drag(el.firstChild, grab('l'));
      drag(el.lastChild, grab('r'));
      return { el, words };
    }
    let bars = [];
    let barKey = '';
    function drawLine() {
      const at = (v) => pct(v / duration);
      const key = `${p.parts.length} ${p.captions.length}`;
      if (key !== barKey) {
        barKey = key;
        const putPart = (i) => (patch) => change((q) => (Object.assign(q.parts[i], patch), q), { quiet: true });
        const putCap = (i) => (patch) => change((q) => (Object.assign(q.captions[i], patch), q), { quiet: true });
        bars = [...p.parts.map((_, i) => ({ kind: 'part', i, ...bar('part', i, () => p.parts[i], putPart(i), M.SHORTEST_PART) })), ...p.captions.map((_, i) => ({ kind: 'cap', i, ...bar('cap', i, () => p.captions[i], putCap(i), 0.2) }))];
        clear(lanes, bars.map((b) => b.el));
      }
      const row = M.rows(p.captions);
      const base = p.parts.length ? 1 : 0;
      for (const b of bars) {
        const o = b.kind === 'part' ? p.parts[b.i] : p.captions[b.i];
        if (!o) continue;
        Object.assign(b.el.style, { left: at(o.from), width: at(o.to - o.from), top: `${(b.kind === 'part' ? 0 : base + row[b.i]) * 22}px` });
        b.words.textContent = b.kind === 'part' ? rateName(o.rate) : o.text.replace(/\n/g, ' ') || 'Napis';
        b.el.classList.toggle('on', b.kind === 'cap' && b.i === chosen && tab === 'text');
      }
      lanes.style.height = `${(base + (p.captions.length ? Math.max(...row) + 1 : 0)) * 22}px`;
      offA.style.width = at(p.from);
      offB.style.width = at(duration - p.to);
      edgeA.style.left = at(p.from);
      edgeB.style.left = at(p.to);
      Object.assign(film.querySelector('.ce-kept').style, { left: at(p.from), width: at(p.to - p.from) });
      head.style.left = at(s);
    }
    function drawMarks() {
      const every = [1, 2, 5, 10, 15, 30, 60, 300].find((x) => duration / x <= 10) ?? 600;
      clear(marks, Array.from({ length: Math.floor(duration / every) + 1 }, (_, i) => h('span', { style: { left: pct((i * every) / duration) } }, clock(i * every).slice(0, -2))));
    }
    /** Small pictures of the clip along the line – taken one after another by a second, hidden player. */
    async function drawStrip() {
      const eye = h('video', { muted: true, preload: 'auto' });
      eye.src = clip.url;
      await new Promise((ok) => ((eye.onloadeddata = ok), (eye.onerror = ok)));
      const k = window.devicePixelRatio || 1;
      strip.width = Math.round(film.clientWidth * k) || 1000;
      strip.height = Math.round(film.clientHeight * k) || 60;
      const g = strip.getContext('2d');
      const w = strip.width / THUMBS;
      for (let i = 0; i < THUMBS && !E.closed && eye.videoWidth; i += 1) {
        await new Promise((ok) => {
          const wait = setTimeout(ok, 3000);
          eye.onseeked = () => (clearTimeout(wait), ok());
          eye.currentTime = ((i + 0.5) / THUMBS) * duration;
        });
        const scale = Math.max(w / eye.videoWidth, strip.height / eye.videoHeight);
        const [sw, sh] = [w / scale, strip.height / scale];
        if (!E.closed) g.drawImage(eye, (eye.videoWidth - sw) / 2, (eye.videoHeight - sh) / 2, sw, sh, i * w, 0, w + 1, strip.height);
      }
      eye.removeAttribute('src');
      eye.load();
    }
    function drawWave() {
      if (!clipSound || E.closed) return;
      const n = 420;
      const whole = new Float32Array(Math.ceil(duration * clipSound.rate));
      const from = Math.round(clipSound.start * clipSound.rate);
      const part = clipSound.left.subarray(Math.max(0, -from), Math.max(0, whole.length - from));
      whole.set(part.subarray(0, whole.length - Math.max(0, from)), Math.max(0, from));
      const top = M.peaks(whole, n);
      const loud = Math.max(0.05, ...top);
      wave.width = n * 2;
      wave.height = 44;
      const g = wave.getContext('2d');
      g.fillStyle = 'rgba(255,214,150,.78)';
      top.forEach((v, i) => {
        const y = Math.max(1, (v / loud) * 40);
        g.fillRect(i * 2, 44 - y, 1.4, y);
      });
    }

    /* ── the panels ── */
    function show(id) {
      if (tab === id) return drawPanel();
      tab = id;
      drawTabs();
      return drawPanel();
    }
    const drawTabs = () => clear(tabsBox, TABS.map(([id, ic, name]) => h(`button.ce-tab${id === tab ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(id === tab), dataset: { tab: id }, onclick: () => show(id) }, icon(ic), h('span', name))));
    const slider = (label, min, max, by, value, say, put, note = null) => {
      const shown = h('b', say(value));
      const input = HS.range(h('input', { type: 'range', min, max, step: by, value, 'aria-label': label }));
      input.addEventListener('input', () => (put(Number(input.value), { quiet: true }), (shown.textContent = say(Number(input.value)))));
      input.addEventListener('change', () => remember());
      return h('div.ce-slide', h('div.ce-row', h('span.grow', label), shown), input, note ? h('p.hint', note) : null);
    };
    const percent = (v) => `${Math.round(v * 100)}%`;
    const key = (...k) => k.map((x) => h('span.kbd', x));
    const rates = (value, put) => HS.seg(M.RATES.map((r) => ({ value: r, label: rateName(r) })), value, put);

    const PANELS = {
      cut: () => [
        h('p.ce-lead', 'Zostaw tylko najlepszy moment. Przeciągnij złote brzegi na pasku na dole albo ustaw je tu, gdzie właśnie patrzysz.'),
        h('div.ce-two',
          h('button.btn', { type: 'button', onclick: () => (setFrom(s), drawPanel()) }, icon('step-back'), 'Początek tutaj'),
          h('button.btn', { type: 'button', onclick: () => (setTo(s), drawPanel()) }, 'Koniec tutaj', icon('step-on'))),
        h('div.ce-facts', h('span', 'Od'), h('b', clock(p.from)), h('span', 'Do'), h('b', clock(p.to)), h('span', 'Film potrwa'), h('b.gold', clock(M.total(list)))),
        duration > 8 ? h('div', h('div.ce-label', 'Szybko'), h('div.ce-chips', [5, 10, 15, 30].filter((n) => n < duration - 1).map((n) => h('button.chip', { type: 'button', onclick: () => (change((q) => ({ ...q, from: duration - n, to: duration })), seek(p.from), drawPanel()) }, `Ostatnie ${n} s`)), h('button.chip', { type: 'button', onclick: () => (change((q) => ({ ...q, from: 0, to: duration })), drawPanel()) }, 'Cały klip'))) : null,
        h('div.ce-keys', key('Spacja'), h('span', 'odtwórz'), key('←', '→'), h('span', 'klatka po klatce'), key('I', 'O'), h('span', 'początek, koniec')),
      ],
      speed: () => [
        h('div.ce-label', 'Cały film'),
        h('div.ce-rates', rates(p.rate, (r) => (change((q) => ({ ...q, rate: r })), drawPanel()))),
        h('div.ce-label', 'Tylko fragment'),
        p.parts.length ? null : h('p.hint', 'Zwolnij sam cios albo skok – reszta filmu gra normalnie. Fragment przesuniesz na pasku na dole.'),
        p.parts.map((c, i) =>
          h('div.ce-item',
            h('div.ce-row', icon('gauge'), h('b.grow', `${clock(c.from)} – ${clock(c.to)}`), small('eye', 'Pokaż ten fragment', () => seek(c.from)), small('trash', 'Usuń ten fragment', () => (change((q) => (q.parts.splice(i, 1), q)), drawPanel()))),
            h('div.ce-rates', rates(c.rate, (r) => (change((q) => ((q.parts[i].rate = r), q)), drawPanel()))))),
        p.parts.length < M.MAX_PARTS
          ? h('button.btn', { type: 'button', onclick: () => {
              const a = M.clamp(s - 0.4, p.from, Math.max(p.from, p.to - 1));
              const n = p.parts.length;
              change((q) => (q.parts.push({ from: a, to: Math.min(p.to, a + 1), rate: 0.5 }), q));
              if (p.parts.length === n) HS.toast('info', 'W tym miejscu fragment już jest – przejdź na pasku dalej.');
              drawPanel();
            } }, icon('plus'), 'Zwolnij ten moment')
          : h('p.hint', `Najwięcej ${M.MAX_PARTS} fragmenty w jednym filmie.`),
      ],
      format: () => {
        const [vw, vh] = [video.videoWidth || 16, video.videoHeight || 9];
        const out = size();
        const other = Math.abs(vw / vh - out.width / out.height) > 0.01;
        return [
          h('div.ce-formats', M.FORMATS.map((f) => h(`button.ce-format${p.format === f ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(p.format === f), dataset: { format: f }, onclick: () => (change((q) => ({ ...q, format: f })), drawPanel()) }, h(`i.${f}`), h('b', FORMAT_NAMES[f][0]), h('small', FORMAT_NAMES[f][1])))),
          other ? h('div', h('div.ce-label', 'Obraz'), HS.seg([{ value: 'fill', label: 'Wypełnij' }, { value: 'blur', label: 'Cały na rozmytym tle' }], p.fit, (v) => (change((q) => ({ ...q, fit: v })), drawPanel()))) : null,
          slider('Przybliżenie', 1, 3, 0.05, p.zoom, percent, (v, o) => change((q) => ({ ...q, zoom: v }), o)),
          canPan() ? h('p.hint', 'Złap obraz myszą i przesuń, żeby wybrać, co widać. Kółko myszy przybliża.') : null,
          h('label.ce-row.ce-switch', h('span.grow', h('b', 'Znak „Hammer Client”'), h('small', 'Mały napis w rogu filmu.')), HS.toggle(p.mark, (v) => change((q) => ({ ...q, mark: v })))),
          h('p.hint', `Film: ${out.width}×${out.height}`),
        ];
      },
      text: () => {
        const c = p.captions[chosen];
        const edit = (patch, o) => change((q) => (Object.assign(q.captions[chosen], patch), q), o);
        const words = c && h('textarea.input', { rows: 2, maxLength: M.MAX_TEXT, placeholder: 'np. ALE HIT!', value: c.text, spellcheck: false, 'aria-label': 'Tekst napisu' });
        words?.addEventListener('input', () => (edit({ text: words.value }, { quiet: true }), PAINT.ready(p).then(redraw)));
        words?.addEventListener('change', () => remember());
        return [
          h('div.ce-chips.ce-caps', p.captions.map((x, i) => h(`button.chip${i === chosen ? '.on' : ''}`, { type: 'button', onclick: () => ((chosen = i), (s < x.from || s >= x.to) && seek(Math.min(x.from + 0.3, x.to - 0.05)), drawPanel(), redraw()) }, x.text.trim() ? HS.raw(h('span.ellipsis', x.text.replace(/\n/g, ' '))) : h('span', 'Pusty napis'))),
            p.captions.length < M.MAX_CAPTIONS ? h('button.chip.add', { type: 'button', onclick: () => {
              const a = M.clamp(s, p.from, Math.max(p.from, p.to - 0.5));
              let y = p.format === 'tall' ? 0.27 : 0.2;
              while (y < 0.8 && p.captions.some((c) => Math.abs(c.y - y) < 0.09)) y += 0.12; // (not on top of one that is there)
              change((q) => (q.captions.push({ text: '', font: q.captions.at(-1)?.font, color: q.captions.at(-1)?.color, look: q.captions.at(-1)?.look, size: q.captions.at(-1)?.size ?? 0.085, x: 0.5, y, from: a, to: Math.min(p.to, a + 2.5) }), q));
              chosen = p.captions.length - 1;
              drawPanel();
              panel.querySelector('textarea')?.focus();
            } }, icon('plus'), 'Dodaj napis') : null),
          !c ? h('p.ce-lead', p.captions.length ? 'Kliknij napis, żeby go zmienić – tutaj albo na obrazie.' : 'Dodaj napis, wpisz tekst i przesuń go myszą na obrazie. Do pięciu napisów w jednym filmie.')
            : [
              words,
              h('div.ce-fonts', M.FONTS.map((f) => h(`button${c.font === f ? '.on' : ''}`, { type: 'button', title: PAINT.FONTS[f].name, 'aria-pressed': String(c.font === f), style: { font: PAINT.fontOf(f, 14) }, onclick: () => (edit({ font: f }), PAINT.ready(p).then(redraw), drawPanel()) }, PAINT.FONTS[f].name))),
              slider('Wielkość', 0.03, 0.18, 0.005, c.size, (v) => dec(Math.round(v * 1000) / 10), (v, o) => edit({ size: v }, o)),
              h('div.ce-colors', M.COLORS.map((x) => h(`button${c.color === x ? '.on' : ''}`, { type: 'button', title: 'Kolor napisu', 'aria-label': `Kolor ${x}`, style: { '--c': x }, onclick: () => (edit({ color: x }), drawPanel()) })),
                h(`label.own${M.COLORS.includes(c.color) ? '' : '.on'}`, { title: 'Własny kolor', style: { '--c': c.color } }, icon('palette'), h('input', { type: 'color', value: c.color, 'aria-label': 'Własny kolor', oninput: (e) => edit({ color: e.target.value }, { quiet: true }), onchange: () => (remember(), drawPanel()) }))),
              h('div.ce-row', HS.seg(LOOK_NAMES, c.look, (v) => edit({ look: v })), h('span.grow'), h('label.ce-row.ce-pop', h('span', 'Wskakuje'), HS.toggle(c.pop, (v) => edit({ pop: v })))),
              h('div.ce-two', h('button.btn.sm', { type: 'button', onclick: () => (edit({ from: s, to: Math.max(c.to, s + 0.5) }), drawPanel()) }, 'Pokaż od teraz'), h('button.btn.sm', { type: 'button', onclick: () => (edit({ to: s, from: Math.min(c.from, Math.max(0, s - 0.5)) }), drawPanel()) }, 'Ukryj od teraz')),
              c.to <= p.from || c.from >= p.to ? h('p.hint.warn', 'Ten napis stoi poza wyciętym fragmentem – w filmie go nie będzie.') : null,
              h('div.ce-row', h('span.hint.grow', `Widać go od ${clock(c.from)} do ${clock(c.to)}`), h('button.btn.sm.ghost.danger', { type: 'button', onclick: () => dropCaption() }, icon('trash'), 'Usuń')),
            ],
        ];
      },
      sound: () => {
        const m = p.music;
        const put = (patch, o) => change((q) => ((q.music = { ...q.music, ...patch }), q), o);
        const own = m && !m.loop;
        const card = (on, ic, title, text, run, data) => h(`button.ce-song${on ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(Boolean(on)), dataset: { song: data }, onclick: run }, h('span', icon(ic)), h('div', typeof title === 'string' ? h('b', title) : title, h('small', text)));
        const take = async (what) => {
          change((q) => ({ ...q, music: what && { volume: q.music?.volume ?? 0.6, fade: q.music?.fade ?? 1.5, start: 0, ...what } }));
          drawPanel();
          await loadSong();
          if (what && song && !playing) play();
        };
        return [
          src.film.audio ? slider('Dźwięk z klipu', 0, 1, 0.05, p.clip, percent, (v, o) => ((video.volume = v), change((q) => ({ ...q, clip: v }), o))) : h('p.hint', 'Ten klip nie ma dźwięku – możesz podłożyć muzykę.'),
          h('div.ce-label', 'Muzyka'),
          h('div.ce-songs',
            card(!m, 'volume-off', 'Bez muzyki', 'sam dźwięk klipu', () => take(null), 'none'),
            M.LOOPS.map((id) => card(m?.loop === id, LOOP_NAMES[id][2], LOOP_NAMES[id][0], LOOP_NAMES[id][1], () => take({ loop: id }), id)),
            card(own, 'folder', own ? HS.raw(h('b.ellipsis', m.name)) : 'Własny plik…', own ? 'z Twojego komputera' : 'MP3, OGG, WAV, M4A', async () => {
              const got = await attempt(() => api.clips.montage.pick());
              if (got) await take(got);
            }, 'own')),
          m
            ? [
                slider('Głośność muzyki', 0, 1, 0.05, m.volume, percent, (v, o) => put({ volume: v }, o)),
                song?.key === songKey() && song.seconds > 1 ? slider('Zacznij muzykę od', 0, Math.floor(song.seconds * 10) / 10 - (song.loops ? 0 : 0.5), 0.1, m.start, clock, (v, o) => put({ start: v }, o)) : null,
                slider('Wyciszenie na końcu', 0, 5, 0.5, m.fade, (v) => `${dec(v)} s`, (v, o) => put({ fade: v }, o)),
                h('p.hint', own ? 'Cudzą piosenkę TikTok albo YouTube może wyciszyć lub zablokować. Muzyka launchera jest nasza – możesz jej używać w swoich filmach.' : 'To nasza własna muzyka – możesz jej używać w swoich filmach.'),
              ]
            : null,
        ];
      },
    };
    function dropCaption() {
      if (chosen < 0) return;
      const n = chosen;
      chosen = -1;
      change((q) => (q.captions.splice(n, 1), q));
      drawPanel();
    }
    let drawnFor = '';
    function drawPanel() {
      if (E.closed || !p) return;
      HS.afterPress(() => {
        if (E.closed) return;
        const top = drawnFor === tab ? panel.scrollTop : 0;
        drawnFor = tab;
        clear(panel, h(`div.ce-pane.${tab}`, PANELS[tab]()));
        panel.scrollTop = top;
      });
    }

    /* ── the music ── */
    const songKey = () => (p.music ? (p.music.loop ?? p.music.path) : null);
    async function loadSong() {
      const want = songKey();
      if (song?.key === want) return;
      song = null;
      stopSong();
      if (!want) return;
      const got = await attempt(async () => {
        const { bytes } = await api.clips.montage.music(p.music.loop ? { loop: p.music.loop } : { path: p.music.path });
        return EXPORT.music(bytes, p.music.loop ?? null);
      });
      if (E.closed || songKey() !== want) return;
      if (got) song = { key: want, ...got };
      if (tab === 'sound') drawPanel();
      if (playing) startSong();
    }

    /* ── the film ── */
    async function exportFilm() {
      if (work || !p) return;
      pause();
      if (M.total(list) > M.LONGEST_FILM) return void HS.toast('warning', 'Gotowy film może mieć najwyżej 5 minut – przytnij go trochę.', 6000);
      const abort = new AbortController();
      work = { abort };
      const began = performance.now();
      const fill = h('i');
      const say = h('span', 'Przygotowuję…');
      const left = h('span.dim');
      const card = h('div.ce-card.glass', { role: 'status' }, h('div.ce-card-pic', icon('film')), h('h2', 'Zapisuję film'), h('div.progress', fill), h('div.ce-row', say, h('span.grow'), left), h('p.hint', 'Nie zamykaj launchera. Możesz zminimalizować okno.'), h('button.btn', { type: 'button', onclick: () => abort.abort() }, icon('close'), 'Anuluj'));
      const curtain = h('div.ce-curtain', card);
      box.append(curtain);
      let token = null;
      try {
        // what the player's file or this computer cannot do is said before the work, not after it
        const out = size();
        const hears = Boolean((src.film.audio && p.clip > 0) || (p.music && p.music.volume > 0));
        const can = await EXPORT.able(out.width, out.height, 30, hears);
        if (hears && can.video && !can.audio) {
          if (!(await HS.confirmDialog({ title: 'Film będzie bez dźwięku', text: 'Ten komputer nie umie zapisywać dźwięku w filmach (AAC). W Windowsie „N” pomaga darmowy „Media Feature Pack” od Microsoftu. Zapisać sam obraz?', confirm: 'Zapisz bez dźwięku' }))) return;
        }
        await loadSong();
        if (p.music && !song) return;
        if (src.film.audio && p.clip > 0 && !clipSound) clipSound = await EXPORT.sound(src, { signal: abort.signal });
        ({ token } = await api.clips.montage.start(clip.file));
        await EXPORT.film({
          project: p, source: src, sound: clipSound, music: song, signal: abort.signal,
          write: (bytes) => api.clips.montage.write(token, bytes),
          onProgress: ({ done, total }) => {
            const k = done / total;
            fill.style.setProperty('--w', `${Math.round(k * 100)}%`);
            say.textContent = `${Math.round(k * 100)}%`;
            const rest = ((performance.now() - began) / Math.max(k, 0.01)) * (1 - k) / 1000;
            left.textContent = k > 0.04 ? `jeszcze ok. ${rest < 60 ? `${Math.max(1, Math.round(rest))} s` : `${Math.ceil(rest / 60)} min`}` : '';
          },
        });
        const made = await api.clips.montage.done(token);
        token = null;
        bus.emit('clips');
        onSaved(made);
        if (src.film.audio && p.clip > 0 && !clipSound) HS.toast('warning', 'Dźwięku tego klipu nie da się odczytać – film jest bez niego.', 8000);
        HS.sound?.play?.('success');
        const film = h('video', { src: made.url, controls: true, loop: true, playsInline: true });
        clear(card, h('div.ce-card-pic.ok', icon('check')), h('h2', 'Film gotowy'), film, HS.raw(h('p.ce-name', made.file)), h('p.hint', `${fmt.size(made.size)} · ${out.width}×${out.height} · leży obok klipu, w Filmy → Hammer Klipy`),
          h('div.ce-acts',
            h('button.btn.primary', { type: 'button', onclick: () => attempt(() => api.clips.show(made.file)) }, icon('folder'), 'Pokaż w folderze'),
            h('button.btn', { type: 'button', onclick: () => (film.pause(), attempt(() => api.clips.play(made.file))) }, icon('external'), 'Otwórz'),
            h('button.btn.ghost', { type: 'button', onclick: () => curtain.remove() }, 'Montuj dalej')));
        E.curtain = curtain;
      } catch (err) {
        if (err.name !== 'AbortError') HS.toast('err', err.message, 9000);
      } finally {
        if (token) api.clips.montage.cancel(token).catch(() => null);
        if (E.curtain !== curtain) curtain.remove();
        E.curtain = null;
        work = null;
        redraw();
      }
    }

    /* ── the keyboard, opening, closing ── */
    const onKey = (e) => {
      if (document.querySelector('#modal-root .overlay')) return;
      const typing = e.target.matches?.('textarea,input:not([type=range]):not([type=checkbox]),select');
      if (e.key === 'Escape') {
        const curtain = box.querySelector('.ce-curtain');
        e.stopPropagation();
        if (work) return;
        if (typing) return void e.target.blur();
        if (curtain) return void curtain.remove();
        return void close();
      }
      if (e.key === 'Tab') return;
      if (typing || work || !p || box.querySelector('.ce-curtain')) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const run = {
        ' ': () => toggle(),
        ArrowLeft: () => (e.shiftKey ? seek(s - 1) : nudge(-1)),
        ArrowRight: () => (e.shiftKey ? seek(s + 1) : nudge(1)),
        Home: () => seek(p.from),
        End: () => seek(p.to - 0.03),
        i: () => (setFrom(s), drawPanel()),
        o: () => (setTo(s), drawPanel()),
        Delete: () => dropCaption(),
      }[e.key.length === 1 && !ctrl ? e.key.toLowerCase() : ctrl ? '' : e.key] ?? (ctrl && e.key.toLowerCase() === 'z' ? () => step(e.shiftKey ? 1 : -1) : ctrl && e.key.toLowerCase() === 'y' ? () => step(1) : null);
      if (!run || (e.target.matches?.('input[type=range]') && /^(Arrow|Home|End)/.test(e.key))) return;
      e.preventDefault();
      e.stopPropagation();
      run();
    };
    const onSize = () => redraw();
    async function close() {
      if (work) {
        if (!(await HS.confirmDialog({ title: 'Przerwać zapisywanie filmu?', text: 'Montaż zostanie zapamiętany – film zapiszesz później.', confirm: 'Przerwij', danger: true }))) return;
        work?.abort.abort();
      }
      E.closed = true;
      openNow = null;
      playing = false;
      stopSong();
      context?.close().catch(() => null);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onSize);
      video.pause();
      video.removeAttribute('src');
      video.load();
      box.remove();
    }
    E.close = close;

    document.body.append(box);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onSize);
    document.activeElement?.blur?.();
    drawTabs();
    try {
      if (typeof VideoDecoder === 'undefined') throw new Error('Montaż nie działa w tej wersji launchera.');
      const info = await api.clips.montage.open(clip.file);
      src = await EXPORT.source(api.clips.montage, clip.file, info.size);
      video.src = clip.url;
      await new Promise((ok, no) => {
        video.addEventListener('loadeddata', ok, { once: true });
        video.addEventListener('error', () => no(new Error('Tego klipu nie da się odtworzyć – plik jest uszkodzony.')), { once: true });
      });
      if (E.closed) return;
      duration = src.film.duration;
      if (duration > M.LONGEST) throw new Error('Ten film jest za długi – montaż otwiera filmy do 15 minut.');
      times = src.film.video.samples.map((x) => x.at / 1e6).sort((a, b) => a - b);
      p = M.clean(info.project ?? M.fresh(duration), duration);
      list = M.stretches(p);
      undo.push(JSON.stringify(p));
      undoAt = 0;
      s = p.from;
      await PAINT.ready(p);
      if (E.closed) return;
      cover.remove();
      saveBtn.disabled = false;
      drawMarks();
      drawPanel();
      seek(s);
      frame.focus({ preventScroll: true });
      if (info.project) HS.toast('info', 'Wczytano Twój ostatni montaż tego klipu.', 3500);
      drawStrip().catch(() => null);
      loadSong();
      clipSound = await EXPORT.sound(src).catch(() => null);
      drawWave();
    } catch (err) {
      if (!E.closed) clear(cover, HS.empty('warning', 'Nie da się otworzyć tego klipu', err.message, h('button.btn', { type: 'button', onclick: () => close() }, 'Zamknij')));
    }
  }

  HS.clipEditor = { open, close: () => openNow?.close() };
})();
