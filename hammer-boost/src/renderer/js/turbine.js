'use strict';

/* The core: rendered pictures put together live. The rotor turns (24 pictures of one blade's step), the 60 lamps light up as much as is done, and
   the heat behind the blades follows what the app does. set({ heat 0–1, speed (degrees a second), part 0–1, run: lamps chasing }) */
HB.turbine = (() => {
  const C = window.HB_CORE;
  const load = async (src, w, h) => {
    const b = await (await fetch(src)).blob();
    return createImageBitmap(b, w ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' } : undefined);
  };
  let pictures = null;
  let madeFor = 0;
  /** Loaded once for the size they are drawn in – no bigger than needed. */
  function get(px) {
    if (pictures && px <= madeFor * 1.15) return pictures;
    madeFor = px;
    const k = px / C.size;
    const [x0, y0, x1, y1] = C.rotor;
    const w = Math.round((x1 - x0) * k);
    const h = Math.round((y1 - y0) * k);
    pictures = Promise.all([load('assets/core/housing-cold.webp', px, px), load('assets/core/housing-hot.webp', px, px), ...Array.from({ length: C.frames }, (_, i) => load(`assets/core/rotor-${String(i).padStart(2, '0')}.webp`, w, h))]).then(([cold, hot, ...rotor]) => ({ cold, hot, rotor }));
    pictures.catch(() => (pictures = null));
    return pictures;
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const now = { heat: 0.12, speed: 7, part: 0 };
    const want = { heat: 0.12, speed: 7, part: 0, run: false };
    let angle = 0;
    let chase = 0;
    let pics = null;
    let dead = false;
    let raf = 0;
    let last = 0;
    let drawn = 0;
    let lx = 0;
    let ly = 0;

    const lamps = (a, b, k) => {
      ctx.beginPath();
      C.inner.slice(a, b + 1).forEach(([x, y], i) => (i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k)));
      C.outer.slice(a, b + 1).reverse().forEach(([x, y]) => ctx.lineTo(x * k, y * k));
      ctx.closePath();
    };
    function draw(t) {
      raf = 0;
      if (dead || !pics) return;
      const dt = Math.min(80, t - (last || t));
      last = t;
      const e = 1 - Math.exp(-dt / 420);
      for (const n of ['heat', 'speed', 'part']) now[n] += (want[n] - now[n]) * (n === 'part' ? 1 - Math.exp(-dt / 260) : e);
      angle = (angle + (now.speed * dt) / 1000) % 360;
      chase = (chase + dt * 0.045) % 60;
      const slow = now.speed < 30 ? 32 : 15; // calm: 30 pictures a second are enough
      if (t - drawn < slow) return next();
      drawn = t;

      const s = canvas.width;
      const k = s / C.size;
      const [cx, cy] = C.center.map((v) => v * k);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, s, s);
      // the dark behind the rotor (it stands a little deeper, so it moves less than the ring)
      ctx.fillStyle = '#0b0605';
      ctx.beginPath();
      ctx.arc(cx, cy, 285 * k, 0, 7);
      ctx.fill();
      const step = (((angle * C.blades) / 360) * C.frames) % C.frames;
      const x = (C.rotor[0] - lx * 2.6) * k;
      const y = (C.rotor[1] - ly * 2.2) * k;
      const w = (C.rotor[2] - C.rotor[0]) * k;
      const h = (C.rotor[3] - C.rotor[1]) * k;
      if (now.speed > 150) { // fast: the eye sees the blades run together
        const n = 5;
        for (let i = 0; i < n; i += 1) {
          ctx.globalAlpha = 1 / (i + 1);
          ctx.drawImage(pics.rotor[Math.floor(step + (i * C.frames) / n) % C.frames], x, y, w, h);
        }
      } else {
        const i = Math.floor(step);
        ctx.globalAlpha = 1;
        ctx.drawImage(pics.rotor[i % C.frames], x, y, w, h);
        ctx.globalAlpha = step - i;
        ctx.drawImage(pics.rotor[(i + 1) % C.frames], x, y, w, h);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = `rgba(6,4,5,${(0.58 * (1 - Math.min(1, now.heat))).toFixed(3)})`;
      ctx.fillRect(0, 0, s, s);
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(pics.cold, 0, 0, s, s);
      const lit = now.part * 60;
      const whole = Math.floor(lit + 0.02);
      if (want.run) {
        for (const o of [0, 20, 40]) {
          const a = Math.floor(chase + o) % 60;
          for (let j = 0; j < 9; j += 1) {
            const i = (a - j + 60) % 60;
            ctx.save();
            lamps(i, i + 1, k);
            ctx.clip();
            ctx.globalAlpha = 1 - j / 9;
            ctx.drawImage(pics.hot, 0, 0, s, s);
            ctx.restore();
          }
        }
      } else if (whole > 0) {
        ctx.save();
        lamps(0, Math.min(60, whole), k);
        ctx.clip();
        ctx.drawImage(pics.hot, 0, 0, s, s);
        ctx.restore();
      }
      // the glow in the air in front of it
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(cx, cy, 90 * k, cx, cy, 480 * k);
      const a = 0.05 + now.heat * 0.3;
      g.addColorStop(0, `rgba(255,110,24,${(a * 0.7).toFixed(3)})`);
      g.addColorStop(0.45, `rgba(255,86,14,${(a * 0.5).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,70,10,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      ctx.globalCompositeOperation = 'source-over';
      next();
    }
    const still = () => document.documentElement.classList.contains('still') || matchMedia('(prefers-reduced-motion:reduce)').matches;
    function next() {
      if (dead || raf || HB.stage.held()) return;
      const settled = ['heat', 'part'].every((n) => Math.abs(want[n] - now[n]) < 0.004);
      if (still() && settled) return; // one still picture
      raf = requestAnimationFrame(draw);
    }
    async function size() {
      const css = canvas.clientWidth;
      if (!css) return;
      const px = Math.min(C.size, Math.round(css * Math.min(devicePixelRatio || 1, 2)));
      if (px !== canvas.width) canvas.width = canvas.height = px;
      pics = await get(px).catch(() => null);
      drawn = 0;
      next();
    }
    const watch = new ResizeObserver(size);
    watch.observe(canvas);
    const off = HB.bus.on('look', (p) => ((lx = p.x), (ly = p.y), still() && ((drawn = 0), next())));
    const offWake = HB.bus.on('wake', () => ((last = 0), next()));
    return {
      set(o) {
        Object.assign(want, o);
        if (still()) Object.assign(now, { heat: want.heat, part: want.part });
        drawn = 0;
        next();
      },
      jump: () => Object.assign(now, { heat: want.heat, part: want.part, speed: want.speed }),
      stop() {
        dead = true;
        cancelAnimationFrame(raf);
        watch.disconnect();
        off();
        offWake();
      },
    };
  }
  return { create };
})();
