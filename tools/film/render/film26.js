// „PŁYWAM KACZKĄ” – TikTok #26: what came for the boat, the horse and the elytra. 1080×1920, 60 fps, 150 BPM (BEAT = 24, a bar = 96),
// 15 bars = 1440 frames = 24 s; audio26.py has the same grid. The game: takes24.py (b_… h_… e_… r_…); the last page is the launcher's.
import { E, W, H, prog, ease, hit, noise, lerp, game, shade, title, forged, pill, drop, cut, endCard, film, has, count, put, pic, F_GOLD, F_FIRE, F_WHITE, F_ICE, F_PINK, F_VIO, F_LIME } from '/render/kit24.js';
const BAR = 96, B = 24, at = (b, q = 0) => b * BAR + q * B, TOTAL = 15 * BAR, TAG = { tag: 'Hammer+ / Sklep' };
// clip, first picture, start, length, zoom, the words, their colour
const L = [
  ['b_duck', 6, at(0), 96, 1.3, null], ['b_shark', 6, at(1), 48, 1.3, 'REKIN', F_ICE], ['b_pirate', 8, at(1, 2), 48, 1.26, 'STATEK PIRACKI', F_GOLD], ['b_flamingo', 6, at(2), 48, 1.1, 'FLAMING', F_PINK], ['b_icedragon', 6, at(2, 2), 48, 1.26, 'LODOWY SMOK', F_ICE], ['b_rocket', 8, at(3), 48, 1.26, 'ODRZUTOWA', F_FIRE], ['b_drakkar', 4, at(3, 2), 48, 1.26, 'DRAKKAR', F_GOLD],
  ['h_pegasus', 1, at(4), 96, 1.2, 'A KOŃ?', F_WHITE], ['h_dragon', 6, at(5), 48, 1.24, 'SMOCZA ZBROJA', F_FIRE], ['h_knight', 6, at(5, 2), 48, 1.24, 'RYCERZ', F_GOLD], ['h_neon', 6, at(6), 48, 1.24, 'NEONOWY', F_VIO], ['h_sakura', 6, at(6, 2), 48, 1.24, 'KWIATY WIŚNI', F_PINK],
  ['e_hussar', 8, at(7), 96, 1.42, 'A ELYTRA?', F_WHITE], ['e_butterfly', 8, at(8), 48, 1.42, 'MOTYLA', F_ICE], ['e_fire', 8, at(8, 2), 48, 1.42, 'PŁONĄCA', F_FIRE], ['e_galaxy', 8, at(9), 48, 1.42, 'GALAKTYKA', F_VIO], ['e_dragon', 8, at(9, 2), 48, 1.42, 'SMOCZA', F_FIRE], ['e_mech', 8, at(10), 48, 1.42, 'MECHANICZNA', F_GOLD], ['r_dragon', 12, at(10, 2), 48, 1.62, 'NAWET WĘDKA', F_ICE],
];
const CY = { b_flamingo: 0.44, r_dragon: 0.58 }, CX = { b_flamingo: 0.45, r_dragon: 0.3 }, CUT = (clip) => ('bh'.includes(clip[0]) ? 250 : 110);
const PICKS = [23, 61, 99, 122];
async function cover(ctx, post, k = 1) { await game(ctx, 'b_duck', 40, { z: 1.5, cy: 0.56 }); shade(ctx, 0.5, 0.45, 800, 600, '4,20,40'); E.type(ctx, 'PŁYWAM', W / 2, 400, { size: 190, maxWidth: 860, fill: F_WHITE, stroke: '#071426', lineWidth: 34, skew: -0.08, scale: k }); E.type(ctx, 'KACZKĄ', W / 2, 570, { size: 210, maxWidth: 860, fill: F_GOLD, stroke: '#071426', lineWidth: 36, skew: -0.08, scale: k }); }
async function draw(ctx, f, post) {
  post.zoom += 0.014 * hit(f % B, 0, 6);
  if (f < at(11)) {
    const s = L.filter((x) => f >= x[2]).pop(), [clip, a0, a, len, z, words, fill] = s, g = f - a; await game(ctx, clip, a0 + g * (clip === 'h_pegasus' ? 0.62 : 1), { z: z + 0.12 * (1 - ease.outCubic(prog(g, 0, 34))), cy: CY[clip] ?? (clip[0] === 'e' ? 0.43 : 0.56), cx: CX[clip] ?? 0.5, cut: CUT(clip) }); shade(ctx, 0.5, 0.4, 680, 600, '6,12,24');
    if (!words) { title(ctx, 'TO JEST', 'ŁÓDKA?!', f, -6, a + len, { size: 176, fill: F_WHITE, fill2: F_GOLD, ...TAG }); if (f < 8) { post.flash = 0.5 * (1 - f / 8); } }
    else title(ctx, words, null, f, a, a + len, { size: 168, y: 400, fill, ...(len > 48 ? TAG : {}) });
    if (len > 48 && words) { drop(post, f, a, 1); E.sparks(ctx, f, a, 540, 1000, { n: 120, power: 2, life: 44 }); } else if (words) drop(post, f, a, 0.55); post.radial = 0.045 * prog(f, a + len - 7, a + len); E.speedLines(ctx, f, { alpha: clip[0] === 'e' ? 0.2 : 0.08, color: '255,255,255' });
  } else if (f < at(13)) {                                            // where it is: the Szafa
// a click in the launcher (its real window, lying – only the panel is shown) and the thing is under the player in the game behind it
    const g = f - at(11), M = PICKS, len = count('l-ride') - 1, i = (g / 191) * len, t = M.map((m) => (m / len) * 191), k = g < t[0] ? -1 : g < t[1] ? 0 : g < t[3] ? 1 : 2, clip = [['b_duck', 20], ['b_pirate', 20], ['h_pegasus', 12]][Math.max(0, k)], a = k < 0 ? 0 : t[[0, 1, 3][k]];
    await game(ctx, clip[0], clip[1] + g - a, { z: 1.3, cy: 0.36, look: k < 0 ? 'brightness(.5) saturate(.6) blur(5px)' : undefined }); shade(ctx, 0.75, 0.35, 1100, 600); if (k >= 0) { E.sparks(ctx, f, at(11) + a, 540, 1400, { n: 60, power: 1.4, life: 30 }); post.zoom += 0.05 * hit(f, at(11) + a, 7); }
    const im = await pic('l-ride', i), e = ease.outBack(prog(g, 0, 14), 1.3); if (im) { const u = im.width / 1600, sx = 806 * u, sy = 130 * u, sw = 776 * u, sh = 392 * u, w = 960, h = (w * sh) / sw, x = (W - w) / 2, y = 640 + (1 - e) * 500; ctx.save(); ctx.globalAlpha = prog(g, 0, 8); ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24; E.roundRect(ctx, x, y, w, h, 34); ctx.fillStyle = '#1a0c08'; ctx.fill(); ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.clip(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(im, sx, sy, sw, sh, x, y, w, h); ctx.restore(); ctx.save(); ctx.globalAlpha = prog(g, 0, 8); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,194,74,.75)'; E.roundRect(ctx, x, y, w, h, 34); ctx.stroke(); ctx.restore(); }
    title(ctx, 'WYBIERASZ', 'W SZAFIE', f, at(11), at(13), { size: 150, y: 330 }); pill(ctx, 'inni z Hammer Client też to widzą', W / 2, 575, 34, prog(g, 30, 42)); drop(post, f, at(11), 0.7);
  } else if (f < at(14)) {                                            // all at once
    const Q = [['b_shark', 40], ['h_pegasus', 84], ['e_dragon', 30], ['b_duck', 60]], k = Math.floor((f - at(13)) / B), g = f - at(13) - k * B; await game(ctx, Q[k][0], Q[k][1] + g, { z: 1.3, cy: 0.56, cut: CUT(Q[k][0]) }); shade(ctx, 0.55, 0.55); forged(ctx, ['8 ŁÓDEK', '8 KONI', '10 ELYTR', 'KTÓRĄ BIERZESZ?'][k], 420, f, at(13, k), { size: 180, out: at(13, k + 1), fill: [F_ICE, F_PINK, F_FIRE, F_GOLD][k] }); drop(post, f, at(13, k), 0.7);
  } else {
    const g = f - at(14), bk = prog(f, TOTAL - 16, TOTAL); await game(ctx, 'e_hussar', 30 + g * 0.6, { z: 1.2, look: 'brightness(.5) saturate(1.3)' }); if (bk > 0) { ctx.save(); ctx.globalAlpha = ease.inCubic(bk); await game(ctx, 'b_duck', 2, { z: 1.42, cy: 0.56 }); ctx.restore(); } endCard(ctx, f, at(14), { a: 1 - prog(f, TOTAL - 16, TOTAL - 6) }); drop(post, f, at(14), 0.7);
  }
  E.embers(ctx, f, { n: 22, alpha: 0.5, color: [255, 220, 170], seed: 7 });
}
await film({ draw, cover });
