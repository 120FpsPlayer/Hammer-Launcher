// „ZAŁÓŻ KAPELĘ W MINECRAFCIE” – TikTok #24: the emotes of Hammer Client, every one a show of its own. 1080×1920, 60 fps, 150 BPM
// (BEAT = 24 frames, a bar = 96), 15 bars = 1440 frames = 24 s; audio24.py has the same grid: every player brings their instrument
// into the song, at bar 5 they play together. The game: takes24.py (g_…), nothing drawn over the players.
import { E, W, H, prog, ease, hit, noise, lerp, game, shade, title, forged, pill, drop, cut, endCard, film, keycap, F_GOLD, F_FIRE, F_WHITE, F_ICE, F_PINK, F_VIO, F_LIME } from '/render/kit24.js';
const BAR = 96, B = 24, at = (b, q = 0) => b * BAR + q * B, TOTAL = 15 * BAR, TAG = { tag: 'Hammer+ / Sklep' };
// clip, first picture, start, end, zoom, its words
const SOLO = [['g_guitar', 20, at(0), at(2), 1.16, null], ['g_drums', 24, at(2), at(3), 1.18, ['PERKUSJA', F_VIO]], ['g_trumpet', 24, at(3), at(4), 1.2, ['TRĄBKA', F_ICE]], ['g_dj', 24, at(4), at(5), 1.16, ['DJ-KA', F_PINK]]];
const QUICK = [['g_magic', 62, 'MAGIK', F_VIO, 1.5], ['g_boom', 142, 'WYBUCH', F_FIRE, 0.6], ['g_hero', 36, 'BOHATER', F_ICE, 1.4], ['g_rich', 60, 'BOGACZ', F_GOLD], ['g_trophy', 30, 'MISTRZ', F_GOLD], ['g_breakdance', 94, 'BREAKDANCE', F_LIME, 1.25]];
async function cover(ctx, post, k = 1) { await game(ctx, 'g_teamband', 78, { z: 1.24, cy: 0.58 }); shade(ctx, 0.75, 0.5, 900, 700); E.type(ctx, 'ZAŁÓŻ KAPELĘ', W / 2, 430, { size: 170, maxWidth: 860, fill: F_WHITE, stroke: '#120a06', lineWidth: 30, skew: -0.08, scale: k, glow: 'rgba(255,140,40,.7)' }); E.type(ctx, 'W MINECRAFCIE', W / 2, 570, { size: 150, maxWidth: 860, fill: F_GOLD, stroke: '#120a06', lineWidth: 27, skew: -0.08, scale: k, glow: 'rgba(255,120,30,.8)' }); }
async function draw(ctx, f, post) {
  const beat = f % B; post.zoom += 0.018 * hit(beat, 0, 6);
  if (f < at(5)) {
    const s = SOLO.find((x) => f < x[3]), g = f - s[2]; await game(ctx, s[0], s[1] + g, { z: s[4] + 0.10 * (1 - ease.outCubic(prog(g, 0, 60))) + 0.0006 * g, cy: 0.58 }); shade(ctx, 0.55, 0.5);
    if (s[5]) { title(ctx, s[5][0], null, f, s[2], s[3], { size: 180, fill: s[5][1], y: 400, ...TAG }); drop(post, f, s[2], 0.8); } else { if (f < 8) { post.flash = 0.5 * (1 - f / 8); post.flashColor = '#ffd9a0'; } title(ctx, 'ZAŁÓŻ KAPELĘ', 'W MINECRAFCIE', f, -6, at(1), { size: 150 }); title(ctx, 'GITARA', null, f, at(1), at(2), { size: 180, y: 400, ...TAG }); drop(post, f, at(1), 0.7); }
    E.speedLines(ctx, f, { alpha: 0.16 * hit(g, 0, 20), color: '255,210,150' });
  } else if (f < at(8)) {                                             // the band
    const g = f - at(5); await game(ctx, 'g_teamband', 20 + g, { z: 1.28 - 0.2 * ease.inOutCubic(prog(g, 0, 120)) + 0.05 * Math.sin(g * 0.02), cy: 0.56 }); shade(ctx, 0.6, 0.55); drop(post, f, at(5), 1.2, '#ffc0ff'); E.sparks(ctx, f, at(5), 540, 1000, { n: 160, power: 2.3, life: 50 });
    title(ctx, 'I GRACIE', 'RAZEM!', f, at(5), at(6, 2), { size: 180, fill: F_PINK, glow: '255,90,200' }); title(ctx, 'DO 5 OSÓB', null, f, at(6, 2), at(8), { size: 160, y: 400, sub: 'każdy na swoim instrumencie', ...TAG }); cut(post, f, at(6, 2)); E.speedLines(ctx, f, { alpha: 0.10 + 0.14 * hit(beat, 0, 8), color: '255,180,240' });
  } else if (f < at(11)) {                                            // the quick ones, two beats each
    const k = Math.floor((f - at(8)) / 48), a = at(8) + k * 48, g = f - a, q = QUICK[k]; await game(ctx, q[0], q[1] + g * (q[4] ?? 1.25), { z: 1.62 - 0.16 * ease.outCubic(prog(g, 0, 30)), cy: 0.57 }); shade(ctx, 0.55, 0.45); title(ctx, q[2], null, f, a, a + 48, { size: 180, y: 400, fill: q[3], ...(k ? {} : TAG) }); drop(post, f, a, 0.7); post.radial = 0.05 * prog(g, 42, 48);
  } else if (f < at(13)) {                                            // the fire, calm
    const g = f - at(11); await game(ctx, 'g_teamcamp', 16 + g * 0.9, { z: 1.12 + 0.0011 * g, cy: 0.58 }); shade(ctx, 0.6, 0.6); title(ctx, 'A POTEM', 'OGNISKO', f, at(11), at(13), { size: 160, fill: F_WHITE, fill2: F_FIRE, ...TAG }); post.flash = 0.5 * hit(f, at(11), 10); post.flashColor = '#ffb060';
  } else if (f < at(14)) {                                            // how
    const g = f - at(13); await game(ctx, 'g_guitar', 60 + g, { z: 1.3, look: 'brightness(.5) saturate(1.3) blur(3px)' }); shade(ctx, 0.5, 0.6); title(ctx, '46 EMOTEK', null, f, at(13), at(14), { size: 180, y: 430, sub: 'widzą je wszyscy z Hammer Client' }); keycap(ctx, 'H', 540, 900, f, at(13, 1), { size: 330 }); E.type(ctx, 'przytrzymaj i wybierz', 540, 1200, { size: 58, weight: 800, maxWidth: 800, alpha: prog(f, at(13, 1), at(13, 1) + 8), lineWidth: 12 }); drop(post, f, at(13), 0.6); post.zoom += 0.06 * hit(f, at(13, 1), 5);
  } else {
    const g = f - at(14), bk = prog(f, TOTAL - 16, TOTAL); await game(ctx, 'g_teamband', 110 + g, { z: 1.2, look: 'brightness(.45) saturate(1.3)' }); if (bk > 0) { ctx.save(); ctx.globalAlpha = ease.inCubic(bk); await game(ctx, 'g_guitar', 4 + 16 * bk, { z: 1.26, cy: 0.58 }); ctx.restore(); } endCard(ctx, f, at(14), { a: 1 - prog(f, TOTAL - 16, TOTAL - 6) }); drop(post, f, at(14), 0.7);
  }
  E.embers(ctx, f, { n: 30, alpha: 0.6, color: [255, 160, 70], seed: 5 });
}
await film({ draw, cover });
