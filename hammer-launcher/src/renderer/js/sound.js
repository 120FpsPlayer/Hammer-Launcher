'use strict';
/*
 * Muzyka w launcherze – the launcher's own calm music (assets/audio/ambient.ogg, made in code by scripts/gen-sounds.py:
 * nothing downloaded, nothing anyone else owns) and soft sounds for clicks and the big buttons.
 *
 *   - on by default, quiet (Ustawienia → Dźwięk: music on / off, the volume, the button sounds);
 *   - the speaker in the title bar mutes everything at once (soundMuted) – the choice is remembered;
 *   - the music rests while a game runs, and while nobody sees the window (minimised, hidden in the tray, another
 *     virtual desktop), and comes back softly;
 *   - no sound card, a file that cannot be played, a system that refuses to play: the launcher stays quiet and works.
 */

(() => {
  const { state, bus, api } = HS;

  const FADE_MS = 1200;
  // The slider is in per cent; the ear hears loudness on a curve – 25 % sounds like „quietly in the background”.
  const curve = (percent) => Math.pow(Math.min(100, Math.max(0, Number(percent) || 0)) / 100, 1.6);

  let music = null; // the <audio> element, made on first need
  let broken = false; // the music cannot play on this computer – not asked again
  let shown = !document.hidden; // the window is seen
  let fadeTimer = null;
  let started = false; // HS.sound.start() was called (the launcher has its settings)

  const settings = () => state.settings ?? {};
  const muted = () => settings().soundMuted === true;
  const volume = () => curve(settings().musicVolume ?? 25);
  /** Should the music be playing right now? */
  const wanted = () => started && !broken && !muted() && settings().musicOn !== false && shown && state.running.size === 0 && volume() > 0;

  function element() {
    if (music || broken) return music;
    try {
      music = new Audio('assets/audio/ambient.ogg');
      music.loop = true;
      music.preload = 'auto';
      music.volume = 0;
      music.addEventListener('error', () => {
        broken = true; // a missing file or no way to decode it: silence, never an error for the player
        music = null;
      });
    } catch {
      broken = true;
      music = null;
    }
    return music;
  }

  /** Moves the music's volume to `to` over the fade, then pauses it when it reached 0 and `pause` is set. */
  function fadeTo(to, pause) {
    const el = element();
    if (!el) return;
    clearInterval(fadeTimer);
    const from = el.volume;
    const t0 = performance.now();
    fadeTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / FADE_MS);
      try {
        el.volume = Math.min(1, Math.max(0, from + (to - from) * (k * k * (3 - 2 * k))));
      } catch {
        // (a volume the element refuses – the next step tries again)
      }
      if (k >= 1) {
        clearInterval(fadeTimer);
        if (pause && el.volume === 0) el.pause();
      }
    }, 40);
  }

  /** Plays or rests the music after any change: the settings, a game, the window shown or hidden. */
  function sync() {
    if (!started) return;
    if (wanted()) {
      const el = element();
      if (!el) return;
      if (el.paused) {
        const playing = el.play();
        // No sound device, or the system says no: quiet, and the launcher goes on.
        playing?.catch?.(() => {
          el.pause();
        });
      }
      fadeTo(volume(), false);
    } else if (music && !music.paused) fadeTo(0, true);
  }

  /* ── the button sounds ── */
  const POOL = 3;
  const pools = new Map(); // name → { list, next }
  let lastHover = 0;
  function blip(name, level) {
    if (!started || muted() || settings().uiSounds === false || !shown) return;
    let pool = pools.get(name);
    if (!pool) {
      pool = { list: [], next: 0, broken: false };
      pools.set(name, pool);
    }
    if (pool.broken) return;
    try {
      if (pool.list.length < POOL) {
        const el = new Audio(`assets/audio/${name}.ogg`);
        el.addEventListener('error', () => (pool.broken = true));
        pool.list.push(el);
      }
      const el = pool.list[pool.next % pool.list.length];
      pool.next += 1;
      el.volume = Math.min(1, level * Math.max(0.25, Math.sqrt(curve(settings().musicVolume ?? 25)) * 1.4));
      el.currentTime = 0;
      el.play()?.catch?.(() => {});
    } catch {
      pool.broken = true;
    }
  }
  const CLICKABLE = 'button, .nav-item, [role="menuitem"], .inst-card, .isle, .swatch, label.switch';
  // The big buttons get a soft tick when pointed at – not every small one (that would be noise).
  const HOVERED = '.btn.primary, .go, .play-btn, .nav-item, .subtab, .hub-tab, .inst-card, .isle .plate';
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target instanceof Element ? e.target.closest(CLICKABLE) : null;
      if (target && !target.disabled) blip('click', 0.55);
    },
    true,
  );
  document.addEventListener(
    'mouseover',
    (e) => {
      const target = e.target instanceof Element ? e.target.closest(HOVERED) : null;
      if (!target || target.disabled || target.contains(e.relatedTarget)) return;
      const now = performance.now();
      if (now - lastHover < 90) return;
      lastHover = now;
      blip('hover', 0.35);
    },
    true,
  );

  /* ── what changes it ── */
  document.addEventListener('visibilitychange', () => {
    shown = !document.hidden;
    sync();
  });
  api.on('window:visible', ({ shown: visible }) => {
    shown = Boolean(visible) && !document.hidden;
    sync();
  });
  bus.on('settings', sync);
  bus.on('game', sync);

  HS.sound = {
    /** Called once the launcher has its settings (app.js). */
    start() {
      started = true;
      sync();
    },
    sync,
    /** The speaker in the title bar: everything quiet, or back. */
    toggleMute: () => state.setSettings({ soundMuted: !muted() }),
    muted,
    /** Whether the music can play on this computer (false after a sound device or file error). */
    available: () => !broken,
    curve,
  };
})();
