'use strict';

/* The scene behind the page (tools/art/world.py). It has a map of how far everything is, so it turns a little with the mouse; over it a few embers, as in
   Hammer Launcher. The scene is drawn only while something moves; the embers about 20 times a second, and only on Start. */
HB.stage = (() => {
  const canvas = document.getElementById('stage');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  const root = document.documentElement;
  let hold = false;
  let mx = 0;
  let my = 0;
  let x = 0;
  let y = 0;
  let mix = 1;
  let from = null;
  let to = null;
  let raf = 0;
  let last = 0;
  const textures = new Map();

  let u = null;
  if (gl) {
    const shader = (type, text) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;v.y=1.-v.y;gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, `precision mediump float;varying vec2 v;uniform sampler2D A,Ad,B,Bd;uniform vec2 m,s;uniform float k;
      vec3 look(sampler2D c,sampler2D d,float z){vec2 q=(v-.5)*s*(.955-z)+.5;float h=texture2D(d,q).r-.45;q+=m*h;h=texture2D(d,q).r-.45;return texture2D(c,(v-.5)*s*(.955-z)+.5+m*h).rgb;}
      void main(){vec3 b=look(B,Bd,0.);if(k<1.){vec3 a=look(A,Ad,.02*k);b=mix(a,b,k);}gl_FragColor=vec4(b,1.);}`));
    gl.linkProgram(p);
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(p, 0, 'a');
    gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0);
    u = Object.fromEntries(['A', 'Ad', 'B', 'Bd', 'm', 's', 'k'].map((n) => [n, gl.getUniformLocation(p, n)]));
    ['A', 'Ad', 'B', 'Bd'].forEach((n, i) => gl.uniform1i(u[n], i));
  }

  const load = (src) => new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => i.decode().then(() => ok(i), () => ok(i));
    i.onerror = no;
    i.src = src;
  });
  async function texture(name) {
    if (!textures.has(name)) {
      textures.set(name, Promise.all([load(`assets/bg/${name}.webp`), load(`assets/bg/${name}-depth.webp`)]).then((list) => list.map((img) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        return t;
      })));
      textures.get(name).catch(() => textures.delete(name));
    }
    return textures.get(name);
  }

  function size() {
    const r = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(innerWidth * r);
    canvas.height = Math.round(innerHeight * r);
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    wake();
  }
  function draw(now) {
    raf = 0;
    const dt = Math.min(60, now - (last || now));
    last = now;
    const calm = root.classList.contains('still') || matchMedia('(prefers-reduced-motion:reduce)').matches;
    const e = 1 - Math.exp(-dt / 170);
    x += (mx - x) * e;
    y += (my - y) * e;
    mix = calm ? 1 : Math.min(1, mix + dt / 480);
    root.style.setProperty('--px', x.toFixed(3));
    root.style.setProperty('--py', y.toFixed(3));
    if (gl && to) {
      const screen = innerWidth / innerHeight;
      const pic = 16 / 9;
      gl.uniform2f(u.s, screen > pic ? 1 : screen / pic, screen > pic ? pic / screen : 1);
      gl.uniform2f(u.m, x * 0.021, y * 0.015);
      gl.uniform1f(u.k, mix * mix * (3 - 2 * mix));
      [...(from ?? to), ...to].forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (mix < 1 || Math.abs(mx - x) > 0.002 || Math.abs(my - y) > 0.002) wake();
    else last = 0;
  }
  const wake = () => (raf ||= hold ? 0 : requestAnimationFrame(draw));

  addEventListener('resize', size);
  addEventListener('pointermove', (e) => {
    if (hold || !HB.state.settings.motion) return;
    mx = (e.clientX / innerWidth) * 2 - 1;
    my = (e.clientY / innerHeight) * 2 - 1;
    wake();
  });
  document.addEventListener('mouseleave', () => {
    mx = my = 0;
    wake();
  });
  /* the embers: soft warm specks that rise and burn out */
  const air = document.getElementById('embers');
  const pen = air.getContext('2d');
  const speck = document.createElement('canvas');
  speck.width = speck.height = 32;
  {
    const c = speck.getContext('2d');
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    [[0, 'rgba(255,244,214,1)'], [0.16, 'rgba(255,150,58,.95)'], [0.45, 'rgba(255,150,58,.26)'], [1, 'rgba(255,150,58,0)']].forEach(([a, b]) => g.addColorStop(a, b));
    c.fillStyle = g;
    c.fillRect(0, 0, 32, 32);
  }
  const born = (anywhere) => ({ x: Math.random() * innerWidth, y: anywhere ? Math.random() * innerHeight : innerHeight + 8, r: 2.4 + Math.random() * 5, vy: 7 + Math.random() * 20, sway: 3 + Math.random() * 9, t: Math.random() * 6.28, life: anywhere ? 0.3 + Math.random() * 0.7 : 1, fade: 1 / (12 + Math.random() * 16), a: 0.35 + Math.random() * 0.6 });
  let parts = [];
  let beat = 0;
  let then = 0;
  const quiet = () => hold || document.body.dataset.page !== 'start' || root.classList.contains('still') || matchMedia('(prefers-reduced-motion:reduce)').matches;
  function glowing() {
    if (quiet()) {
      clearInterval(beat);
      beat = 0;
      pen.clearRect(0, 0, air.width, air.height);
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.2, (now - then) / 1000);
    then = now;
    pen.clearRect(0, 0, air.width, air.height);
    const fast = asked === 'start-go' ? 3.2 : 1;
    parts = parts.map((p) => {
      const q = { ...p, t: p.t + dt, y: p.y - p.vy * dt * fast, x: p.x + Math.sin(p.t) * p.sway * dt, life: p.life - p.fade * dt * fast };
      return q.life <= 0 || q.y < -10 ? born(false) : q;
    });
    for (const p of parts) {
      pen.globalAlpha = Math.max(0, p.a * Math.min(1, p.life * 3) * (0.78 + 0.22 * Math.sin(p.t * 3)));
      pen.drawImage(speck, p.x - p.r * 2, p.y - p.r * 2, p.r * 4, p.r * 4);
    }
  }
  function light() {
    if (quiet()) return glowing();
    if (air.width !== innerWidth || air.height !== innerHeight) {
      air.width = innerWidth;
      air.height = innerHeight;
    }
    const n = Math.min(56, Math.round((34 * innerWidth * innerHeight) / (1366 * 768)));
    parts = Array.from({ length: n }, (_, i) => parts[i] ?? born(true));
    if (!beat) {
      then = performance.now();
      beat = setInterval(glowing, 50);
    }
    return undefined;
  }
  let asked = '';
  addEventListener('resize', light);
  size();
  return {
    async show(name) {
      light();
      if (asked === name) return;
      asked = name;
      if (!gl) { // a computer without WebGL: the same picture, only still
        canvas.style.background = `#1a0b10 url(assets/bg/${name}.webp) center/cover`;
        return;
      }
      try {
        const t = await texture(name);
        if (asked !== name) return;
        from = to;
        to = t;
        mix = from ? 0 : 1;
        wake();
      } catch {
        // without the picture the window is simply dark
      }
    },
    /** While a game runs or nobody sees the window nothing is drawn at all. */
    hold(on) {
      hold = on;
      if (!on) wake();
      light();
    },
    held: () => hold,
    calm() {
      mx = my = 0;
      wake();
      light();
    },
  };
})();
