'use strict';

/**
 * /sezon – the season's page on the website (the owner, 31 December: „Strona sezonu: wszystkie nagrody i odliczanie … napisz, że już teraz
 * sezon 1, a jak jest sezon 2, to sezon 2 i po kolei – sezon (liczba) (imię sezonu)”). Drawn on the server at every visit from
 * src/web/seasons.js, so a new date or a new reward from /admin → „Sezony” is there at once, and search engines and shared links read the names:
 *
 *   a season runs       „Sezon 1 · Kuźnia Feniksa”, how long it still lasts, all 30 levels with both paths; under it the ones before and
 *                       the next one – its name and its date only, like in the launcher (seasons.stateFor `next`)
 *   before Sezon 1      the same page with a countdown to its start: there is nothing else to show, so its rewards are shown ahead
 *   between two         the next one with the countdown (name and date only), and under it all the levels of the last one
 *
 * What gives XP is told in minutes, never in XP (the owner may change the numbers – the launcher shows the real ones). The countdown and the
 * signed-in player's own level are the page's script (web/public/assets/launcher.js); GET /api/season/me (src/web/server.js) → { signedIn, linked,
 * season: { n, name } | null, players: [{ name, level, xp, need, plus }] } – the Minecraft accounts linked to the Discord account.
 */

const seasons = require('./seasons');
const xp = require('./seasonxp');
const battlepass = require('./battlepass');
const { stampAssets } = require('./stamp');
const { dateText, numberFormat } = require('../lib/intl');

const DAY = 86_400_000;
/** The season's hall by its look (tools/record-launcher-clips.js --stills hala-1 …) – a plain season has the glow of its colours only. */
const HALLS = Object.freeze({ phoenix: 1, ice: 2, abyss: 3 });
const BIG = ['wings', 'pet', 'cape', 'sword', 'entrance', 'aura', 'title', 'halo', 'hat', 'back', 'emote']; // what is shown big first
const BIG_SHOWN = 6;

const esc = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pl = (n) => numberFormat('pl-PL').format(n);
const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);
const day = (ms) => dateText(ms, 'pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Warsaw' });
const hour = (ms) => dateText(ms, 'pl-PL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Warsaw' });
/** „1 stycznia 2027” – and the hour when it is not midnight there. */
const startDay = (ms) => (hour(ms) === '00:00' ? day(ms) : `${day(ms)}, ${hour(ms)}`);
/** The last day of a season: its last whole day, or the day with the hour. */
const lastDay = (ms) => (hour(ms) === '00:00' ? day(ms - 1) : `${day(ms)}, ${hour(ms)}`);
/** „zostało 18 dni”, „został 1 dzień”, „zostało 5 godzin”. */
function leftText(ms) {
  if (ms >= DAY) {
    const n = Math.ceil(ms / DAY);
    return n === 1 ? 'został 1 dzień' : `zostało ${n} dni`;
  }
  const h = Math.max(1, Math.ceil(ms / 3_600_000));
  return h === 1 ? 'została ostatnia godzina' : `${plural(h, 'została', 'zostały', 'zostało')} ${h} ${plural(h, 'godzina', 'godziny', 'godzin')}`;
}
const headOf = (s) => `Sezon ${s.n} · ${s.name}`;
const ico = (id) => `<svg class="ico" aria-hidden="true"><use href="#i-${id}"/></svg>`;

const rewards = () => require('../features/giveawayrewards');
/** A reward, public and with its picture. */
function reward(raw) {
  const r = seasons.publicReward(raw);
  if (r.type === 'hammers') return { coins: true, amount: r.amount, name: `${pl(r.amount)} ${plural(r.amount, 'młotek', 'młotki', 'młotków')}`, what: 'Młotki' };
  const own = r.kind && r.id ? rewards().sitePicture(`${r.kind}/${r.id}`) : null;
  return { name: r.name, kind: r.kind ?? 'item', what: r.type === 'item' ? 'Przedmiot' : rewards().kindName(r.kind), picture: own ?? (/^\/api\/launcher\/items\/[0-9a-f]{16}\.png$/.test(r.picture ?? '') ? r.picture : null) };
}
const picture = (r, size) =>
  r.coins
    ? '<span class="mlotek detailed ss-coin" aria-hidden="true"></span>'
    : r.picture
      ? `<img src="${esc(r.picture)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`
      : `<span class="ss-noimg" aria-hidden="true">${ico('gift')}</span>`;
const prize = (r) => `<span class="ss-prize${r.coins ? ' coins' : ''}">${picture(r, 96)}<span class="ss-words"><b>${esc(r.name)}</b>${r.coins ? '' : `<small>${esc(r.what)}</small>`}</span></span>`;

function levelCard([free, plus], i) {
  const n = i + 1;
  const cell = (list, gold) =>
    `<div class="ss-cell ${gold ? 'gold' : 'free'}${list.length ? '' : ' none'}"><span class="ss-path">${gold ? 'Złota ścieżka' : 'Za darmo'}</span>${list.length ? list.map((r) => prize(reward(r))).join('') : '<span class="ss-empty">–</span>'}</div>`;
  return `<li class="ss-level${n % 10 === 0 ? ' mile' : ''}${n === seasons.LEVELS ? ' last' : ''}" data-level="${n}"><span class="ss-n"><small>Poziom</small>${n}<i class="ss-got" aria-hidden="true">${ico('check')}</i></span>${cell(plus, true)}${cell(free, false)}</li>`;
}
/** All 30 levels. */
const track = (s) => `<ol class="ss-track">${s.levels.map(levelCard).join('')}</ol>`;

/** The prizes shown big: what waits at the end of both paths, then the wings, the pet, the cape … of the golden one. */
function biggest(s) {
  const at = s.levels.flatMap(([free, plus], i) => [...plus.map((r) => [r, i + 1, true]), ...free.map((r) => [r, i + 1, false])]).filter(([r]) => r.type !== 'hammers');
  const rank = ([r, level]) => (level === seasons.LEVELS ? -1 : 0) * 100 + (BIG.indexOf(String(r.key).split('/')[0]) + 1 || 50);
  return at.sort((a, b) => rank(a) - rank(b)).slice(0, BIG_SHOWN);
}
const showcase = (s) =>
  `<div class="ss-big">${biggest(s)
    .map(([raw, level, gold], i) => {
      const r = reward(raw);
      return `<figure class="ss-star${i === 0 ? ' first' : ''} reveal"${i ? ` data-d="${Math.min(i, 3)}"` : ''}><span class="ss-star-pic">${picture(r, 192)}</span><figcaption><b>${esc(r.name)}</b><small>${esc(r.what)} · poziom ${level}</small><span class="ss-tag ${gold ? 'gold' : 'free'}">${gold ? 'Złota ścieżka' : 'Za darmo'}</span></figcaption></figure>`;
    })
    .join('')}</div>`;

/** The numbers of a countdown – drawn for this very moment, then moved by the page's script (launcher.js). */
function countdown(to, now) {
  const s = Math.max(0, Math.floor((to - now) / 1000));
  const cell = (key, value, word) => `<span class="ss-unit"><b data-u="${key}">${key === 'd' ? value : String(value).padStart(2, '0')}</b><small data-w="${key}">${word}</small></span>`;
  const [d, h, m] = [Math.floor(s / 86_400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60];
  return `<div class="ss-clock" id="season-clock" role="timer" data-to="${to}" data-now="${now}">${cell('d', d, plural(d, 'dzień', 'dni', 'dni'))}${cell('h', h, plural(h, 'godzina', 'godziny', 'godzin'))}${cell('m', m, 'min')}${cell('s', s % 60, 's')}</div>`;
}

/** Its hall: with the prize of level 30 on the figure – or with nobody in it, while the prizes are still a secret. */
const hallOf = (s) => (HALLS[s.theme] ? `/assets/launcher/hala-${HALLS[s.theme]}${s.shown ? '' : '-start'}` : null);
const hall = (s) => {
  const at = hallOf(s);
  return at ? `<picture class="ss-hall"><source media="(max-width: 760px)" srcset="${at}-820.webp"><img src="${at}.webp" width="1800" height="1032" alt="Hala sezonu ${esc(s.name)}${s.shown ? ': postać z nagrodą z 30. poziomu' : ''}" fetchpriority="high" decoding="async"></picture>` : '<div class="ss-hall plain" aria-hidden="true"></div>';
};
/** Its two colours – a class for the ready looks, the script lays the owner's own over it (the CSP allows no style attribute). */
const colours = (s) => ` class="ss-page look-${s.theme}" data-c1="${esc(s.colors[0])}" data-c2="${esc(s.colors[1])}"`;

function hero(s, { state, now }) {
  const many = s.levels.flat(2).length;
  const free = s.levels.filter(([f]) => f.length).length;
  const pill = state === 'running'
    ? `<p class="ss-pill on"><span class="live-dot" aria-hidden="true"></span><span>Trwa – <span id="season-left" data-to="${s.until}" data-now="${now}">${leftText(s.until - now)}</span></span></p>`
    : `<p class="ss-pill">${ico('history')}Startuje ${esc(startDay(s.from))}</p>`;
  const middle = state === 'running'
    ? `<div class="ss-life"><span>Od ${esc(startDay(s.from))}</span><span>do ${esc(lastDay(s.until))}</span><progress class="ss-bar" max="100" value="${Math.min(100, Math.max(1, Math.round(((now - s.from) / (s.until - s.from)) * 100)))}" aria-label="Ile sezonu już minęło"></progress></div>`
    : `<p class="ss-in">Sezon ${s.n} startuje za</p>${countdown(s.from, now)}`;
  const shown = state === 'running' || s.shown;
  return `<header class="ss-hero">${hall(s)}<div class="ss-veil" aria-hidden="true"></div><div class="ss-embers" aria-hidden="true">${'<i></i>'.repeat(16)}</div>
    <div class="wrap ss-hero-in">
      ${pill}
      <h1 id="page-h"><span class="ss-no">Sezon ${s.n}<span class="sr-only"> · </span></span><span class="ss-name">${esc(s.name)}</span></h1>
      ${shown && s.line ? `<p class="ss-line">${esc(s.line)}</p>` : ''}
      ${middle}
      <p class="ss-sum">${shown ? `<b>30 poziomów</b> za samo granie i <b>${many} ${plural(many, 'nagroda', 'nagrody', 'nagród')}</b> – na ${free} ${plural(free, 'poziomie', 'poziomach', 'poziomach')} każdy dostaje coś za darmo.` : '<b>30 nowych poziomów</b> za samo granie. Nagrody pokażemy w dniu startu.'}</p>
      <div class="ss-me" id="season-me" hidden></div>
      <div class="cta"><a class="btn primary big dl" href="/download" data-download aria-disabled="true">Pobierz na Windows</a>${shown ? '<a class="btn big ghost" href="#nagrody">Zobacz wszystkie nagrody</a>' : ''}</div>
    </div></header>`;
}

/** „Jak zdobywać XP” – minutes only, never the amounts. */
function how() {
  const [last, ...rest] = [...xp.DAILY_MINUTES].reverse();
  const daily = `${rest.reverse().join(', ')} i ${last}`;
  const step = (icon, title, text, d = 0) => `<li class="reveal"${d ? ` data-d="${d}"` : ''}><span class="ti">${ico(icon)}</span><div><b>${title}</b><span>${text}</span></div></li>`;
  return `<section class="section" id="xp" aria-labelledby="xp-h"><div class="wrap">
    <div class="sec-head reveal"><p class="eyebrow">${ico('bolt')}Jak wbijać poziomy</p><h2 id="xp-h">Grasz – i to wszystko</h2><p class="sub">Uruchamiasz grę przez Hammer Launcher, zalogowany swoim kontem Minecraft. XP wpada samo, na każdym serwerze i&nbsp;w&nbsp;każdym świecie.</p></div>
    <ol class="plus-how ss-how">
      ${step('gauge', 'Codziennie cztery cele', `XP raz dziennie za <b>${daily} minut</b> gry. O&nbsp;północy cele wracają.`)}
      ${step('refresh', `Za każde ${xp.EVERY} minut`, 'Grasz dłużej? Kolejne XP wpada co pół godziny.', 1)}
      ${step('crown', 'Trochę za zakupy', 'Zakupy w&nbsp;Sklepie też dają XP, ale tylko do limitu – cały sezon wbijesz samym graniem.', 2)}
      ${step('spark', 'Z&nbsp;Hammer+ szybciej', 'Więcej XP za wszystko i&nbsp;<b>złota ścieżka</b>: nagroda na każdym poziomie, także na tych wbitych wcześniej. Samą złotą ścieżkę otwiera też battle pass.', 3)}
    </ol>
    <p class="muted ss-note">Co wbijesz, zostaje na Twoim koncie Minecraft <b>na zawsze</b>. Nieodebrane nagrody bot rozdaje sam, gdy sezon się kończy. Poziom, XP i&nbsp;nagrody masz w&nbsp;launcherze: <b>Sklep → „Sezon”</b>. Zasady: <a href="/regulamin#sezon">Regulamin</a>.</p>
  </div></section>`;
}

/** The seasons that are over, and the one that comes next – names and dates, nothing of what it gives. */
function others({ before, next, now }) {
  const card = (s, words) => {
    const n = HALLS[s.theme];
    return `<figure class="season-card reveal">${n ? `<img loading="lazy" src="/assets/launcher/hala-${n}-820.webp" width="820" height="864" alt="">` : '<span class="ss-plain" aria-hidden="true"></span>'}<figcaption><b>${words}</b>Sezon ${s.n} · ${esc(s.name)}</figcaption></figure>`;
  };
  if (!before.length && !next) return '';
  const nextCard = next ? `<div class="ss-next reveal"><span class="ti">${ico('history')}</span><div><p class="eyebrow">Następny sezon</p><h2>Sezon ${next.n} · ${esc(next.name)}</h2><p>Startuje <b>${esc(startDay(next.from))}</b> – za ${Math.max(1, Math.ceil((next.from - now) / DAY))} ${plural(Math.max(1, Math.ceil((next.from - now) / DAY)), 'dzień', 'dni', 'dni')}. Nagrody pokażemy w&nbsp;dniu startu.</p></div></div>` : '';
  const past = before.length ? `<div class="sec-head reveal ss-past-h"><h2>Poprzednie sezony</h2><p class="sub">Tych nagród nikt nowy już nie zdobędzie – mają je tylko ci, którzy je wbili.</p></div><div class="season-row">${before.map((s) => card(s, `${esc(day(s.from))} – ${esc(lastDay(s.until))}`)).join('')}</div>` : '';
  return `<section class="section" id="sezony" aria-labelledby="page-h"><div class="wrap">${nextCard}${past}</div></section>`;
}

/** What the battle pass costs while its season runs – with a promotion the old price crossed out. '' when it is not sold (yet). */
function passLine(s, now) {
  const cost = s.shown && seasons.stateAt(s.n, now) === 'running' ? battlepass.announced(s, now) : null;
  if (!cost) return '';
  const price = cost.full ? `<s>${pl(cost.full)}</s> <b>${pl(cost.price)} 🔨</b> <span class="ss-off">−${cost.percent}%</span>` : `<b>${pl(cost.price)} 🔨</b>`;
  return `<div class="ss-pass reveal"><span class="ti">${ico('crown')}</span><div><p><b>Battle pass</b> – cała złota ścieżka tego sezonu bez Hammer+</p><p class="ss-pass-price">${price}${cost.until ? `<small>promocja do ${esc(startDay(cost.until))}</small>` : ''}</p><p class="muted">Kupujesz go za <a href="/mlotki">młotki</a> w&nbsp;launcherze: Sklep → „Sezon”. Odbierzesz też nagrody z&nbsp;poziomów, które już masz.</p></div></div>`;
}

const rewardsSection = (s, title, sub, { over = 'Nagrody', now = Date.now() } = {}) =>
  `<section class="section" id="nagrody" aria-labelledby="rewards-h"><div class="wrap">
    <div class="sec-head reveal"><p class="eyebrow">${ico('gift')}${over}</p><h2 id="rewards-h">${title}</h2><p class="sub">${sub}</p></div>
    ${showcase(s)}
    <div class="ss-legend reveal"><span class="ss-tag gold">Złota ścieżka</span><span>z Hammer+ albo battle passem – nagroda na każdym poziomie</span><span class="ss-tag free">Za darmo</span><span>dla każdego, bez żadnego zakupu</span></div>
    ${passLine(s, now)}
    ${track(s)}
  </div></section>`;

/** The page as it is at this moment → { title, description, image, html } */
function view(now = Date.now()) {
  const n = seasons.numberAt(now);
  const running = n >= 1 && seasons.stateAt(n, now) === 'running';
  const s = { ...seasons.season(running || n === 0 ? Math.max(1, n) : n + 1) };
  // before Sezon 1 its rewards are shown ahead (there is nothing else to show); any later one keeps them to itself until it starts
  s.shown = running || n === 0;
  const last = !running && n >= 1 ? seasons.season(n) : null;
  const next = running ? seasons.season(n + 1) : null;
  const before = Array.from({ length: Math.max(0, (running ? n : n + 1) - 1) }, (_, i) => (running ? n : n + 1) - 1 - i).map((x) => seasons.season(x));
  const names = s.shown ? biggest(s).slice(0, 3).map(([r]) => reward(r).name) : [];
  const description = running
    ? `Trwa do ${lastDay(s.until)}: 30 poziomów za samo granie w Minecrafta. Do wbicia m.in. ${names.join(', ')} i młotki – część nagród dla każdego za darmo.`
    : `Start ${startDay(s.from)}: 30 poziomów za samo granie w Minecrafta.${names.length ? ` Do wbicia m.in. ${names.join(', ')} i młotki – część nagród dla każdego za darmo.` : ' Odliczanie do startu nowego sezonu w Hammer Launcherze.'}`;
  const html = [
    `<div${colours(s)}>`,
    hero(s, { state: running ? 'running' : 'coming', now }),
    s.shown ? rewardsSection(s, running ? 'Wszystkie nagrody sezonu' : 'Co będzie do wbicia', running ? 'Rzeczy z&nbsp;sezonu zdobędziesz <b>tylko do jego końca</b> – później nie da się ich kupić ani dostać inaczej.' : 'Rzeczy z&nbsp;sezonu zdobędziesz <b>tylko, gdy trwa</b> – później nie da się ich kupić ani dostać inaczej.', { now }) : '',
    how(),
    others({ before: last ? before.filter((x) => x.n !== last.n) : before, next, now }),
    '</div>',
    last ? `<div${colours(last)}>${rewardsSection(last, esc(headOf(last)).replace(' ', '&nbsp;'), `Trwał do ${esc(lastDay(last.until))}. Te rzeczy mają już tylko ci, którzy je wbili.`, { over: 'Ostatni sezon', now })}</div>` : '',
  ].join('\n');
  return { title: headOf(s), description, image: hallOf(s) ? `${hallOf(s)}.jpg` : null, html: stampAssets(html) };
}

/** GET /api/season/me – the signed-in player's level, for every Minecraft account linked to them. */
function me(user, { plusOf = () => false, now = Date.now() } = {}) {
  const s = seasons.current(now);
  const accounts = user ? require('./profiles').accountsOf(user.id) : [];
  return {
    signedIn: Boolean(user), linked: accounts.length > 0, season: s ? { n: s.n, name: s.name } : null,
    players: s ? accounts.map((a) => { const m = seasons.meJson(s, a.mc, { plus: Boolean(plusOf(a.mc)), now }); return { name: a.name, level: m.level, xp: m.xp, need: m.need, plus: m.plus }; }).sort((a, b) => b.level - a.level || b.xp - a.xp) : [],
  };
}

module.exports = { HALLS, view, me, leftText, biggest };
