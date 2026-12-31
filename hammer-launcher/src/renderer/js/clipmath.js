'use strict';

/**
 * „Montaż” of a clip – everything that is only arithmetic: what a project may hold, how the time of the finished film goes back to the time of
 * the clip (a cut, slow motion), which part of the picture is seen in another format, what the sound is made of. The editor, its preview, the
 * export and the tests all count with this one file; nothing here touches the page.
 *
 * A project – times in seconds of the CLIP, places and sizes from 0 to 1 of the finished picture:
 *   { v: 1, from, to, rate, parts: [{ from, to, rate }], format: 'orig' | 'tall' | 'square', fit: 'fill' | 'blur', zoom, x, y,
 *     captions: [{ text, font, size, color, look, x, y, from, to, pop }], clip (volume), music: { loop } | { path, name } + { volume, start, fade } | null, mark }
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.HS_CLIPMATH = make();
})(typeof self === 'undefined' ? this : self, () => {
  const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
  const FORMATS = ['orig', 'tall', 'square'];
  const FONTS = ['mont', 'pixel', 'comic', 'gothic', 'script', 'future', 'army', 'rock', 'glitch'];
  const LOOKS = ['outline', 'plate', 'shadow'];
  const COLORS = ['#ffffff', '#ffd84d', '#ff9f43', '#ff5a4f', '#ff7ac8', '#a98bff', '#6fc3ff', '#5ee08d', '#111111'];
  const LOOPS = ['kuznia', 'neon', 'luz'];
  const MAX_CAPTIONS = 5;
  const MAX_PARTS = 3;
  const MAX_TEXT = 80;
  const SHORTEST = 0.5; // seconds of the clip that always stay
  const SHORTEST_PART = 0.1;
  const LONGEST = 15 * 60; // the longest film the editor opens …
  const LONGEST_FILM = 5 * 60; // … and makes: the packed film is held in memory until it is whole
  /** The part of an upright film TikTok, Shorts and Reels do not cover with buttons and words (of 1080 × 1920: x 130–950, y 230–1230). */
  const SAFE = Object.freeze({ x: 130 / 1080, y: 230 / 1920, w: 820 / 1080, h: 1000 / 1920 });

  const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
  const ms = (v) => Math.round(v * 1000) / 1000;

  const fresh = (duration) => ({ v: 1, from: 0, to: ms(duration), rate: 1, parts: [], format: 'orig', fit: 'fill', zoom: 1, x: 0.5, y: 0.5, captions: [], clip: 1, music: null, mark: true });

  /** A project as it may be: whatever a file or a slider says, brought into the clip and into what is offered. */
  function clean(raw, duration) {
    const p = Object(raw);
    const least = Math.min(SHORTEST, duration);
    const from = ms(clamp(num(p.from, 0), 0, duration - least));
    const to = ms(clamp(num(p.to, duration), from + least, duration));
    const span = (c, shortest) => {
      const a = clamp(num(c?.from, 0), 0, Math.max(0, duration - shortest));
      return { from: ms(a), to: ms(clamp(num(c?.to, a + 1), a + Math.min(shortest, duration), duration)) };
    };
    const parts = [];
    for (const c of (Array.isArray(p.parts) ? p.parts : []).map((x) => ({ ...span(x, SHORTEST_PART), rate: pick(x?.rate, RATES, 0.5) })).sort((a, b) => a.from - b.from)) {
      const after = parts.at(-1)?.to ?? 0;
      if (parts.length < MAX_PARTS && c.to - Math.max(after, c.from) >= SHORTEST_PART) parts.push({ ...c, from: Math.max(after, c.from) }); // (two parts never lie over each other)
    }
    const captions = (Array.isArray(p.captions) ? p.captions : []).slice(0, MAX_CAPTIONS).map((c) => ({
      text: String(c?.text ?? '').replace(/\r/g, '').split('\n').slice(0, 3).join('\n').slice(0, MAX_TEXT),
      font: pick(c?.font, FONTS, 'mont'),
      size: clamp(num(c?.size, 0.06), 0.02, 0.2),
      color: /^#[0-9a-f]{6}$/i.test(c?.color ?? '') ? c.color.toLowerCase() : '#ffffff',
      look: pick(c?.look, LOOKS, 'outline'),
      x: clamp(num(c?.x, 0.5), 0, 1),
      y: clamp(num(c?.y, 0.3), 0, 1),
      ...span(c, 0.2),
      pop: c?.pop !== false,
    }));
    const m = p.music;
    const source = LOOPS.includes(m?.loop) ? { loop: m.loop } : typeof m?.path === 'string' && m.path ? { path: m.path.slice(0, 1000), name: String(m.name ?? '').slice(0, 200) } : null;
    return {
      v: 1, from, to,
      rate: pick(p.rate, RATES, 1),
      parts,
      format: pick(p.format, FORMATS, 'orig'),
      fit: pick(p.fit, ['fill', 'blur'], 'fill'),
      zoom: clamp(num(p.zoom, 1), 1, 3),
      x: clamp(num(p.x, 0.5), 0, 1),
      y: clamp(num(p.y, 0.5), 0, 1),
      captions,
      clip: clamp(num(p.clip, 1), 0, 1),
      music: source && { ...source, volume: clamp(num(m.volume, 0.6), 0, 1), start: ms(clamp(num(m.start, 0), 0, 3600)), fade: ms(clamp(num(m.fade, 1.5), 0, 10)) },
      mark: p.mark !== false,
    };
  }

  /** Anything done to the clip at all? */
  const untouched = (p, duration) => JSON.stringify(clean(p, duration)) === JSON.stringify(fresh(duration));

  /**
   * The finished film as stretches of the clip played at one speed each: [{ from, to (clip), rate, at, end (film) }] – the way there and back:
   *   total(list), toClip(list, t), toFilm(list, s), rateAt(list, s)
   */
  function stretches(p) {
    const out = [];
    let at = 0;
    const add = (from, to, rate) => {
      if (to - from <= 1e-6) return;
      out.push({ from, to, rate, at, end: at + (to - from) / rate });
      at = out.at(-1).end;
    };
    let s = p.from;
    for (const c of p.parts) {
      const [a, b] = [clamp(c.from, p.from, p.to), clamp(c.to, p.from, p.to)];
      if (b <= a) continue;
      add(s, a, p.rate);
      add(a, b, c.rate);
      s = b;
    }
    add(s, p.to, p.rate);
    return out;
  }
  const total = (list) => list.at(-1)?.end ?? 0;
  function toClip(list, t) {
    const s = list.find((x) => t < x.end) ?? list.at(-1);
    return s ? clamp(s.from + (t - s.at) * s.rate, s.from, s.to) : 0;
  }
  function toFilm(list, s) {
    const x = list.find((y) => s < y.to) ?? list.at(-1);
    return x ? clamp(x.at + (s - x.from) / x.rate, x.at, x.end) : 0;
  }
  const rateAt = (list, s) => (list.find((x) => s < x.to) ?? list.at(-1))?.rate ?? 1;

  const even = (n) => Math.max(2, Math.floor(n / 2 + 1e-6) * 2);
  /** How big the finished picture is: as recorded, or upright / square with the clip's own sharpness (720 or 1080 across). */
  function outSize(format, width, height) {
    if (format === 'orig') {
      const k = Math.min(1, 1440 / Math.min(width, height), 2560 / Math.max(width, height));
      return { width: even(width * k), height: even(height * k) };
    }
    const across = Math.min(width, height) >= 900 ? 1080 : 720;
    return { width: across, height: format === 'tall' ? (across * 16) / 9 : across };
  }

  /**
   * Which part of the clip's picture goes where. 'fill': { from: { x, y, w, h } (of the clip), to: the whole film }; 'blur': the whole picture
   * (closer with the zoom) in the middle, and `behind` – the part that lies under it, big and blurred. x, y: what of the hidden rest is seen (0 – left / top … 1).
   */
  function frame(p, width, height, W, H) {
    const cover = (zoom, x, y) => {
      const k = Math.min(width / W, height / H) / zoom;
      const [w, h] = [W * k, H * k];
      return { x: (width - w) * x, y: (height - h) * y, w, h };
    };
    const whole = { x: 0, y: 0, w: W, h: H };
    if (p.fit !== 'blur' || Math.abs(width / height - W / H) < 0.01) return { from: cover(p.zoom, p.x, p.y), to: whole, behind: null };
    // the whole picture lies across the film; closer, it grows until it fills the film, then it is cut
    const k = Math.min(W / width, H / height) * p.zoom;
    const [w, h] = [Math.min(W, width * k), Math.min(H, height * k)];
    const [sw, sh] = [w / k, h / k];
    return { from: { x: (width - sw) * p.x, y: (height - sh) * p.y, w: sw, h: sh }, to: { x: (W - w) / 2, y: (H - h) / 2, w, h }, behind: cover(1, 0.5, 0.5) };
  }
  /** How far a drag of dx, dy (parts of the film's picture) moves x and y. */
  function pan(p, width, height, W, H, dx, dy) {
    const { from, to } = frame(p, width, height, W, H);
    const move = (at, d, all, seen, across) => (all - seen < 0.5 ? at : clamp(at - (d * seen) / across / (all - seen), 0, 1));
    return { x: move(p.x, dx * W, width, from.w, to.w), y: move(p.y, dy * H, height, from.h, to.h) };
  }

  /** How a caption comes in and goes: { alpha, scale } at the second s of the clip – null when it is not there. */
  function captionAt(c, s) {
    if (s < c.from || s >= c.to || !c.text.trim()) return null;
    if (!c.pop) return { alpha: 1, scale: 1 };
    const a = clamp((s - c.from) / 0.22, 0, 1);
    const b = clamp((c.to - s) / 0.12, 0, 1);
    const back = 1 + 2.2 * (a - 1) ** 3 + 1.2 * (a - 1) ** 2; // a little too far, then it sits
    return { alpha: Math.min(a * 2.5, b, 1), scale: a < 1 ? 0.6 + 0.4 * back : 1 };
  }

  /* ── the sound ── */
  /** A track's value between two samples: the clip slowed down sounds slower and deeper, as on a tape. */
  const between = (line, at) => {
    const i = Math.floor(at);
    if (i < 0 || i >= line.length) return 0;
    const a = line[i];
    return a + ((i + 1 < line.length ? line[i + 1] : a) - a) * (at - i);
  };
  /**
   * `n` samples of the finished sound from sample `first` on – written into left and right.
   *   clip   { rate, left, right, start (s of the clip where its first sample stands) } | null      music   { rate, left, right, loops } | null
   */
  function mix({ list, project, clip, music, rate, first, n, left, right }) {
    const all = total(list);
    const m = project.music;
    let k = 0;
    for (let i = 0; i < n; i += 1) {
      const t = (first + i) / rate;
      let l = 0;
      let r = 0;
      if (clip && project.clip > 0 && t < all) {
        while (k + 1 < list.length && t >= list[k].end) k += 1;
        const at = (list[k].from + (t - list[k].at) * list[k].rate - clip.start) * clip.rate;
        l = between(clip.left, at) * project.clip;
        r = between(clip.right, at) * project.clip;
      }
      if (music && m && m.volume > 0 && t < all) {
        let at = (t + m.start) * music.rate;
        if (music.loops) at %= music.left.length;
        const loud = m.volume * (m.fade > 0 ? clamp((all - t) / m.fade, 0, 1) : 1) * clamp(t / 0.02, 0, 1);
        l += between(music.left, at) * loud;
        r += between(music.right, at) * loud;
      }
      left[i] = soft(l);
      right[i] = soft(r);
    }
  }
  /** Loud on loud: bent over gently above 0.85, so nothing crackles. */
  const soft = (v) => {
    const a = Math.abs(v);
    return a <= 0.85 ? v : Math.sign(v) * (0.85 + 0.15 * Math.tanh((a - 0.85) / 0.15));
  };

  /** The loudest of each of n stretches (0–1): the wave under the timeline. */
  function peaks(line, n) {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const [a, b] = [Math.floor((i * line.length) / n), Math.floor(((i + 1) * line.length) / n)];
      const step = Math.max(1, Math.floor((b - a) / 200));
      for (let j = a; j < b; j += step) out[i] = Math.max(out[i], Math.abs(line[j]));
    }
    return out;
  }

  /** Bits a second for the encoder: sharp enough that TikTok's own packing is what one sees, not ours. */
  const bitrate = (width, height, fps) => Math.round(clamp(width * height * fps * (fps > 40 ? 0.125 : 0.15), 4e6, 20e6) / 1e5) * 1e5;

  /** Bars in as few rows as they need (the captions over the timeline): the row of each. */
  function rows(spans) {
    const ends = [];
    const out = new Array(spans.length).fill(0);
    for (const i of spans.map((_, n) => n).sort((a, b) => spans[a].from - spans[b].from)) {
      let r = ends.findIndex((e) => e <= spans[i].from + 1e-6);
      if (r < 0) r = ends.length;
      ends[r] = spans[i].to;
      out[i] = r;
    }
    return out;
  }

  return { RATES, FORMATS, FONTS, LOOKS, COLORS, LOOPS, MAX_CAPTIONS, MAX_PARTS, MAX_TEXT, SHORTEST, SHORTEST_PART, LONGEST, LONGEST_FILM, SAFE, fresh, clean, untouched, stretches, total, toClip, toFilm, rateAt, outSize, frame, pan, captionAt, mix, soft, peaks, bitrate, rows, clamp };
});
