'use strict';

/**
 * „Premiera” – the switch for launch day (Hammer Launcher's website).
 *
 * While it is locked, the website's download button waits for the premiere: the start page says when, and /download
 * sends everyone back with ?download=soon – except the team (owner and admins), who keep testing the real installer.
 * Installed launchers still update (/updates/ is not touched – the testers' launchers stay current).
 *
 * The owner opens it with one click: in Hammer AI (/agent – „Startujemy”, always confirmed by a button, the AI itself
 * never flips it) or on the admin panel's Pulpit. Opening can also put the premiere announcement on Discord.
 *
 * readiness() is the launch checklist both places show: a published installer, the switch, Discord sign-in, payments,
 * the announcements channel, the bot on Discord, the status of the services. Once „Startujemy” has been clicked
 * (finished()), the panel and Hammer AI hide all of it – and the AI loses its premiere tools.
 */

const store = require('./store');

/** The premiere day from config.launch (src/web/pages.js) → { date, time, label } | null; a bad value counts as none. */
function day() {
  try {
    return require('./pages').launchDay();
  } catch {
    return null;
  }
}

/** The switch as the pages and the panel show it. */
function info() {
  const p = store.getPremiere();
  const release = store.currentRelease();
  const d = day();
  return {
    ...p,
    date: d?.date ?? null,
    time: d?.time ?? '',
    label: d?.label ?? null,
    release: release ? { version: release.version, at: release.at ?? null } : null,
    // what a visitor gets on the download button right now
    public: !release ? 'none' : p.locked ? 'soon' : 'open',
    // „Startujemy” has been clicked: the premiere is over – the panel and Hammer AI stop showing its cards and buttons
    finished: finished(p),
  };
}
/** The premiere is over: the downloads were opened with „Startujemy” and are not locked again. */
const finished = (p = store.getPremiere()) => !p.locked && Boolean(p.openedAt);

/**
 * What the website's feed says to the start page: { locked, label } – the label is the day („6 grudnia 2026”) or null.
 * While locked also { time: '20:00' | '', today, when }: today – the premiere's hour has come (any moment now); when –
 * „dziś o 20:00”, „jutro o 20:00”, „za 3 dni” before it.
 */
const publicInfo = (now = Date.now()) => {
  const p = store.getPremiere();
  if (!p.locked) return { locked: false, label: null };
  let state = null;
  try {
    state = require('./pages').launchState(undefined, now);
  } catch {
    state = null;
  }
  return { locked: true, label: day()?.label ?? null, time: day()?.time ?? '', today: Boolean(state?.today), when: state && !state.today ? state.when : null };
};

/** Does the switch keep this person from downloading? level: 'owner' | 'admin' | null (the team always may). */
const blocks = (level) => store.getPremiere().locked && level !== 'owner' && level !== 'admin';

/** The premiere announcement's usual words (the owner can change them before it goes). */
function announcementDraft(publicUrl = '') {
  const site = String(publicUrl || '').replace(/\/+$/, '');
  return {
    title: '🚀 Hammer Launcher jest już dostępny!',
    text: [
      'Dzień premiery! **Hammer Launcher** można już pobrać – za darmo.',
      '',
      '• instancje, ponad tysiąc modów i FPS boost jednym kliknięciem',
      '• Hammer Client w grze, granie ze znajomymi bez serwera',
      '• pomoc i nowości – tutaj, na naszym Discordzie',
      '',
      site ? `Pobierz: ${site}` : 'Pobierz go na naszej stronie.',
      'Dzięki, że jesteście z nami od początku! ❤️',
    ].join('\n'),
    // a Discord button needs https – without it the address stays in the text only
    buttonLabel: /^https:\/\//.test(site) ? 'Pobierz Hammer Launcher' : '',
    buttonUrl: /^https:\/\//.test(site) ? site : '',
  };
}

/**
 * The launch checklist → [{ id, ok, label, hint }]. ctx: { authReady, paymentsReady, discord: { connected, announceChannel },
 * status: { overall } } – whatever is not known counts as „not checked” (ok: null).
 */
function readiness(ctx = {}) {
  const p = info();
  const items = [];
  const add = (id, ok, label, hint = '') => items.push({ id, ok, label, hint });
  add('release', Boolean(p.release), p.release ? `Wersja launchera ${p.release.version} jest wgrana` : 'Brak wersji launchera na stronie', p.release ? '' : 'Panel admina → Launcher → Wersje launchera → wgraj Hammer-Launcher-Setup-x.y.z.exe (i .blockmap).');
  add('switch', p.locked || p.openedAt ? true : null, p.locked ? 'Pobieranie czeka na premierę (zablokowane)' : p.openedAt ? 'Pobieranie jest otwarte – premiera ruszyła' : 'Pobieranie jest otwarte (bez blokady przed premierą)', p.locked ? 'W dniu premiery powiedz Hammer AI „startujemy” albo kliknij „Startujemy” na Pulpicie.' : p.openedAt ? '' : 'Chcesz otworzyć pobieranie dopiero w dniu premiery? Zablokuj je teraz.');
  add('date', p.date ? true : null, p.label ? `Data premiery na stronie: ${p.label}${p.time ? `, ${p.time}` : ''}` : 'Na stronie nie ma daty premiery', p.label ? '' : 'config.launcher.json → "launch": { "date": "RRRR-MM-DD" }.');
  add('auth', ctx.authReady ?? null, ctx.authReady ? 'Logowanie przez Discorda działa' : 'Logowanie przez Discorda nie jest ustawione', ctx.authReady ? '' : '.env: PUBLIC_URL i DISCORD_CLIENT_SECRET, a w Developer Portal przekierowanie <PUBLIC_URL>/api/shop/auth/callback.');
  if (ctx.paymentsReady && ctx.paymentsTest) add('payments', false, 'Płatności są w trybie testowym (sk_test_…) – nikt nie zapłaci naprawdę', '.env: klucz produkcyjny STRIPE_SECRET_KEY=sk_live_… i STRIPE_WEBHOOK_SECRET z trybu produkcyjnego, potem restart bota.');
  else add('payments', ctx.paymentsReady ?? null, ctx.paymentsReady ? 'Płatności (Hammer+) działają' : 'Płatności Stripe są wyłączone', ctx.paymentsReady ? '' : '.env: STRIPE_SECRET_KEY (i STRIPE_WEBHOOK_SECRET).');
  if (ctx.paymentsReady && ctx.webhookReady === false) add('webhook', false, 'Brak STRIPE_WEBHOOK_SECRET', 'Bez niego płatność potwierdza się tylko, gdy kupujący wróci na stronę. Stripe → Webhooks → <PUBLIC_URL>/api/shop/stripe/webhook.');
  if (ctx.plusReady !== undefined) add('plus', ctx.plusReady, ctx.plusReady ? 'Klucz Hammer+ jest na serwerze' : 'Brak HAMMER_PLUS_PRIVATE_KEY – kody Hammer+ nie będą wystawiane', ctx.plusReady ? '' : 'Skopiuj HAMMER_PLUS_PRIVATE_KEY ze starego .env (nie generuj nowego – launchery znają tylko ten).');
  if (ctx.invitesPaused) add('invites', false, 'Zaproszenia na Discorda są wstrzymane', 'Discord → Ustawienia serwera → Zaproszenia → „Wznów zaproszenia”.');
  if (ctx.unknownProxy) add('proxy', false, `Nieznany serwer pośredniczący (${ctx.unknownProxy})`, `Dopisz w .env TRUSTED_PROXIES=${ctx.unknownProxy} – inaczej limity policzą wszystkich jako jedną osobę.`);
  const dc = ctx.discord ?? {};
  add('discord', dc.connected ?? null, dc.connected ? 'Bot jest na Discordzie' : 'Bot nie jest połączony z Discordem', dc.connected ? '' : 'Sprawdź DISCORD_TOKEN i konsolę bota.');
  add('announce', dc.announceChannel ? true : dc.connected ? false : null, dc.announceChannel ? `Kanał ogłoszeń: #${dc.announceChannel}` : 'Brak kanału ogłoszeń na Discordzie', dc.announceChannel ? '' : 'Bot tworzy kanał #ogłoszenia przy budowie serwera – bez niego ogłoszenie premiery nie wyjdzie.');
  const overall = ctx.status?.overall ?? null;
  add('status', overall ? overall === 'ok' : null, overall === 'ok' ? 'Wszystkie usługi działają' : overall ? 'Któraś usługa ma kłopot – zobacz „Usługi”' : 'Status usług jeszcze nie sprawdzony', '');
  return items;
}

/** Lock until the premiere. */
function lock(by) {
  return store.setPremiere(true, by);
}

/** Open the downloads – the premiere. */
function open(by) {
  return store.setPremiere(false, by);
}

module.exports = { info, finished, publicInfo, blocks, readiness, lock, open, announcementDraft };
