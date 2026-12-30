'use strict';

/**
 * „Połączenia” – the card at the top of the admin panel's Pulpit (GET /api/admin/connections) and the same rows for
 * Hammer AI (stan_panelu → polaczenia): is the panel really connected to Discord, to the launchers out there, to
 * Hammer AI and to Stripe – so the four feel like one system and the owner sees at a glance what does not.
 *
 * One row each: { id, state, title, text, notes, action }
 *   state   'ok' (green) | 'warn' (amber: it works, but something waits for the owner) | 'bad' (red: it does not
 *           work) | 'off' (grey: not used on this site)
 *   text    one plain sentence – what is true right now
 *   notes   a few more short lines, when more than one thing is worth knowing
 *   action  the one thing to do when something is wrong:
 *             { label, tab }                       a tab of this panel
 *             { label, href }                      Hammer AI or another page of the site
 *             { label, post, confirm { title, text, yes } }  a button that does it (POST /api/admin/<post>) – asked first
 *             { label, command }                   what to type on Discord – for things too big for a web button
 *
 * Nothing here reads a secret: whether a key is set is a yes / no the website already knows (paymentsReady …); a row
 * names the .env line that is missing, never what is in it.
 */

const profile = require('../lib/profile');
const { plural, count } = require('../lib/utils');
const store = require('./store');
const releases = require('./releases');

const PL = { timeZone: 'Europe/Warsaw' };
const plDay = (ms) => new Date(ms).toLocaleDateString('pl-PL', { ...PL, day: 'numeric', month: 'long' });
const plWhen = (ms) => new Date(ms).toLocaleString('pl-PL', { ...PL, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const row = (id, state, title, text, { notes = [], action = null } = {}) => ({ id, state, title, text, notes: notes.filter(Boolean), action });
const listed = (names, max = 3) => (names.length > max ? `${names.slice(0, max).join(', ')} i ${names.length - max} więcej` : names.join(', '));

/**
 * How soon a running launcher shows what was saved here – in minutes, as hammer-launcher/src/main has them: news.js
 * REFRESH_EVERY (the news, the alert bar, the season and the release note come in one call – also whenever the
 * launcher's window comes back to the front), featured.js TTL, social.js contest(), selfupdate.js CHECK_EVERY, and
 * the shop page's FRESH_MS (src/renderer/views/shop.js – the shop is asked when the player opens it).
 * test/connections.test.js compares these numbers with the launcher's own files.
 */
const LAUNCHER_REFRESH = { news: 10, featured: 5, contest: 5, update: 60, shop: 1 };
/** The sentence beside each save button: what the launcher gets and when. */
function refreshNotes(r = LAUNCHER_REFRESH) {
  const feed = `zwykle w ciągu ${r.news} minut, a od razu, gdy gracz wróci do okna launchera`;
  return {
    news: `Launcher zobaczy to przy następnym odświeżeniu – ${feed}.`,
    alert: `Launcher zobaczy to przy następnym odświeżeniu – ${feed}.`,
    season: `Launcher zobaczy to przy następnym odświeżeniu – ${feed}. Gra z Hammer Client dostaje motyw przy starcie.`,
    featured: `Launcher zobaczy to przy następnym odświeżeniu listy serwerów – zwykle w ciągu ${r.featured} minut.`,
    things: `Rzecz jest na koncie od razu. Okienko we włączonym launcherze wyskoczy ${feed.replace('gdy gracz', 'gdy ktoś')}.`,
    contest: `Launcher zobaczy to przy następnym odświeżeniu banera konkursu – zwykle w ciągu ${r.contest} minut.`,
    shop: `Launcher zobaczy to, gdy gracz otworzy Sklep – otwarty Sklep odświeża się najpóźniej po ${r.shop === 1 ? 'minucie' : `${r.shop} minutach`}.`,
    releases: `Zainstalowane launchery sprawdzają nową wersję kilka sekund po starcie i potem co ${r.update} minut – aktualizacja dojdzie do każdego najpóźniej po godzinie od włączenia.`,
  };
}

// ───────────── Discord ─────────────
function discordRow(h, { owner }) {
  let d = null;
  try {
    d = h.discord?.status?.() ?? null;
  } catch {
    d = null;
  }
  const title = 'Discord';
  if (!d?.connected) {
    return row('discord', 'bad', title, 'Bot nie jest teraz połączony z serwerem Discord – ogłoszenia, role i logi z panelu nie dojdą. Jeśli trwa to dłużej niż minutę, sprawdź w panelu hostingu, czy bot działa.');
  }
  const where = `Bot działa na serwerze „${d.name}”${d.members ? ` (${count(d.members, 'osoba', 'osoby', 'osób')})` : ''}`;
  if (!d.built) {
    return row('discord', 'warn', title, `${where}, ale serwer nie został jeszcze zbudowany – kanały, role i emotki powstaną po komendzie ${d.commands.build}.`, { action: { label: 'Wpisz na Discordzie', command: d.commands.build } });
  }
  // What is wrong, most important first: [the full sentence (after „Bot działa na serwerze …, ale ”), the short note, the action]
  const issues = [];
  // Emojis: a server without boosts holds fewer than the bot's whole list, so only what could be there counts –
  // `fit` (missing and there is room: the button uploads them), `overdue` (missing, more important than one that is
  // there, and no room: something has to go first) and `outdated` (the bot's own with an old look).
  const e = d.emojis;
  const fit = e ? e.missing.slice(0, e.room) : [];
  const overdue = e && !fit.length ? e.overdue ?? [] : [];
  const beyond = e ? e.missing.length - fit.length - overdue.length : 0; // do not fit without boosts – not a fault
  const emojiCount = (n) => `${n} ${plural(n, 'emotki', 'emotek', 'emotek')}`;
  const isCoin = (name) => /_mlotek$/.test(name);
  if (e && (fit.length || e.outdated) && !overdue.length) {
    const n = fit.length;
    const what = n
      ? `brakuje na nim ${emojiCount(n)} bota (${listed(fit.map((name) => `:${name}:`))})${fit.some(isCoin) ? ' – w tym monety młotka' : ''}, więc w ${n === 1 ? 'jej' : 'ich'} miejscu widać zwykłe emoji`
      : `${e.outdated} ${plural(e.outdated, 'emotka bota ma', 'emotki bota mają', 'emotek bota ma')} na nim stary wygląd`;
    const action = owner
      ? {
          label: n ? 'Wgraj brakujące emotki' : 'Odśwież emotki',
          post: 'connections/emojis',
          confirm: {
            title: n ? 'Wgrać brakujące emotki?' : 'Odświeżyć emotki bota?',
            text: `Bot ${n ? `wgra na serwer „${d.name}” ${n} ${plural(n, 'emotkę', 'emotki', 'emotek')}` : `wymieni na serwerze „${d.name}” swoje emotki na aktualne`} – to samo robi komenda ${d.commands.emojis}. Emotek dodanych przez ludzi nie rusza.`,
            yes: n ? 'Wgraj' : 'Odśwież',
          },
        }
      : null;
    issues.push([
      owner ? what : `${what} – wgrać je może właściciel, jednym przyciskiem w tym miejscu`,
      n ? `Brakuje ${emojiCount(n)} bota${fit.some(isCoin) ? ' (w tym monety młotka)' : ''}.` : `Emotki bota do odświeżenia: ${e.outdated}.`,
      action,
    ]);
  }
  if (overdue.length) {
    // (the coin joined the list after the server's slots were taken: the sync cannot upload it until one slot is free)
    issues.push([
      `brakuje na nim ${overdue.length === 1 ? 'ważnej emotki' : `${overdue.length} ważnych emotek`} bota (${listed(overdue.map((name) => `:${name}:`))})${overdue.some(isCoin) ? ' – w tym monety młotka' : ''}, a serwer nie ma wolnego miejsca na emotki (limit ${e.limit}) – usuń na Discordzie jedną mniej ważną${e.spare ? `, np. :${e.spare}:` : ''}, i wróć tutaj: pojawi się przycisk, który wgra brakującą`,
      `Brakuje ${overdue.length === 1 ? 'ważnej emotki' : 'ważnych emotek'} bota (${listed(overdue.map((name) => `:${name}:`))}), a serwer nie ma wolnego miejsca na emotki.`,
      null,
    ]);
  }
  const emojisLine = !e ? 'emotki bota' : beyond > 0 ? `emotki bota (${e.have} z ${e.wanted}, tyle mieści się bez boostów)` : `wszystkie emotki bota (${e.have})`;
  const m = d.missing ?? { roles: [], categories: [], channels: [] };
  const lacking = m.roles.length + m.categories.length + m.channels.length;
  if (lacking) {
    const parts = [
      m.channels.length ? `${plural(m.channels.length, 'kanał', 'kanały', 'kanały')}: ${listed(m.channels.map((c) => `#${c}`))}` : null,
      m.categories.length ? `${plural(m.categories.length, 'kategoria', 'kategorie', 'kategorie')}: ${listed(m.categories)}` : null,
      m.roles.length ? `${plural(m.roles.length, 'rola', 'role', 'role')}: ${listed(m.roles)}` : null,
    ].filter(Boolean).join('; ');
    issues.push([
      `nie ma na nim ${lacking === 1 ? 'jednej rzeczy, którą' : `${lacking} rzeczy, które`} bot już umie zrobić (${parts}) – po komendzie ${d.commands.update} bot je doda`,
      `Do dodania komendą ${d.commands.update}: ${parts}.`,
      { label: 'Wpisz na Discordzie', command: d.commands.update },
    ]);
  }
  if (h.invitesPaused?.()) {
    issues.push(['zaproszenia na serwer są wstrzymane – nikt nowy nie dołączy, a przycisk Discorda na stronie i w launcherze nie działa (wznów je: Ustawienia serwera → Zaproszenia)', 'Zaproszenia na serwer są wstrzymane.', null]);
  } else if (h.ownInviteFailing?.()) {
    issues.push(['zaproszenie wpisane w pliku .env (DISCORD_INVITE_URL) wygasło – usuń tę linię, a bot sam utworzy stałe', 'Zaproszenie z pliku .env wygasło.', null]);
  }
  const busy = d.busy ? `Na serwerze trwa właśnie ${d.commands.build} – odśwież za chwilę.` : null;
  if (!issues.length) {
    return row('discord', 'ok', title, `${where} – kanały, role i ${emojisLine} są na miejscu.`, { notes: [busy] });
  }
  const [first, ...rest] = issues;
  const limitNote = beyond > 0 ? `Pozostałe emotki bota (${beyond}) nie mieszczą się bez boostów serwera (limit ${e.limit}) – w ich miejscu bot pokazuje zwykłe emoji.` : null;
  return row('discord', 'warn', title, `${where}, ale ${first[0]}.`, { notes: [...rest.map((i) => i[1]), limitNote, busy], action: d.busy ? null : first[2] });
}

// ───────────── The launcher ─────────────
function launcherRow(h, { owner, now }) {
  const title = 'Launcher';
  const rel = store.currentRelease();
  const { waitingInstallers, versionOf } = require('./agentactions');
  const newer = waitingInstallers()
    .map((f) => versionOf(f.name))
    .filter((v) => v && (!rel || releases.compareVersions(v, rel.version) > 0))
    .sort((a, b) => releases.compareVersions(b, a))[0];
  const today = store.stats().launches?.[store.dayOf(now)] ?? { total: 0, unique: 0, versions: {} };
  const playing = Number(h.playing?.() ?? 0);
  const seen = `Dziś launcher uruchomiono na ${count(today.unique ?? 0, 'komputerze', 'komputerach', 'komputerach')}, na Hammer Client ${plural(playing, 'gra', 'grają', 'gra')} teraz ${count(playing, 'osoba', 'osoby', 'osób')}.`;
  const toWersje = (label) => ({ label, tab: 'wersje' });
  if (!rel) {
    return row('launcher', profile.launcher ? 'bad' : 'off', title, `Na stronie nie ma opublikowanej wersji launchera – przycisk „Pobierz” nic nie daje, a zainstalowane launchery nie dostaną aktualizacji.${newer ? ` Instalator ${newer} już czeka na serwerze.` : ''}`, {
      action: owner ? toWersje(newer ? `Opublikuj ${newer}` : 'Wgraj instalator') : null,
    });
  }
  const versions = today.versions ?? {};
  const all = Object.values(versions).reduce((s, n) => s + n, 0);
  const old = all - (versions[rel.version] ?? 0);
  const premiere = store.getPremiere();
  const notes = [
    seen,
    old > 0 ? `Starszą wersję miało dziś ${old} z ${count(all, 'uruchomienia', 'uruchomień', 'uruchomień')} – takie launchery aktualizują się same.` : null,
    premiere.locked ? 'Pobieranie ze strony czeka na premierę – na razie pobiera tylko zespół.' : null,
  ];
  if (newer) {
    return row('launcher', 'warn', title, `Launchery dostają wersję ${rel.version}, a na serwerze czeka nowszy instalator ${newer} – gracze zobaczą go dopiero po publikacji.`, { notes, action: owner ? toWersje(`Opublikuj ${newer}`) : null });
  }
  return row('launcher', 'ok', title, `Strona wydaje launcherom wersję ${rel.version} (od ${plDay(rel.at)}) – zainstalowane launchery sprawdzają ją co godzinę i aktualizują się same.`, { notes });
}

// ───────────── Hammer AI (the owner's page, Hammer Launcher's site) ─────────────
function agentRow() {
  const title = 'Hammer AI';
  const ai = require('../features/ai/client');
  const agent = require('./agent');
  const cur = require('./deploy').current();
  const deployed = cur
    ? `Ostatnie wdrożenie: „${String(cur.message ?? '').split('\n')[0].slice(0, 90) || 'bez opisu'}” (${String(cur.commit).slice(0, 7)})${cur.at ? `, ${plWhen(cur.at)}` : ''}.`
    : 'Bot został wgrany ręcznie – pierwsze „Wdróż” w Hammer AI zapamięta, co i kiedy wdrożono.';
  const proposals = agent.tasks().filter((t) => t.state === 'proposal').length;
  const claude = Boolean(agent.fireTarget()) && Boolean(agent.inboxToken());
  if (!ai.configured()) {
    return row('agent', 'warn', title, 'Hammer AI nie ma jeszcze klucza do AI w pliku .env – strona działa (wdrożenia, zadania, dziennik), ale na pytania nie odpowie.', { notes: [deployed], action: { label: 'Otwórz Hammer AI', href: '/agent#bot' } });
  }
  const rest = ai.standIn();
  if (rest && rest.reason !== 'busy') {
    const what = { billing: 'Skończył się kredyt albo limit wydatków Claude API – do odnowienia', auth: 'Claude API odrzuciło klucz ANTHROPIC_API_KEY z pliku .env – na razie', model: 'Claude API nie zna modelu z linii AI_MODEL w pliku .env – na razie' }[rest.reason];
    return row('agent', 'warn', title, `${what} w ticketach i w Hammer AI odpowiada darmowy Groq.`, { notes: [rest.reason === 'billing' ? 'Stan kredytu: platform.claude.com → Billing. Gdy przyjdzie nowy, bot wraca do Claude sam w ciągu godziny.' : 'Popraw linię i zapisz plik .env – bot wczyta ją sam.', deployed], action: { label: 'Otwórz Hammer AI', href: '/agent#bot' } });
  }
  if (proposals) {
    return row('agent', 'warn', title, `Hammer AI działa – ${count(proposals, 'plan', 'plany', 'planów')} od Claude Code ${plural(proposals, 'czeka', 'czekają', 'czeka')} na Twoją zgodę.`, { notes: [deployed], action: { label: proposals === 1 ? 'Zobacz plan' : 'Zobacz plany', href: '/agent#claude' } });
  }
  if (!claude) {
    return row('agent', 'warn', title, 'Hammer AI odpowiada, ale Claude Code nie jest podłączony (w pliku .env brakuje adresu budzenia albo tokenu skrzynki) – zadania z Hammer AI do niego nie dojdą.', { notes: [deployed], action: { label: 'Otwórz Hammer AI', href: '/agent#claude' } });
  }
  return row('agent', 'ok', title, 'Hammer AI działa i ma połączenie z Claude Code – co zmienisz tam, widać tutaj po kilku sekundach, i odwrotnie.', { notes: [deployed] });
}

// ───────────── „Mój serwer”: names on this domain (src/web/serveraddress.js) ─────────────
function addressesRow() {
  const title = 'Adresy serwerów graczy';
  const a = require('./serveraddress').state();
  const where = a.domain ?? 'twoja-domena';
  if (!a.hasToken) {
    return row('servers', 'off', title, `Serwery graczy mają losowe adresy z playit.gg. Własne, np. moj-survival.${where}, włączy klucz Cloudflare – linia CLOUDFLARE_DNS_TOKEN w pliku .env.`);
  }
  if (!a.domain) return row('servers', 'bad', title, 'Jest klucz Cloudflare, ale bot nie zna domeny – wpisz w pliku .env linię SERVER_DOMAIN, np. hammerclient.com.');
  if (a.ok === false) return row('servers', 'bad', title, `${a.text} Do tego czasu serwery graczy mają adresy z playit.gg.`);
  if (a.ok === null) return row('servers', 'off', title, 'Sprawdzam klucz Cloudflare – odśwież za chwilę.');
  const count = `${a.used} z ${a.max}`;
  const action = { label: 'Zobacz adresy', tab: 'serwery' };
  if (a.used >= a.max * 0.9) return row('servers', 'warn', title, `Serwery graczy dostają adresy ….${where}, ale zajętych jest już ${count} – potem nowe zostaną przy playit.gg.`, { action });
  return row('servers', 'ok', title, `Serwer z launchera dostaje swój adres, np. moj-survival.${where} – zajęte: ${count}.`, { action });
}

// ───────────── Stripe ─────────────
function paymentsRow(h, { owner }) {
  const title = 'Płatności (Stripe)';
  const ready = Boolean(h.paymentsReady?.());
  const last = store.allOrders().filter((o) => o.status === 'paid').reduce((at, o) => Math.max(at, o.paidAt ?? o.created * 1000), 0);
  const notes = [ready ? (last ? `Ostatnia wpłata: ${plWhen(last)}.` : 'Nie było jeszcze żadnej wpłaty.') : null];
  const ask = profile.launcher && owner ? { label: 'Zapytaj Hammer AI, jak to ustawić', href: '/agent?temat=platnosci' } : null;
  if (!ready) {
    return row('payments', 'bad', title, `Płatności kartą nie są uruchomione – nikt nie kupi ${profile.launcher ? 'Hammer+ ani młotków' : 'niczego na stronie'}. W pliku .env na serwerze brakuje klucza Stripe (STRIPE_SECRET_KEY).`, { action: ask });
  }
  if (h.paymentsTest?.()) {
    return row('payments', 'warn', title, 'Płatności są w trybie testowym Stripe – przechodzą tylko karty testowe i nikt nie zapłaci naprawdę. Przed sprzedażą wpisz w pliku .env klucz produkcyjny.', { notes, action: ask });
  }
  if (!h.webhookReady?.()) {
    return row('payments', 'warn', title, 'Płatności kartą działają, ale strona nie dostaje potwierdzeń ze Stripe (w pliku .env brakuje STRIPE_WEBHOOK_SECRET) – gdy kupujący zamknie kartę zaraz po zapłacie, zamówienie poczeka, aż wróci na stronę.', { notes, action: ask });
  }
  return row('payments', 'ok', title, 'Płatności kartą działają i potwierdzają się same – także wtedy, gdy kupujący zamknie kartę zaraz po zapłacie.', { notes });
}

/**
 * The card: { at, rows, refresh } – owner: the caller is the owner (the buttons that change something, and the
 * Hammer AI row, are the owner's).
 */
function overview(h, { owner = false, now = Date.now() } = {}) {
  const safe = (fn, id, title) => {
    try {
      return fn();
    } catch {
      return row(id, 'off', title, 'Nie udało się teraz tego sprawdzić – odśwież za chwilę.');
    }
  };
  const rows = [
    safe(() => discordRow(h, { owner }), 'discord', 'Discord'),
    safe(() => launcherRow(h, { owner, now }), 'launcher', 'Launcher'),
    profile.launcher && owner ? safe(() => agentRow(), 'agent', 'Hammer AI') : null,
    profile.launcher && owner ? safe(() => addressesRow(), 'servers', 'Adresy serwerów graczy') : null,
    safe(() => paymentsRow(h, { owner }), 'payments', 'Płatności (Stripe)'),
  ].filter(Boolean);
  return { at: now, rows, refresh: LAUNCHER_REFRESH };
}

/** The same for Hammer AI's stan_panelu: short, in Polish keys. */
function forAgent(h, now = Date.now()) {
  const word = { ok: 'działa', warn: 'działa, ale coś czeka', bad: 'nie działa', off: 'nieużywane' };
  return overview(h, { owner: true, now }).rows.map((r) => ({
    co: r.title,
    stan: word[r.state] ?? r.state,
    opis: r.text,
    ...(r.notes.length && { wiecej: r.notes }),
    ...(r.action && { co_zrobic: r.action.command ? `wpisać na Discordzie ${r.action.command}` : r.action.post ? `przycisk „${r.action.label}” w Panelu admina → Pulpit → Połączenia` : r.action.tab ? `Panel admina → zakładka ${r.action.tab}: „${r.action.label}”` : r.action.label }),
  }));
}

module.exports = { overview, forAgent, refreshNotes, LAUNCHER_REFRESH };
