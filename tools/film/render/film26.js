// „PŁYWAM KACZKĄ” – TikTok #26: what came for the boat, the horse and the elytra. 1080×1920, 60 fps, 150 BPM (BEAT = 24, a bar = 96),
// 15 bars = 1440 frames = 24 s; audio26.py has the same grid. The game: takes24.py (b_… h_… e_… r_…); the last page is the launcher's.
import { E, W, H, prog, ease, hit, noise, lerp, game, shade, title, forged, pill, drop, cut, endCard, film, has, put, pic, F_GOLD, F_FIRE, F_WHITE, F_ICE, F_PINK, F_VIO, F_LIME } from '/render/kit24.js';
const BAR = 96, B = 24, at = (b, q = 0) => b * BAR + q * B, TOTAL = 15 * BAR, TAG = { tag: 'Hammer+ / Sklep' };
// clip, first picture, start, length, zoom, the words, their colour
const L = [
  ['b_duck', 6, at(0), 96, 1.3, null], ['b_shark', 6, at(1), 48, 1.3, 'REKIN', F_ICE], ['b_pirate', 8, at(1, 2), 48, 1.26, 'STATEK PIRACKI', F_GOLD], ['b_flamingo', 6, at(2), 48, 1.3, 'FLAMING', F_PINK], ['b_icedragon', 6, at(2, 2), 48, 1.26, 'LODOWY SMOK', F_ICE], ['b_rocket', 8, at(3), 48, 1.26, 'ODRZUTOWA', F_FIRE], ['b_drakkar', 4, at(3, 2), 48, 1.26, 'DRAKKAR', F_GOLD],
  ['h_pegasus', 4, at(4), 96, 1.2, 'A KOŃ?', F_WHITE], ['h_dragon', 6, at(5), 48, 1.24, 'SMOCZA ZBROJA', F_FIRE], ['h_knight', 6, at(5, 2), 48, 1.24, 'RYCERZ', F_GOLD], ['h_neon', 6, at(6), 48, 1.24, 'NEONOWY', F_VIO], ['h_sakura', 6, at(6, 2), 48, 1.24, 'KWIATY WIŚNI', F_PINK],
  ['e_hussar', 8, at(7), 96, 1.14, 'A ELYTRA?', F_WHITE], ['e_butterfly', 8, at(8), 48, 1.14, 'MOTYLA', F_ICE], ['e_fire', 8, at(8, 2), 48, 1.14, 'PŁONĄCA', F_FIRE], ['e_galaxy', 8, at(9), 48, 1.14, 'GALAKTYKA', F_VIO], ['e_dragon', 8, at(9, 2), 48, 1.14, 'SMOCZA', F_FIRE], ['r_dragon', 10, at(10), 96, 1.2, 'NAWET WĘDKA', F_GOLD],
];
async function cover(ctx, post, k = 1) { await game(ctx, 'b_duck', 40, { z: 1.5, cy: 0.56 }); shade(ctx, 0.5, 0.45, 800, 600, '4,20,40'); E.type(ctx, 'PŁYWAM', W / 2, 400, { size: 190, maxWidth: 860, fill: F_WHITE, stroke: '#071426', lineWidth: 34, skew: -0.08, scale: k }); E.type(ctx, 'KACZKĄ', W / 2, 570, { size: 210, maxWidth: 860, fill: F_GOLD, stroke: '#071426', lineWidth: 36, skew: -0.08, scale: k }); }
async function draw(ctx, f, post) {
  post.zoom += 0.014 * hit(f % B, 0, 6);
  if (f < at(11)) {
    const s = L.filter((x) => f >= x[2]).pop(), [clip, a0, a, len, z, words, fill] = s, g = f - a; await game(ctx, clip, a0 + g, { z: z + 0.12 * (1 - ease.outCubic(prog(g, 0, 34))), cy: 0.56 }); shade(ctx, 0.5, 0.4, 680, 600, '6,12,24');
    if (!words) { title(ctx, 'TO JEST', 'ŁÓDKA?!', f, -6, a + len, { size: 176, fill: F_WHITE, fill2: F_GOLD, ...TAG }); if (f < 8) { post.flash = 0.5 * (1 - f / 8); } }
    else title(ctx, words, null, f, a, a + len, { size: 168, y: 400, fill, ...(len > 48 ? TAG : {}) });
    if (len > 48 && words) { drop(post, f, a, 1); E.sparks(ctx, f, a, 540, 1000, { n: 120, power: 2, life: 44 }); } else if (words) drop(post, f, a, 0.55); post.radial = 0.045 * prog(f, a + len - 7, a + len); E.speedLines(ctx, f, { alpha: clip[0] === 'e' ? 0.2 : 0.08, color: '255,255,255' });
  } else if (f < at(13)) {                                            // where it is: the Szafa
    const g = f - at(11), c = has('l-ride') ? 'l-ride' : 'l-wings'; put(ctx, await pic(c, g), { z: 1.06 + 0.0005 * g, cy: 0.46 }); shade(ctx, 0.8, 0.5, 620, 500); title(ctx, 'WYBIERASZ', 'W SZAFIE', f, at(11), at(13), { size: 150, sub: 'inni z Hammer Client też to widzą' }); drop(post, f, at(11), 0.7);
  } else if (f < at(14)) {                                            // all at once
    const Q = [['b_shark', 40], ['h_pegasus', 50], ['e_dragon', 30], ['b_duck', 60]], k = Math.floor((f - at(13)) / B), g = f - at(13) - k * B; await game(ctx, Q[k][0], Q[k][1] + g, { z: 1.3, cy: 0.56 }); shade(ctx, 0.55, 0.55); forged(ctx, ['8 ŁÓDEK', '8 KONI', '10 ELYTR', 'KTÓRĄ BIERZESZ?'][k], 420, f, at(13, k), { size: 180, out: at(13, k + 1), fill: [F_ICE, F_PINK, F_FIRE, F_GOLD][k] }); drop(post, f, at(13, k), 0.7);
  } else {
    const g = f - at(14), bk = prog(f, TOTAL - 16, TOTAL); await game(ctx, 'e_hussar', 30 + g * 0.6, { z: 1.2, look: 'brightness(.5) saturate(1.3)' }); if (bk > 0) { ctx.save(); ctx.globalAlpha = ease.inCubic(bk); await game(ctx, 'b_duck', 2, { z: 1.42, cy: 0.56 }); ctx.restore(); } endCard(ctx, f, at(14), { a: 1 - prog(f, TOTAL - 16, TOTAL - 6) }); drop(post, f, at(14), 0.7);
  }
  E.embers(ctx, f, { n: 22, alpha: 0.5, color: [255, 220, 170], seed: 7 });
}
await film({ draw, cover });
