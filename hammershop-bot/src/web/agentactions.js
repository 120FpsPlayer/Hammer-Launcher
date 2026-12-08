'use strict';

/**
 * Hammer AI's hands on the admin panel: the AI prepares a change as a card under its answer – the owner corrects the
 * fields if needed and clicks „Zrób to”. Only that click changes anything: the page sends the card to the admin
 * panel's own API (/api/admin/…, src/web/admin.js), with the same checks and the same log line as the panel.
 *
 * What it can prepare: a Hammer+ plan (add / change / remove), publishing an uploaded launcher installer, a news item in
 * the launcher (and on Discord), an announcement on Discord, the launcher's alert bar, a Hammer+ code for a player.
 * What it cannot: upload files (the installer is uploaded in Panel admina → Wersje launchera) or change code (that is
 * a task for Claude Code – przygotuj_zadanie).
 *
 * prepare(name, input, ctx) → { text } for the model, and pushes { kind: 'panel', type, op?, fields, … } onto ctx.actions.
 */

const store = require('./store');
const releases = require('./releases');

const MAX_ACTIONS = 3;
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const NICK = /^[A-Za-z0-9_]{3,16}$/;
const ANN_KINDS = ['ogloszenie', 'aktualizacja', 'wydarzenie', 'wazne'];
const ANN_PINGS = ['none', 'role', 'everyone'];
const LEVELS = ['info', 'warning', 'critical'];
const MAX_DAYS = 36_500;

const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });
const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });
const bool = (description) => ({ type: 'boolean', description });
const oneOf = (values, description) => ({ type: 'string', enum: values, description });

const CARD = 'Nic nie zmieniasz sam: pod Twoją odpowiedzią pojawi się karta z polami do poprawienia i przyciskiem – zmiana dzieje się dopiero, gdy właściciel kliknie i potwierdzi.';

const TOOLS = [
  {
    name: 'stan_panelu',
    description:
      'Panel admina teraz: plany Hammer+ (id, nazwa, dni, cena w walucie sklepu), waluta, instalatory wgrane i jeszcze nieopublikowane, aktualna wersja launchera, ostatnie aktualności, komunikat w launcherze. ' +
      'Sprawdź przed przygotowaniem zmiany planu albo publikacji wersji.',
    strict: true,
    input_schema: object({}),
  },
  {
    name: 'plan_hammer_plus',
    description: `Przygotuj zmianę cennika Hammer+ na stronie: dodaj nowy plan, zmień istniejący albo go usuń. ${CARD} Cena w walucie sklepu (np. 30 = 30 zł, gdy sklep jest w PLN). dni: 0 = na zawsze.`,
    strict: true,
    input_schema: object({
      operacja: oneOf(['dodaj', 'zmien', 'usun'], 'dodaj, zmien albo usun'),
      plan: str('Przy zmien/usun: id albo nazwa istniejącego planu (ze stan_panelu); przy dodaj: ""'),
      nazwa: str('Nazwa planu, np. „Hammer+ na 30 dni” (przy usun: "")'),
      dni: int('Na ile dni (0 = na zawsze; przy usun: 0)'),
      cena: { type: 'number', description: 'Cena w walucie sklepu, np. 30 albo 14.99 (przy usun: 0)' },
    }),
  },
  {
    name: 'opublikuj_wersje',
    description:
      `Przygotuj publikację wersji launchera z instalatora, który JUŻ jest wgrany na serwer (Panel admina → Wersje launchera → Wgraj instalator). ${CARD} ` +
      'Po publikacji strona daje ten instalator do pobrania, a zainstalowane launchery same się aktualizują. Plików nie wgrywasz – gdy nic nie czeka, powiedz właścicielowi, żeby wgrał .exe w panelu.',
    strict: true,
    input_schema: object({
      plik: str('Nazwa wgranego pliku .exe (ze stan_panelu) albo "" = najnowszy wgrany'),
      wersja: str('Numer wersji, np. 1.0.1, albo "" = z nazwy pliku'),
      co_nowego: str('„Co nowego” – pokaże się w launcherze (krótko, punkty „– …”), może być ""'),
      ogloszenie_discord: bool('Czy ogłosić nową wersję na Discordzie (przed premierą i tak poczeka na start)'),
    }),
  },
  {
    name: 'aktualnosc',
    description: `Przygotuj nową aktualność w launcherze (zakładka Aktualności i strona), opcjonalnie też na Discordzie. ${CARD}`,
    strict: true,
    input_schema: object({
      tytul: str('Tytuł (do 120 znaków)'),
      tresc: str('Treść (do 600 znaków)'),
      discord: bool('Czy opublikować też na Discordzie'),
    }),
  },
  {
    name: 'ogloszenie_discord',
    description: `Przygotuj ogłoszenie na kanale ogłoszeń na Discordzie. ${CARD} Ping „everyone” tylko, gdy właściciel wyraźnie o to prosi.`,
    strict: true,
    input_schema: object({
      tytul: str('Tytuł (do 120 znaków)'),
      tresc: str('Treść (do 3500 znaków, można **pogrubiać**)'),
      rodzaj: oneOf(ANN_KINDS, 'ogloszenie, aktualizacja, wydarzenie albo wazne'),
      ping: oneOf(ANN_PINGS, 'none = bez pingu, role = rola Ogłoszenia, everyone = @everyone'),
    }),
  },
  {
    name: 'komunikat_launchera',
    description: `Przygotuj pasek komunikatu na górze launchera (np. przerwa techniczna) albo jego wyłączenie. ${CARD}`,
    strict: true,
    input_schema: object({
      operacja: oneOf(['ustaw', 'wylacz'], 'ustaw albo wylacz'),
      tekst: str('Treść (do 240 znaków; przy wylacz: "")'),
      poziom: oneOf(LEVELS, 'info, warning albo critical'),
      godziny: int('Ile godzin ma wisieć (0 = do odwołania)'),
    }),
  },
  {
    name: 'kod_hammer_plus',
    description: `Przygotuj kod Hammer+ dla gracza (konto Minecraft, nick sprawdzany w Mojang). ${CARD} Kod pojawi się po kliknięciu – do skopiowania i wysłania graczowi.`,
    strict: true,
    input_schema: object({ nick: str('Nick Minecraft gracza'), dni: int('Na ile dni (0 = na zawsze)') }),
  },
];
const NAMES = new Set(TOOLS.map((t) => t.name));

const clip = (value, max) => String(value ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const oneLine = (value, max) => clip(value, max * 2).replace(/\s+/g, ' ').slice(0, max);
const money = (cents, currency) => `${(cents / 100).toFixed(2).replace('.', ',')} ${String(currency || '').toUpperCase()}`.trim();

/** Installers on the server that no release uses yet → [{ name, size, at }], the newest first. */
function waitingInstallers() {
  const used = new Set(store.releases().flatMap((r) => [r.file, r.blockmap].filter(Boolean)));
  return releases
    .filesOnDisk()
    .filter((f) => !used.has(f.name) && /\.exe$/i.test(f.name))
    .sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0) || b.name.localeCompare(a.name, 'en', { numeric: true }));
}
/** The version in an installer's name: Hammer-Launcher-Setup-1.0.1.exe → 1.0.1. */
const versionOf = (file) => /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.exe$/i.exec(String(file))?.[1] ?? '';

/** What stan_panelu answers. */
function panelState(ctx) {
  const currency = ctx.currency();
  const release = store.currentRelease();
  const alert = store.getAlert?.();
  return {
    waluta: String(currency).toUpperCase(),
    plany_hammer_plus: store.plusPlans().map((p) => ({ id: p.id, nazwa: p.name, dni: p.days, cena: p.price / 100 })),
    instalatory_do_publikacji: waitingInstallers().map((f) => f.name),
    aktualna_wersja: release?.version ?? null,
    wersje: store.releases().map((r) => r.version).slice(-8),
    ostatnie_aktualnosci: store.newsList().slice(0, 5).map((n) => n.title),
    komunikat: alert ? { tekst: alert.text, poziom: alert.level } : null,
  };
}

function findPlan(wanted) {
  const w = String(wanted ?? '').trim().toLowerCase();
  if (!w) return null;
  const plans = store.plusPlans();
  return plans.find((p) => p.id.toLowerCase() === w) ?? plans.find((p) => p.name.toLowerCase() === w) ?? plans.find((p) => p.name.toLowerCase().includes(w)) ?? null;
}

/** One card for the page; false when there are too many already. */
function push(ctx, action) {
  if (ctx.actions.length >= MAX_ACTIONS + 2) return false; // (+ the premiere's two)
  ctx.actions.push({ kind: 'panel', ...action });
  return true;
}
const READY = (what) => `Karta „${what}” jest pod Twoją odpowiedzią. Napisz krótko, co się stanie po kliknięciu „Zrób to” (i że pola można poprawić).`;

function prepare(name, input, ctx) {
  switch (name) {
    case 'stan_panelu':
      return JSON.stringify(panelState(ctx)).slice(0, 6000);

    case 'plan_hammer_plus': {
      const currency = ctx.currency();
      const op = ['dodaj', 'zmien', 'usun'].includes(input.operacja) ? input.operacja : 'dodaj';
      const existing = op === 'dodaj' ? null : findPlan(input.plan || input.nazwa);
      if (op !== 'dodaj' && !existing) return `Nie ma takiego planu („${oneLine(input.plan || input.nazwa, 60)}”). Plany: ${store.plusPlans().map((p) => `${p.id} – ${p.name}`).join('; ') || 'brak'}. Zapytaj właściciela, o który chodzi.`;
      if (op === 'usun') {
        push(ctx, { type: 'plan', op: 'remove', currency, fields: { id: existing.id, name: existing.name, days: existing.days, price: existing.price / 100 } });
        return READY(`Usuń plan ${existing.name}`);
      }
      const nameOf = oneLine(input.nazwa, 60) || existing?.name || '';
      const days = Number.isInteger(input.dni) ? input.dni : existing?.days;
      const price = Number(input.cena) > 0 ? Math.round(Number(input.cena) * 100) / 100 : existing ? existing.price / 100 : 0;
      if (!nameOf) return 'Plan potrzebuje nazwy – zaproponuj ją (np. „Hammer+ na 30 dni”).';
      if (!Number.isInteger(days) || days < 0 || days > MAX_DAYS) return `Liczba dni od 0 (na zawsze) do ${MAX_DAYS}.`;
      if (!(price > 0)) return 'Podaj cenę większą od zera.';
      if (op === 'dodaj' && store.plusPlans().length >= 8) return 'Jest już 8 planów – więcej się nie da. Zaproponuj zmianę albo usunięcie któregoś.';
      push(ctx, { type: 'plan', op: op === 'dodaj' ? 'add' : 'edit', currency, fields: { id: existing?.id ?? '', name: nameOf, days, price } });
      return READY(op === 'dodaj' ? `Nowy plan: ${nameOf} – ${money(Math.round(price * 100), currency)}` : `Zmień plan ${existing.name}`);
    }

    case 'opublikuj_wersje': {
      const waiting = waitingInstallers();
      if (!waiting.length) return 'Na serwerze nie czeka żaden nowy instalator. Powiedz właścicielowi: Panel admina → Wersje launchera → „1. Wgraj instalator” (plik Hammer-Launcher-Setup-x.y.z.exe z GitHub Actions i jego .blockmap), potem napisz do mnie jeszcze raz.';
      const wanted = oneLine(input.plik, 160);
      const file = wanted ? waiting.find((f) => f.name.toLowerCase() === wanted.toLowerCase())?.name : waiting[0].name;
      if (!file) return `Nie ma takiego wgranego pliku. Czekają: ${waiting.map((f) => f.name).join(', ')}.`;
      const version = oneLine(input.wersja, 40) || versionOf(file);
      if (!VERSION.test(version)) return `Podaj numer wersji (np. 1.0.1) – z nazwy pliku ${file} go nie odczytałem.`;
      if (store.getRelease(version)) return `Wersja ${version} jest już opublikowana – podaj inny numer.`;
      const blockmap = releases.filesOnDisk().some((f) => f.name === `${file}.blockmap`) ? `${file}.blockmap` : '';
      const p = store.getPremiere();
      let ahead = false;
      try {
        const state = require('./pages').launchState();
        ahead = Boolean(state && !state.today);
      } catch {
        ahead = false;
      }
      const signed = Boolean(releases.signatureOf(file));
      push(ctx, { type: 'release', fields: { file, version, notes: clip(input.co_nowego, 2000), blockmap, signed, discord: Boolean(input.ogloszenie_discord), premiereLock: !p.locked && !p.openedAt && ahead, locked: p.locked } });
      return (
        READY(`Opublikuj wersję ${version}`) +
        (p.locked ? ' Pobieranie jest zablokowane do premiery – wersja trafi do zespołu i zainstalowanych launcherów, ogłoszenie na Discordzie poczeka na start.' : '') +
        (!signed && releases.updateKey() ? ' Uwaga: ten instalator nie ma podpisu (.sig z GitHuba) – launchery, które sprawdzają podpis (od 1.0.2), nie zaktualizują się do niego. Podpisany instalator daje „Pobierz instalator z GitHuba”, gdy na GitHubie jest sekret UPDATE_SIGNING_KEY.' : '')
      );
    }

    case 'aktualnosc': {
      const title = oneLine(input.tytul, 120);
      if (!title) return 'Aktualność potrzebuje tytułu.';
      push(ctx, { type: 'news', fields: { title, body: clip(input.tresc, 600), discord: Boolean(input.discord) } });
      return READY(`Aktualność: ${title}`);
    }

    case 'ogloszenie_discord': {
      const title = oneLine(input.tytul, 120);
      const text = clip(input.tresc, 3500);
      if (!title || !text) return 'Ogłoszenie potrzebuje tytułu i treści.';
      push(ctx, { type: 'announcement', fields: { title, text, kind: ANN_KINDS.includes(input.rodzaj) ? input.rodzaj : 'ogloszenie', ping: ANN_PINGS.includes(input.ping) ? input.ping : 'none' } });
      return READY(`Ogłoszenie: ${title}`);
    }

    case 'komunikat_launchera': {
      if (input.operacja === 'wylacz') {
        if (!store.getAlert?.()) return 'W launcherze nie ma teraz komunikatu – nie ma czego wyłączać.';
        push(ctx, { type: 'alert', op: 'off', fields: {} });
        return READY('Wyłącz komunikat');
      }
      const text = oneLine(input.tekst, 240);
      if (!text) return 'Komunikat potrzebuje treści.';
      const hours = Number.isInteger(input.godziny) && input.godziny > 0 ? Math.min(input.godziny, 24 * 60) : 0;
      push(ctx, { type: 'alert', op: 'set', fields: { text, level: LEVELS.includes(input.poziom) ? input.poziom : 'info', hours } });
      return READY('Komunikat w launcherze');
    }

    case 'kod_hammer_plus': {
      const nick = String(input.nick ?? '').trim();
      if (!NICK.test(nick)) return 'To nie wygląda na nick Minecraft (3–16 znaków: litery, cyfry, _). Zapytaj właściciela o dokładny nick.';
      const days = Number.isInteger(input.dni) && input.dni >= 0 ? Math.min(input.dni, MAX_DAYS) : 30;
      push(ctx, { type: 'grant', fields: { nick, days } });
      return READY(`Kod Hammer+ dla ${nick}`);
    }

    default:
      return null;
  }
}

module.exports = { TOOLS, NAMES, prepare, panelState, waitingInstallers, versionOf, MAX_ACTIONS };
