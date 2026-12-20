'use strict';

/**
 * /admin → „Media” (the owner, 20 December: „na admin panelu … muszę wpisać tam jego dane, nicki z youtube i tiktoka
 * itd … potem link zatwierdzić trzeba, w panelu admin lub na kanale w logach serwera”) – the creators of the 🎬 Media
 * programme and their films waiting for the team. Everything lives in the bot (src/features/media.js, reached through
 * h.media from src/features/website.js panelMedia); this file is only the routes:
 *
 *   GET    media                 → the tab: creators with this month's films, films to check, recently checked
 *   GET    media/members?q=      → Discord members for the picker (by nick)
 *   POST   media/creators        { discord, mc, accounts: { tiktok, youtube, … }, note, role } → saved (+ 🎬 Media role)
 *   DELETE media/creators/<id>?role=1 → removed (+ the role taken)
 *   POST   media/films/<id>      { status: 'ok' | 'no' } → approved / rejected (the card on #📋 logi-serwera follows)
 *
 * Every panel user (the owner and the server's admins) may use it; adding and removing a creator goes to the log.
 */

const problem = (status, message) => Object.assign(new Error(message), { status });

async function handle(req, res, url, h, ctx) {
  const { head, arg, method, log, user } = ctx;
  if (head !== 'media') return false;
  const media = h.media;
  if (!media) throw problem(503, 'Bot nie jest połączony z Discordem.');
  const send = (body) => (h.send(res, 200, body, { 'cache-control': 'no-store' }), true);

  if (method === 'GET' && !arg) return send(await media.overview());
  if (method === 'GET' && arg === 'members') return send({ members: await media.search(url.searchParams.get('q') ?? '') });

  if (arg === 'creators' && method === 'POST') {
    if (h.limited(req, 'media-save', 30)) throw problem(429, 'Za dużo zmian naraz – odczekaj minutę.');
    const body = Object(await h.jsonBody(req));
    const out = await media.save(body, user.id);
    const c = out.creator;
    const accounts = Object.entries(c.accounts)
      .map(([k, nick]) => `${out.platforms?.[k] ?? k} @${nick}`)
      .join(', ');
    const role = { given: ' · dostał(a) rangę 🎬 Media', missing: ' · ⚠️ nie ma jeszcze rangi 🎬 Media na serwerze', none: ' · ⚠️ tej osoby nie ma na serwerze', failed: ' · ⚠️ nie udało się dać rangi 🎬 Media' }[out.role] ?? '';
    await log(`🎬 ${out.added ? 'Nowy twórca Media' : 'Zmienione dane twórcy Media'}: <@${c.id}>${c.mc ? ` (Minecraft: ${c.mc})` : ''} – ${accounts}${role}`);
    return send({ creator: c, added: out.added, role: out.role, ...(await media.overview()) });
  }

  const creatorOf = /^creators\/(\d{17,20})$/.exec(arg ?? '');
  if (creatorOf && method === 'DELETE') {
    const takeRole = url.searchParams.get('role') !== '0';
    const out = await media.remove(creatorOf[1], { role: takeRole });
    await log(`🎬 Usunięty twórca Media: <@${out.creator.id}>${out.role === 'taken' ? ' · ranga 🎬 Media zabrana' : ''}`);
    return send({ removed: out.creator.id, role: out.role, ...(await media.overview()) });
  }

  const filmOf = /^films\/([a-f0-9]{6,20})$/.exec(arg ?? '');
  if (filmOf && method === 'POST') {
    if (h.limited(req, 'media-decide', 120)) throw problem(429, 'Za dużo kliknięć naraz – odczekaj chwilę.');
    const body = Object(await h.jsonBody(req));
    const film = await media.decide(filmOf[1], body.status, user.id);
    return send({ film, ...(await media.overview()) });
  }

  throw problem(method === 'GET' ? 404 : 405, method === 'GET' ? 'Nie znaleziono' : 'Niedozwolona metoda');
}

module.exports = { handle };
