'use strict';
/* HS.emoteTune – what one hears with an emote in its window: the game's own tune of it (hammer-client core/EmoteTunes.java, baked into
   assets/emotes/rigs.js as [when, which note block, how high, how loud]), played on small synthetic instruments that stand in for the note
   blocks – nothing of Minecraft's sounds is in the launcher. Silent until somebody presses the loudspeaker; the choice holds until the
   launcher is closed, and „Wycisz” in Ustawienia → Dźwięk silences it too. */
(() => {
  const HS = window.HS;
  const { h, icon, state } = HS;
  /** F♯3, the lowest note of a harp's note block. */
  const LOWEST = 184.997;
  const MOST = 48; // notes sounding at once
  /** Each note block: how many octaves from the harp, the wave, how long it rings (s), how loud, and what it is besides a plain tone. */
  const INSTRUMENTS = [
    { o: 0, wave: 'triangle', ring: 0.7, loud: 0.5 }, // harp
    { o: -2, wave: 'triangle', ring: 0.45, loud: 0.95, body: 'sine' }, // bass
    { noise: 1800, ring: 0.16, loud: 0.5 }, // snare
    { noise: 7000, ring: 0.05, loud: 0.3 }, // hat
    { drum: true, ring: 0.26, loud: 1 }, // big drum
    { o: 2, wave: 'sine', ring: 1.1, loud: 0.34 }, // bell
    { o: 1, wave: 'sine', ring: 0.5, loud: 0.4, soft: 0.05 }, // flute
    { o: 2, wave: 'sine', ring: 1.3, loud: 0.3, body: 'triangle' }, // chime
    { o: -1, wave: 'sawtooth', ring: 0.55, loud: 0.34, dark: 1900 }, // guitar
    { o: 2, wave: 'triangle', ring: 0.16, loud: 0.4 }, // xylophone
    { o: 0, wave: 'sine', ring: 0.8, loud: 0.45, body: 'triangle' }, // iron xylophone
    { o: 1, wave: 'square', ring: 0.1, loud: 0.16 }, // cow bell
    { o: -2, wave: 'sawtooth', ring: 0.6, loud: 0.5, dark: 500 }, // didgeridoo
    { o: 0, wave: 'square', ring: 0.24, loud: 0.17 }, // bit
    { o: 0, wave: 'sawtooth', ring: 0.28, loud: 0.26, dark: 3200 }, // banjo
    { o: 0, wave: 'triangle', ring: 0.6, loud: 0.42, body: 'square' }, // pling
  ];

  let desk = null; // { audio, out, hiss } – what the notes are played on
  let sounding = 0;
  let loud = false;

  const muted = () => state.settings?.soundMuted === true;
  /** The sound of the launcher starts with the first press of the loudspeaker – never by itself. */
  function start() {
    if (desk) return desk.audio.resume?.();
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (Context) desk = deskOf(new Context());
    return undefined;
  }
  function deskOf(audio) {
    const press = audio.createDynamicsCompressor();
    const out = audio.createGain();
    out.gain.value = 0.32;
    out.connect(press);
    press.connect(audio.destination);
    const hiss = audio.createBuffer(1, audio.sampleRate * 0.4, audio.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return { audio, out, hiss };
  }

  /** One note on a desk, at a moment of its clock (or now). */
  function sound([, which, pitch, volume], { audio, out, hiss } = desk, when = audio.currentTime + 0.01) {
    const kind = INSTRUMENTS[which];
    if (!kind || (!(audio instanceof (window.OfflineAudioContext ?? Object)) && sounding >= MOST)) return;
    const now = when;
    const gain = audio.createGain();
    const top = Math.max(0.001, volume * kind.loud);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(top, now + (kind.soft ?? 0.004));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind.soft ?? 0) + kind.ring);
    gain.connect(out);
    const speed = 2 ** ((pitch - 12) / 12);
    const last = [];
    if (kind.noise) {
      const src = audio.createBufferSource();
      src.buffer = hiss;
      src.playbackRate.value = Math.min(2, speed);
      const cut = audio.createBiquadFilter();
      cut.type = 'highpass';
      cut.frequency.value = kind.noise * Math.min(1.6, speed);
      src.connect(cut);
      cut.connect(gain);
      last.push(src);
    } else if (kind.drum) {
      const o = audio.createOscillator();
      o.frequency.setValueAtTime(150 * speed, now);
      o.frequency.exponentialRampToValueAtTime(46 * speed, now + 0.12);
      o.connect(gain);
      last.push(o);
    } else {
      const hz = LOWEST * 2 ** (pitch / 12 + kind.o);
      let into = gain;
      if (kind.dark) {
        into = audio.createBiquadFilter();
        into.type = 'lowpass';
        into.frequency.setValueAtTime(kind.dark * 2, now);
        into.frequency.exponentialRampToValueAtTime(kind.dark * 0.6, now + kind.ring);
        into.connect(gain);
      }
      for (const [wave, off, level] of [[kind.wave, 0, 1], ...(kind.body ? [[kind.body, 5, 0.35]] : [])]) {
        const o = audio.createOscillator();
        o.type = wave;
        o.frequency.value = hz;
        o.detune.value = off;
        const part = audio.createGain();
        part.gain.value = level;
        o.connect(part);
        part.connect(into);
        last.push(o);
      }
    }
    sounding += 1;
    last[0].onended = () => {
      sounding -= 1;
      gain.disconnect();
    };
    for (const node of last) {
      node.start(now);
      node.stop(now + (kind.soft ?? 0) + kind.ring + 0.02);
    }
  }

  const tuneOf = (id) => window.HS_EMOTE_RIGS?.tunes?.[id] ?? [];
  const has = (id) => tuneOf(id).length > 0;
  /** Plays what begins between two moments of an emote (seconds); a new round starts from its beginning. */
  function play(id, before, now) {
    if (!loud || !desk || muted()) return;
    const from = now < before ? -1 : before;
    for (const note of tuneOf(id)) if (note[0] > from && note[0] <= now) sound(note);
  }
  /** The whole tune of an emote as sound data (44.1 kHz, one channel) – for the films and pictures made of the launcher. */
  async function record(id, seconds) {
    const audio = new window.OfflineAudioContext(1, Math.ceil(44100 * seconds), 44100);
    const on = deskOf(audio);
    for (const note of tuneOf(id)) sound(note, on, note[0] + 0.005);
    return (await audio.startRendering()).getChannelData(0);
  }

  /** The loudspeaker of an emote's window; `set(on)` is told at once and with every press. */
  function button(set) {
    const el = h('button.emote-sound', { type: 'button' });
    const show = () => {
      el.classList.toggle('on', loud);
      el.setAttribute('aria-pressed', String(loud));
      el.title = loud ? 'Wycisz emotkę' : 'Posłuchaj emotki';
      el.setAttribute('aria-label', el.title);
      el.replaceChildren(icon(loud ? 'volume' : 'volume-off'));
      set(loud);
    };
    el.addEventListener('click', () => {
      loud = !loud;
      if (loud) start();
      show();
    });
    show();
    return el;
  }

  HS.emoteTune = { has, play, button, record, debug: () => ({ loud, sounding, on: Boolean(desk) }) };
})();
