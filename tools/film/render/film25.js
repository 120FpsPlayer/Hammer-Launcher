// „COFNIJ TO!” – TikTok #25: replays (F9) and clips (F8) of Hammer Client. 1080×1920, 60 fps, 150 BPM (BEAT = 24, a bar = 96), 15 bars = 1440
// frames = 24 s; audio24.py t25 has the same grid. Bars 0–1 the fight, 2 the key and the tape running back, 3–8 the same seconds slowly and from
// every side, 9–10 one's own end, 11–13 the clip and the launcher's „Montaż”, 14 the end. The game: takes24.py (duel, replay…, death).
import { E, W, H, clamp, prog, ease, hit, noise, lerp, game, put, pic, has, count, shade, title, forged, pill, drop, cut, endCard, keycap, cursor, film, FREE, F_GOLD, F_FIRE, F_WHITE, F_ICE, F_RED, F_LIME, F_VIO } from '/render/kit24.js';
const BAR = 96, B = 24, at = (b, q = 0) => b * BAR + q * B, TOTAL = 15 * BAR, KILL = 108;
/** The tape: lines, a slipped picture, the sign of going back. */
function tape(ctx, f, a = 1) { ctx.save(); ctx.globalAlpha = a; for (let y = 0; y < H; y += 6) { ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(0, y, W, 2); } for (let i = 0; i < 5; i++) { const y = ((i * 431 + f * 47) % (H + 200)) - 100, h = 18 + 30 * Math.abs(noise(f * 0.7, i)); ctx.fillStyle = `rgba(255,255,255,${0.10 + 0.12 * Math.abs(noise(f, i + 9))})`; ctx.fillRect(0, y, W, h); } ctx.restore(); }
async function cover(ctx, post, k = 1) { await game(ctx, 'replay_near', 80, { z: 1.12, cy: 0.52 }); shade(ctx, 0.66, 0.5, 820, 700, '16,4,26'); E.type(ctx, 'ZOBACZ TO', W / 2, 380, { size: 170, maxWidth: 860, fill: F_WHITE, stroke: '#12061c', lineWidth: 30, skew: -0.08, scale: k }); E.type(ctx, 'JESZCZE RAZ', W / 2, 540, { size: 170, maxWidth: 860, fill: F_GOLD, stroke: '#12061c', lineWidth: 30, skew: -0.08, scale: k }); }
async function draw(ctx, f, post) {
  if (f < at(2)) {                                                    // the fight; the last blow lands at KILL
    const i = f < KILL ? f : KILL + (f - KILL) * 0.5; await game(ctx, 'duel', i, { z: 1.1 + 0.05 * hit(f, KILL, 14), cy: 0.5 }); shade(ctx, 0.45, 0.4); title(ctx, 'OSTATNI CIOS…', null, f, -6, KILL, { size: 150, y: 380, fill: F_WHITE }); if (f < 6) post.flash = 0.4 * (1 - f / 6);
    for (const h of [22, 76]) { post.zoom += 0.05 * hit(f, h, 5); post.split = Math.max(post.split, 7 * hit(f, h, 4)); } drop(post, f, KILL, 1.3, '#e8dcff'); title(ctx, 'ALE JAK?!', null, f, KILL + 12, at(2) - 2, { size: 190, y: 400, fill: F_GOLD }); if (f > at(2) - 24) { const s = 1 - 0.75 * prog(f, at(2) - 24, at(2) - 6); post.sat = s; }
  } else if (f < at(3)) {                                             // F9 – back
    const g = f - at(2), i = g < 12 ? KILL + 30 : (KILL + 30) * (1 - ease.inOut(prog(g, 12, 88))); await game(ctx, 'duel', i, { z: 1.12, look: 'contrast(1.1) saturate(.7) brightness(.9)' }); tape(ctx, f, prog(g, 6, 14)); shade(ctx, 0.5, 0.5); keycap(ctx, 'F9', 540, 980, f, at(2), { size: 380, out: at(2) + 44 }); title(ctx, 'COFNIJ!', null, f, at(2), at(3), { size: 210, y: 400, fill: F_GOLD });
    if (g > 40) { ctx.save(); ctx.globalAlpha = (Math.floor(g / 8) % 2) * 0.9; ctx.fillStyle = '#fff'; for (const x of [430, 540]) { ctx.beginPath(); ctx.moveTo(x + 90, 900); ctx.lineTo(x, 960); ctx.lineTo(x + 90, 1020); ctx.closePath(); ctx.fill(); } ctx.restore(); } post.shift = [14 * noise(f * 1.3, 1) * prog(g, 8, 20), 0]; post.split = 10 * prog(g, 8, 20); post.zoom += 0.06 * hit(f, at(2), 5);
  } else if (f < at(6)) {                                             // every side
    const g = f - at(3), n = count('replay') - 4; await game(ctx, 'replay', Math.min(n, 6 + g * 0.82), { z: 1.08, cy: 0.55, cut: 40 }); shade(ctx, 0.5, 0.2); drop(post, f, at(3), 1, '#e8dcff'); title(ctx, 'POWTÓRKA', 'Z KAŻDEJ STRONY', f, at(3), at(5), { size: 170, size2: 112, y: 360, fill: F_WHITE, fill2: F_GOLD }); title(ctx, 'ZWOLNIJ', null, f, at(5), at(6), { size: 190, y: 380, fill: F_ICE, glow: '90,190,255' }); cut(post, f, at(5));
  } else if (f < at(9)) {
    const g = f - at(6), n = count('replay_near') - 4; await game(ctx, 'replay_near', Math.min(n, 4 + g * 0.62), { z: 1.1 + 0.0004 * g, cy: 0.5 }); shade(ctx, 0.45, 0.35); drop(post, f, at(6), 0.9, '#e8dcff'); title(ctx, 'PRZYBLIŻ', null, f, at(6), at(7, 2), { size: 190, y: 380, fill: F_LIME, glow: '120,255,90' }); title(ctx, 'I ZOBACZ', 'KAŻDY RUCH', f, at(7, 2), at(9), { size: 160, y: 360, fill: F_WHITE, fill2: F_GOLD }); cut(post, f, at(7, 2)); const o = prog(f, at(9) - 14, at(9)); post.zoom += 0.4 * ease.inCubic(o); post.radial = 0.1 * o;
  } else if (f < at(11)) {                                            // one's own end
    const g = f - at(9); await game(ctx, 'death', g * 0.58, { z: 1.1 + 0.14 * ease.inOut(prog(g, 40, 120)), cy: 0.55 }); shade(ctx, 0.5, 0.25); drop(post, f, at(9), 0.9, '#ff6a5a'); title(ctx, 'NAWET GDY', 'PRZEGRASZ', f, at(9), at(11), { size: 160, y: 350, fill: F_WHITE, fill2: F_RED, glow: '255,70,40' });
  } else if (f < at(14)) {                                            // the clip
    const g = f - at(11);
    if (f < at(11, 2)) { await game(ctx, 'duel', KILL - 20 + g, { z: 1.12, look: 'brightness(.6) saturate(1.2)' }); shade(ctx, 0.5, 0.5); keycap(ctx, 'F8', 540, 960, f, at(11) + 10, { size: 380 }); title(ctx, 'ZAPISZ KLIP', null, f, at(11), at(11, 2), { size: 180, y: 400, fill: F_GOLD }); drop(post, f, at(11), 0.8); }
    else { const k = f - at(11, 2); put(ctx, await pic('l-montage', k * 1.0), { z: 1.0, cy: 0.5 }); shade(ctx, 0.85, 0.45, 560, 500); title(ctx, 'PRZYTNIJ', 'DODAJ NAPIS', f, at(11, 2), at(13), { size: 150, size2: 130, y: 300, fill: F_WHITE, fill2: F_GOLD }); title(ctx, 'I WRZUĆ', 'NA TIKTOKA', f, at(13), at(14), { size: 160, y: 300, fill: F_WHITE, fill2: F_VIO, glow: '170,90,255' }); cut(post, f, at(11, 2)); cut(post, f, at(13)); }
  } else {
    const g = f - at(14), bk = prog(f, TOTAL - 16, TOTAL); await game(ctx, 'replay_near', 30 + g * 0.6, { z: 1.2, look: 'brightness(.45) saturate(1.3)' }); if (bk > 0) { ctx.save(); ctx.globalAlpha = ease.inCubic(bk); await game(ctx, 'duel', 2, { z: 1.1 }); ctx.restore(); } endCard(ctx, f, at(14), { a: 1 - prog(f, TOTAL - 16, TOTAL - 6), small: 'powtórki i klipy: za darmo' }); drop(post, f, at(14), 0.7);
  }
  E.embers(ctx, f, { n: 24, alpha: 0.5, color: [220, 170, 255], seed: 5 });
}
await film({ draw, cover });
