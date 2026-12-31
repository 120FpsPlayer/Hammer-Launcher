'use strict';

/* The background: wide waves of silk and glass in Hammer's colours that flow all the time – worked out by the graphics card, no pictures.
   Every page has its own mood (MOODS): the same waves turn, spread and change speed when the page changes, and BOOST makes them race.
   It must cost next to nothing: about 30 pictures a second when calm, none at all while a game runs or nobody sees the window, one still picture for
   whoever switched movement off and for a computer that draws with its processor. */
HB.stage = (() => {
  const canvas = document.getElementById('stage');
  const root = document.documentElement;
  const WAVES = 6;
  const LONG = 200; // steps along a wave
  const WIDE = 20; // and across it
  const DUST = 110;

  /* roll: the slope of the whole bundle · x, y: where it stands · amp, deep: how high it swings, to us and away · twist, turn: how it winds · wide: a wave's width ·
     gap: how far one wave runs ahead of the next · n: how many · fold: small folds · pace: speed (below nought: backwards) · silk: fine threads ·
     beat: lights that run along the threads · dust · glow · a, b, c: shadow, body, light */
  const MOODS = {
    start: { roll: 0.3, x: 0.2, y: -0.15, amp: 0.62, deep: 0.8, twist: 1.0, turn: 0.75, wide: 1.02, gap: 0.62, n: 6, fold: 0.05, pace: 0.46, silk: 0.6, beat: 0.4, dust: 1, glow: 1, a: [0.2, 0.05, 0.1], b: [0.93, 0.4, 0.1], c: [1, 0.86, 0.62] },
    games: { roll: -0.26, x: 0.4, y: -0.35, amp: 0.8, deep: 0.9, twist: 1.2, turn: 0.3, wide: 0.86, gap: 0.8, n: 6, fold: 0.06, pace: 0.42, silk: 0.5, beat: 0.35, dust: 0.9, glow: 1, a: [0.17, 0.05, 0.16], b: [0.9, 0.33, 0.14], c: [1, 0.8, 0.62] },
    tweaks: { roll: 0.62, x: 0.7, y: -0.1, amp: 0.45, deep: 1, twist: 0.9, turn: -0.35, wide: 0.95, gap: 0.45, n: 6, fold: 0.05, pace: 0.4, silk: 0.9, beat: 0.5, dust: 0.8, glow: 1, a: [0.2, 0.06, 0.07], b: [0.93, 0.46, 0.1], c: [1, 0.87, 0.6] },
    ping: { roll: 0.06, x: 0, y: -0.45, amp: 0.5, deep: 0.7, twist: 0.9, turn: -0.2, wide: 0.72, gap: 1.1, n: 6, fold: 0.03, pace: 0.52, silk: 1, beat: 1, dust: 0.8, glow: 1, a: [0.2, 0.04, 0.12], b: [0.92, 0.34, 0.18], c: [1, 0.84, 0.66] },
    clean: { roll: -0.12, x: 0, y: -0.75, amp: 0.4, deep: 0.6, twist: 0.75, turn: -0.25, wide: 1.05, gap: 0.55, n: 5, fold: 0.05, pace: 0.34, silk: 0.35, beat: 0.25, dust: 1, glow: 0.88, a: [0.2, 0.07, 0.09], b: [0.92, 0.47, 0.18], c: [1, 0.88, 0.7] },
    fps: { roll: 0.14, x: 0, y: -0.35, amp: 0.4, deep: 1.2, twist: 1.5, turn: 0.2, wide: 0.72, gap: 1.5, n: 6, fold: 0.02, pace: 0.95, silk: 1, beat: 0.9, dust: 0.9, glow: 1, a: [0.19, 0.04, 0.09], b: [0.96, 0.38, 0.08], c: [1, 0.85, 0.58] },
    history: { roll: -0.52, x: 0.5, y: -0.2, amp: 0.55, deep: 0.8, twist: 1.1, turn: -0.3, wide: 0.95, gap: 0.6, n: 5, fold: 0.05, pace: -0.42, silk: 0.6, beat: 0.5, dust: 0.8, glow: 0.95, a: [0.16, 0.05, 0.13], b: [0.88, 0.36, 0.14], c: [1, 0.82, 0.62] },
    settings: { roll: 0.42, x: 1.1, y: -0.5, amp: 0.4, deep: 0.6, twist: 0.8, turn: 0, wide: 0.9, gap: 0.5, n: 5, fold: 0.04, pace: 0.3, silk: 0.5, beat: 0.2, dust: 0.7, glow: 0.9, a: [0.17, 0.05, 0.1], b: [0.9, 0.42, 0.12], c: [1, 0.84, 0.64] },
  };
  /** While BOOST works or a game has just started. */
  const RACE = { pace: 3, beat: 1.15, amp: 1.18, glow: 1.28 };

  const FLAT = `#version 300 es
in vec2 q;out vec2 v;void main(){v=q*.5+.5;gl_Position=vec4(q,0.,1.);}`;
  /* the air behind the waves: a dark evening with slow lights in it */
  const AIR = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform vec2 S,M;uniform float T,glow,race;uniform vec3 a,b,c;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float spot(vec2 p,vec2 at,float r){vec2 d=p-at;return exp(-dot(d,d)/(r*r));}
void main(){
  vec2 p=(v-.5)*vec2(S.x/S.y,1.);
  p+=.05*vec2(sin(p.y*3.+T*.31),cos(p.x*2.4-T*.27));
  vec3 k=mix(vec3(.085,.03,.05),a*.82,smoothstep(-.5,.7,p.y+.25*sin(p.x*1.4+T*.17)));
  k+=b*.30*glow*spot(p,vec2(.34+.12*sin(T*.21)+M.x*.02,-.06+.08*cos(T*.26)),.52);
  k+=vec3(.42,.08,.2)*.42*spot(p,vec2(-.52+.1*cos(T*.18),.22+.07*sin(T*.24)),.5);
  k+=b*.16*spot(p,vec2(.78,-.5+.06*sin(T*.3)),.42);
  k+=c*.10*race*spot(p,vec2(.1,-.05),.7);
  o=vec4(k+(h(gl_FragCoord.xy)-.5)/255.*1.6,1.);}`;
  const WAVE = `#version 300 es
precision highp float;in vec2 q;out vec3 N,P;out vec2 Q;out float X;
uniform vec4 A,B,C;uniform vec2 S,M;uniform float T,I,shock;
// A: roll x y amp   B: deep twist turn wide   C: gap fold - -
vec3 at(vec2 q){
  float x=q.x*5.4,p=I*C.x;
  float y=A.w*(sin(x*.62+T*.5+p)+.42*sin(x*1.27-T*.37+p*1.7));
  float z=B.x*cos(x*.5-T*.33+p*1.3)-I*.34;
  float t=B.z+B.y*(sin(x*.46+T*.41+p*.9)+.45*sin(x*.97-T*.24+p*2.1));
  float w=B.w*(.8+.26*sin(x*.7+p*2.+T*.2));
  vec3 e=vec3(.22*sin(t*1.3),cos(t),sin(t)),u=vec3(.0,-sin(t),cos(t));
  float r=step(.001,shock)*exp(-pow(x+8.-shock*16.,2.)*.8);
  return vec3(x,y,z)+e*q.y*w+u*(C.y*sin(q.y*5.+x*1.7+T*.7+p)+.1*w*q.y*q.y+.12*r);}
void main(){
  vec3 p=at(q),d=at(q+vec2(.004,0.))-p,e=at(q+vec2(0.,.02))-p;
  N=normalize(cross(d,e));Q=q;X=p.x;
  float s=sin(A.x),k=cos(A.x);mat2 R=mat2(k,s,-s,k);
  p.xy=R*p.xy+A.yz;N.xy=R*N.xy;
  float g=M.x*.07,f=M.y*.05;
  p.xz=mat2(cos(g),sin(g),-sin(g),cos(g))*p.xz;p.yz=mat2(cos(f),sin(f),-sin(f),cos(f))*p.yz;
  P=p;
  float z=6.2-p.z;
  gl_Position=vec4(p.x*2.9*S.y/S.x,p.y*2.9,(z/7.-1.)*z,z);}`;
  const SILK = `#version 300 es
precision highp float;in vec3 N,P;in vec2 Q;in float X;out vec4 o;
uniform vec4 C;uniform vec2 M;uniform float T,I,silk,beat,glow,race,shock,fade,bloom;uniform vec3 a,b,c;
float h(float n){return fract(sin(n*91.7)*4373.1);}
void main(){
  vec3 v=normalize(vec3(0.,0.,6.2)-P),n=normalize(N);n*=sign(dot(n,v));
  float nv=clamp(dot(n,v),0.,1.),rim=pow(1.-nv,2.4),far=I/6.;
  vec2 to=P.xy-vec2(M.x*3.2,-M.y*2.);
  vec3 l=normalize(vec3(.45,.8,.5)),m=normalize(vec3(M.x*3.2,-M.y*2.,2.2)-P);
  float d=dot(n,l)*.5+.5,near=exp(-dot(to,to)*.45);
  vec3 body=mix(b,vec3(.60,.10,.20),clamp(far*.95+.2*sin(X*.8+I),0.,1.)),dark=mix(a*.62,vec3(.13,.02,.07),far);
  vec3 k=mix(dark,body,smoothstep(.34,.9,d));
  k=mix(k,c,.34*smoothstep(.8,1.,d)*(1.-far*.7));
  k+=mix(b,c,.7)*(.46*pow(clamp(dot(n,normalize(l+v)),0.,1.),38.)*(1.-far*.6)+.22*near*pow(clamp(dot(n,normalize(m+v)),0.,1.),10.));
  k+=mix(body,c,.28)*rim*.7;
  // the threads of the silk, and lights that run along some of them
  float w=(Q.y*.5+.5)*46.,fw=fwidth(w),off=abs(fract(w)-.5),thin=1.-smoothstep(.35,.9,fw);
  k*=1.-.15*silk*thin*smoothstep(.5+fw,0.,off);
  float lane=floor(w),run=fract(X*.09*(.6+.5*h(lane))-T*.16*(.7+h(lane+7.))+h(lane+3.));
  float light=pow(run,22.)*smoothstep(1.,.985,run)*1.5*step(.62,h(lane+11.))*(1.-smoothstep(.45,1.1,fw))*smoothstep(.5*run,.0,off);
  k+=c*light*beat*1.3*(1.-far*.5);
  k+=mix(b,c,.6)*(1.-smoothstep(0.,.035,1.-abs(Q.y)))*.42*(1.-far*.5);
  k+=mix(b,c,.35)*exp(-pow(X+8.-shock*16.,2.)*1.1)*step(.001,shock)*(.25+.5*d);
  k*=mix(1.,.62,far)*glow;
  // bright places stay warm: never white, never yellow (under dark glass yellow turns olive)
  k.g=min(k.g,k.r*.6);k.b=min(k.b,k.r*.38);
  float t=k.r;
  if(t>.7)k*=(.7+.3*(1.-exp(-(t-.7)/.42)))/t;
  // to the left, under the words, the waves lie in a deep warm shade (black glass over a bright wave would look muddy)
  k*=mix(vec3(1.),vec3(.58,.40,.36),smoothstep(-.2,-2.6,P.x));
  float side=smoothstep(1.,.8,abs(Q.x));
  if(bloom>.5){o=vec4(k*smoothstep(.42,.85,dot(k,vec3(.4,.5,.1)))*fade*side,fade);return;}
  o=vec4(k,1.)*fade*side*mix(.97,.86,far);}`;
  /* specks in the air: near ones big and soft, far ones small and sharp */
  const MOTE = `#version 300 es
precision highp float;out float A,Z;uniform vec2 S,M;uniform float T,dust,race;
float h(float n){return fract(sin(n*127.1)*43758.5453);}
void main(){
  float i=float(gl_VertexID),z=pow(h(i+.3),2.2),s=.4+z*1.6;
  vec2 p=vec2(fract(h(i+1.1)+T*.012*s*(1.+h(i+5.))),fract(h(i+2.7)+T*.017*s));
  p.x+=.012*sin(T*.7+i);p=p*2.3-1.15;p-=M*vec2(-.03,.03)*s*vec2(-1.,1.);
  gl_Position=vec4(p,0.,1.);
  gl_PointSize=S.y/840.*mix(3.,30.,z*z);
  Z=z;A=dust*mix(.85,.07,smoothstep(.0,.55,z))*(.55+.45*sin(T*(.8+h(i+9.)*1.6)+i*3.))*step(float(gl_VertexID),${DUST}.*(.55+.45*race));}`;
  const SPECK = `#version 300 es
precision highp float;in float A,Z;out vec4 o;uniform vec3 b,c;
void main(){float r=length(gl_PointCoord-.5)*2.;float d=mix(exp(-r*r*5.),smoothstep(1.,.75,r)*(.6+.4*r),smoothstep(.2,.6,Z));o=vec4(mix(b,c,.55-.3*Z)*d*A*(1.-smoothstep(.9,1.,r)),0.);}`;
  const BLUR = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D X;uniform vec2 D;
void main(){vec3 k=texture(X,v).rgb*.1964;k+=(texture(X,v+D*1.41).rgb+texture(X,v-D*1.41).rgb)*.2969;k+=(texture(X,v+D*3.29).rgb+texture(X,v-D*3.29).rgb)*.0945;k+=(texture(X,v+D*5.18).rgb+texture(X,v-D*5.18).rgb)*.0104;o=vec4(k,1.);}`;
  const HALO = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D X;uniform float k;void main(){o=vec4(texture(X,v).rgb*vec3(1.,.8,.7)*k,0.);}`;

  let gl = null;
  let still = false;
  try {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, powerPreference: 'low-power' });
    const about = gl?.getExtension('WEBGL_debug_renderer_info');
    still = /swiftshader|llvmpipe|software|basic render/i.test(about ? gl.getParameter(about.UNMASKED_RENDERER_WEBGL) : '');
  } catch {
    gl = null;
  }

  const programs = {};
  let strip;
  let sheet;
  let bare; // (the specks need no points of their own)
  let small = [];
  let ready = false;
  /** The card's driver translates the programs beside the window; done() once all of them are there. */
  function build(done) {
    const beside = gl.getExtension('KHR_parallel_shader_compile');
    const shader = (type, text) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      return s;
    };
    for (const [name, vs, fs] of [['air', FLAT, AIR], ['wave', WAVE, SILK], ['dust', MOTE, SPECK], ['blur', FLAT, BLUR], ['halo', FLAT, HALO]]) {
      const p = gl.createProgram();
      const parts = [shader(gl.VERTEX_SHADER, vs), shader(gl.FRAGMENT_SHADER, fs)];
      for (const s of parts) gl.attachShader(p, s);
      gl.bindAttribLocation(p, 0, 'q');
      gl.linkProgram(p);
      programs[name] = { p, u: {}, parts };
    }
    const look = () => {
      const list = Object.entries(programs);
      if (beside && !gl.isContextLost() && list.some(([, { p }]) => !gl.getProgramParameter(p, beside.COMPLETION_STATUS_KHR))) return void setTimeout(look, 25);
      for (const [name, { p, u, parts }] of list) {
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return void (gl.isContextLost() || fail(`${name}: ${gl.getProgramInfoLog(p)} ${parts.map((s) => gl.getShaderInfoLog(s)).join(' ')}`));
        for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i -= 1) {
          const { name: n } = gl.getActiveUniform(p, i);
          u[n] = gl.getUniformLocation(p, n);
        }
      }
      ready = true;
      return done();
    };
    const points = [];
    const order = [];
    for (let i = 0; i <= LONG; i += 1) for (let j = 0; j <= WIDE; j += 1) points.push((i / LONG) * 2 - 1, (j / WIDE) * 2 - 1);
    for (let i = 0; i < LONG; i += 1) {
      for (let j = 0; j < WIDE; j += 1) {
        const k = i * (WIDE + 1) + j;
        order.push(k, k + 1, k + WIDE + 1, k + 1, k + WIDE + 2, k + WIDE + 1);
      }
    }
    const mesh = (list, index) => {
      const v = gl.createVertexArray();
      gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      if (index) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
      }
      return v;
    };
    strip = mesh(points, order);
    sheet = mesh([-1, -1, 3, -1, -1, 3]);
    bare = gl.createVertexArray();
    small = [0, 1].map(() => ({ t: gl.createTexture(), f: gl.createFramebuffer() }));
    look();
  }

  /* ── what is seen now ── */
  const copy = (m) => ({ ...m, a: [...m.a], b: [...m.b], c: [...m.c] });
  const blend = (x, y, k) => Object.fromEntries(Object.keys(y).map((n) => [n, Array.isArray(y[n]) ? y[n].map((v, i) => x[n][i] + (v - x[n][i]) * k) : x[n] + (y[n] - x[n]) * k]));
  let mood = copy(MOODS.start);
  let from = mood;
  let to = mood;
  let turn = 1; // 0 → 1: from one page's mood to the next
  let asked = '';
  let race = 0.8; // (the window opens with waves that come to rest)
  let racing = false;
  let shock = 0;
  let time = 40;
  let flow = 1; // the waves slow down before they stand still
  let hold = false;
  let mx = 0;
  let my = 0;
  let x = 0;
  let y = 0;
  let moved = 0;
  let share = 1; // of the window's size; less on a card that does not keep up

  const calm = () => still || root.classList.contains('still') || matchMedia('(prefers-reduced-motion:reduce)').matches;

  function size() {
    const most = 2_100_000; // (soft waves need no more points than Full HD has)
    const r = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(most / (innerWidth * innerHeight || 1))) * share;
    const w = Math.max(2, Math.round(innerWidth * r));
    const h = Math.max(2, Math.round(innerHeight * r));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const sw = Math.max(2, Math.round(w / 6));
    const sh = Math.max(2, Math.round(h / 6));
    for (const s of small) {
      gl.bindTexture(gl.TEXTURE_2D, s.t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.t, 0);
      s.w = sw;
      s.h = sh;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function paint() {
    const m = mood;
    const fast = 1 + (RACE.glow - 1) * race;
    const set = {
      T: time, S: [canvas.width, canvas.height], M: [x, y], race, shock, silk: m.silk, beat: m.beat + (RACE.beat - m.beat) * race, glow: m.glow * fast, dust: m.dust, a: m.a, b: m.b, c: m.c,
      A: [m.roll, m.x, m.y, m.amp * (1 + (RACE.amp - 1) * race)], B: [m.deep, m.twist, m.turn, m.wide], C: [m.gap, m.fold, 0, 0],
    };
    const use = (name, more = {}) => {
      const { p, u } = programs[name];
      gl.useProgram(p);
      for (const [n, v] of Object.entries({ ...set, ...more })) {
        if (!u[n]) continue;
        if (Array.isArray(v)) gl[`uniform${v.length}fv`](u[n], v);
        else gl.uniform1f(u[n], v);
      }
      return u;
    };
    const waves = (bloom) => {
      const u = use('wave', { bloom });
      gl.bindVertexArray(strip);
      for (let i = WAVES - 1; i >= 0; i -= 1) {
        const fade = Math.max(0, Math.min(1, m.n - i));
        if (!fade) continue;
        gl.uniform1f(u.I, i);
        gl.uniform1f(u.fade, fade);
        gl.depthRange(i / WAVES, (i + 1) / WAVES); // (a wave hides only itself; the ones in front lie over the ones behind)
        gl.drawElements(gl.TRIANGLES, LONG * WIDE * 6, gl.UNSIGNED_SHORT, 0);
      }
    };
    gl.activeTexture(gl.TEXTURE0);
    // the light round the bright places: the waves once more, small, and made soft
    gl.disable(gl.DEPTH_TEST);
    gl.viewport(0, 0, small[0].w, small[0].h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, small[0].f);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    waves(1);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(sheet);
    const blur = use('blur');
    for (const [i, dx, dy] of [[0, 1, 0], [1, 0, 1], [0, 2.2, 0], [1, 0, 2.2]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, small[1 - i].f);
      gl.bindTexture(gl.TEXTURE_2D, small[i].t);
      gl.uniform2f(blur.D, dx / small[0].w, dy / small[0].h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    // the picture itself
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    use('air');
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    waves(0);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(sheet);
    gl.bindTexture(gl.TEXTURE_2D, small[0].t);
    use('halo', { k: 0.55 });
    gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE); // (light over light never runs past the brightest)
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(bare);
    use('dust');
    gl.drawArrays(gl.POINTS, 0, DUST);
  }

  /* ── time ── */
  const ease = (k) => k * k * (3 - 2 * k);
  function step(dt) {
    turn = Math.min(1, turn + dt / 1.1);
    mood = turn < 1 ? blend(from, to, ease(turn)) : to;
    race += ((racing ? 1 : 0) - race) * (1 - Math.exp(-dt / (racing ? 0.45 : 0.9)));
    if (race < 0.002 && !racing) race = 0;
    shock = shock > 0 ? Math.min(1, shock + dt / 1.3) % 1 : 0;
    flow += ((hold ? 0 : 1) - flow) * (1 - Math.exp(-dt / 0.35));
    time += dt * mood.pace * (1 + (RACE.pace - 1) * race) * flow;
    const e = 1 - Math.exp(-dt / 0.32);
    x += (mx - x) * e;
    y += (my - y) * e;
  }
  let last = 0;
  let raf = 0;
  let late = 0;
  function tick(now) {
    raf = 0;
    if (hold && flow < 0.03) return void (last = 0);
    if (calm()) {
      last = 0;
      turn = 1;
      mood = to;
      race = racing ? 1 : 0;
      shock = x = y = 0;
      return void paint();
    }
    const busy = turn < 1 || shock > 0 || race > 0.05 || now - moved < 350;
    const gap = busy ? 15 : 31; // ms between two pictures
    const dt = last ? now - last : gap;
    if (dt < gap - 2) return next();
    last = now;
    // a card that cannot keep up gets fewer points to paint
    late = Math.max(0, late + (dt > 48 && dt < 400 ? 1 : -0.35));
    if (late > 24 && share > 0.5) {
      share *= 0.75;
      late = 0;
      size();
    }
    step(Math.min(0.1, dt / 1000));
    paint();
    return next();
  }
  const next = () => void (raf ||= requestAnimationFrame(tick));
  const wake = () => gl && ready && next();

  function start() {
    size();
    wake();
    canvas.classList.add('on');
  }
  /** No WebGL: a warm evening from styles.css, standing still. */
  function fail(why) {
    if (why) console.error(why);
    gl = null;
    canvas.classList.add('plain', 'on');
  }
  if (gl) {
    build(start);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
      raf = 0;
      ready = false;
    });
    canvas.addEventListener('webglcontextrestored', () => build(start));
  } else fail();
  addEventListener('resize', () => {
    if (!ready) return;
    size();
    wake();
  });
  addEventListener('pointermove', (e) => {
    if (hold || calm()) return;
    mx = (e.clientX / innerWidth) * 2 - 1;
    my = (e.clientY / innerHeight) * 2 - 1;
    moved = performance.now();
  });
  document.addEventListener('mouseleave', () => (mx = my = 0));

  return {
    /** The mood of a page; go: the waves race (BOOST works, a game starts). */
    show(name, go = false) {
      if (go && !racing) shock = 0.001;
      racing = go;
      if (asked !== name) {
        from = mood;
        to = MOODS[name] ?? MOODS.start;
        turn = asked ? 0 : 1;
        asked = name;
      }
      wake();
    },
    /** While a game runs or nobody sees the window nothing is drawn at all. */
    hold(on) {
      hold = on;
      wake();
    },
    held: () => hold,
    /** The switch „Ruchome tło” was touched. */
    calm() {
      mx = my = 0;
      wake();
    },
  };
})();
