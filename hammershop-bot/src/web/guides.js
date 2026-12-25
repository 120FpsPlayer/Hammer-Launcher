'use strict';

/**
 * „Poradniki” (/poradniki, /poradniki/<slug>) – short how-to pages for people who look for them in a search engine:
 * more FPS, how much RAM, installing mods, playing with friends, a game that does not start. Every one is useful
 * without Hammer Launcher too; what the launcher does about it stands in a box of its own.
 *
 * What a guide says is honest: no promised FPS numbers, and the facts that come from the launcher (how much RAM, which
 * Java, which mods, which shaders) are kept equal to its code by test/guides.test.js.
 *
 * This file has the list (address, title, the answer „W skrócie”, what to read next) and the page around a text; the
 * texts are in web/pages/poradniki/<slug>.html – plain HTML, every <h2 id="…"> begins a part and goes into the table
 * of contents. In them, besides the tokens of src/web/pages.js:
 *
 *   [[clip <name>|<what it shows>]]             a recording from web/public/assets/launcher/clips
 *   [[pic <file>|<what it shows>|<caption>]]    a picture from web/public/assets/launcher (16:9 or 16:10)
 *   [[hammer <heading>]] … [[/hammer]]          the box „W Hammer Launcherze”
 *   [[tip]] … [[/tip]], [[warn]] … [[/warn]]    a hint, a warning
 *
 * A space after a one-letter word („w”, „i”, „z” …) never ends a line – put in here, not typed in the texts.
 */

const fs = require('node:fs');
const path = require('node:path');

/** The groups on /poradniki, in this order. */
const GROUPS = [
  { id: 'fps', name: 'Więcej FPS', icon: 'gauge', text: 'Płynniejsza gra na każdym komputerze.' },
  { id: 'mody', name: 'Mody i shadery', icon: 'layers', text: 'Co zainstalować, jak i na czym.' },
  { id: 'granie', name: 'Granie i wygląd', icon: 'users', text: 'Ze znajomymi i po swojemu.' },
  { id: 'pomoc', name: 'Gdy coś nie działa', icon: 'help', text: 'Gra się wyłącza albo laguje.' },
];

/**
 * slug, group, icon; title – the <h1> and what a search result shows; description – the line under it there; lead – the
 * line on the page; card – the line on the list; short – „W skrócie”, the answer in a few points; next – what to read
 * after it; updated – the day the text was last checked (YYYY-MM-DD).
 */
const GUIDES = [
  {
    slug: 'jak-zwiekszyc-fps-w-minecrafcie', group: 'fps', icon: 'gauge', picture: 'clips/optymalizacja-poster.webp', updated: '2026-12-23',
    title: 'Jak zwiększyć FPS w Minecrafcie?',
    description: 'Jak zwiększyć FPS w Minecrafcie krok po kroku: ustawienia grafiki, mody Sodium i Lithium, pamięć RAM, sterowniki i Windows. Sprawdzone sposoby od najprostszego.',
    lead: 'Osiem kroków, od tych, które dają najwięcej, do drobiazgów. Większość zajmuje minutę.',
    card: 'Osiem kroków – od tych, które dają najwięcej.',
    short: ['Zmniejsz <b>zasięg renderowania</b> do 8–10 i wyłącz <b>synchronizację pionową</b>.', 'Zainstaluj mody <b>Sodium</b> i <b>Lithium</b> – rozgrywka zostaje taka sama.', 'Na laptopie sprawdź, czy gra działa na <b>mocniejszej karcie graficznej</b>.', 'Nie przydzielaj grze więcej niż połowy pamięci RAM.'],
    next: ['najlepsze-mody-na-fps', 'ile-ram-do-minecrafta', 'minecraft-na-laptopie'],
  },
  {
    slug: 'najlepsze-mody-na-fps', group: 'fps', icon: 'bolt', updated: '2026-12-23',
    title: 'Najlepsze mody na FPS do Minecrafta',
    description: 'Lista modów, które dają więcej FPS w Minecrafcie i nie zmieniają rozgrywki: Sodium, Lithium, FerriteCore, Entity Culling i inne. Co robi każdy z nich i co działa na Fabric, a co na Forge.',
    lead: 'Mody, które przyspieszają grę, a nie zmieniają rozgrywki. Co robi każdy i których nie łączyć.',
    card: 'Co robi każdy z nich i których nie łączyć.',
    short: ['Najwięcej daje <b>Sodium</b> – nowy silnik rysowania świata.', 'Do kompletu weź <b>Lithium</b>, <b>FerriteCore</b>, <b>Entity Culling</b> i <b>ImmediatelyFast</b>.', 'Na Forge zamiast Sodium jest <b>Embeddium</b>.', 'Nie łącz Sodium z OptiFine.'],
    next: ['jak-zainstalowac-mody-do-minecrafta', 'jak-zwiekszyc-fps-w-minecrafcie', 'fabric-czy-forge'],
  },
  {
    slug: 'ile-ram-do-minecrafta', group: 'fps', icon: 'layers', updated: '2026-12-23',
    title: 'Ile RAM-u przydzielić do Minecrafta?',
    description: 'Ile pamięci RAM ustawić w Minecrafcie: tabela dla 4, 8, 16 i 32 GB, bez modów i z modami. Dlaczego więcej RAM-u nie zawsze daje więcej FPS i jak to zmienić.',
    lead: 'Gotowa tabela dla Twojego komputera – i dlaczego „ile się da” to zły pomysł.',
    card: 'Gotowa tabela dla 4, 8, 16 i 32 GB.',
    short: ['Czysty Minecraft: <b>2–4 GB</b>. Z modami: <b>3–6 GB</b>. Wielkie paczki modów: <b>6–8 GB</b>.', 'Nigdy więcej niż <b>połowa</b> pamięci komputera.', 'Więcej RAM-u to nie zawsze więcej FPS – za dużo potrafi przycinać grę.'],
    next: ['jak-zwiekszyc-fps-w-minecrafcie', 'minecraft-sie-nie-wlacza', 'minecraft-na-slabym-komputerze'],
  },
  {
    slug: 'minecraft-na-slabym-komputerze', group: 'fps', icon: 'windows', updated: '2026-12-24',
    title: 'Minecraft na słabym komputerze – jak grać płynnie?',
    description: 'Minecraft tnie się na starym lub słabym komputerze? Gotowe ustawienia grafiki, lekkie mody, właściwa ilość RAM-u i to, co wyłączyć w Windowsie, żeby grać płynnie.',
    lead: 'Stary procesor, 4 GB pamięci albo karta wbudowana w procesor? Da się grać – oto gotowe ustawienia.',
    card: 'Gotowe ustawienia dla starego sprzętu.',
    short: ['Zasięg renderowania <b>6</b>, zasięg symulacji <b>5</b>, bez chmur, cieni i cząstek.', 'Mody Sodium, Lithium i FerriteCore, a <b>shadery wyłączone</b>.', 'Zamknij przeglądarkę – często zjada więcej pamięci niż gra.', 'Ustaw limit klatek – równe 60 jest lepsze niż skoki od 40 do 110.'],
    next: ['ile-ram-do-minecrafta', 'najlepsze-mody-na-fps', 'minecraft-na-laptopie'],
  },
  {
    slug: 'minecraft-na-laptopie', group: 'fps', icon: 'pulse', updated: '2026-12-23',
    title: '20–30 FPS na laptopie? Zła karta graficzna w Minecrafcie',
    description: 'Mocny laptop, a Minecraft ma 20–30 FPS? Najczęściej gra działa na karcie wbudowanej w procesor. Zobacz, jak to sprawdzić i jak ustawić NVIDIA lub AMD dla Javy w Windowsie.',
    lead: 'Mocny laptop, a gra ledwo się rusza? Najczęściej rysuje ją nie ta karta graficzna.',
    card: 'Jak sprawdzić i zmienić kartę graficzną.',
    short: ['Naciśnij <b>F3</b> – po prawej widać kartę, na której działa gra.', 'Jest tam Intel albo „Radeon Graphics”, a masz NVIDIĘ? Ustaw Javie <b>„Wysoka wydajność”</b> w Windowsie.', 'Wyłącz synchronizację pionową i podłącz ładowarkę.'],
    next: ['jak-zwiekszyc-fps-w-minecrafcie', 'lagi-w-minecrafcie', 'najlepsze-mody-na-fps'],
  },
  {
    slug: 'jak-zainstalowac-mody-do-minecrafta', group: 'mody', icon: 'box', updated: '2026-12-23',
    title: 'Jak zainstalować mody do Minecrafta?',
    description: 'Jak zainstalować mody do Minecrafta Java krok po kroku: loader Fabric lub Forge, folder mods, skąd bezpiecznie pobierać i co zrobić, gdy gra po dodaniu moda się nie włącza.',
    lead: 'Ręcznie albo jednym kliknięciem – i skąd pobierać, żeby nie złapać wirusa.',
    card: 'Ręcznie albo jednym kliknięciem.',
    short: ['Potrzebujesz Minecrafta w wersji <b>Java</b> i loadera – najczęściej <b>Fabric</b>.', 'Mod musi pasować do <b>wersji gry</b> i do <b>loadera</b>.', 'Plik <b>.jar</b> trafia do folderu <b>mods</b>.', 'Pobieraj tylko z <b>Modrinth</b> i <b>CurseForge</b>.'],
    next: ['fabric-czy-forge', 'najlepsze-mody-na-fps', 'minecraft-sie-nie-wlacza'],
  },
  {
    slug: 'fabric-czy-forge', group: 'mody', icon: 'tag', updated: '2026-12-23',
    title: 'Fabric czy Forge? Czym się różnią i co wybrać',
    description: 'Fabric, Forge, NeoForge i Quilt – czym się różnią, który loader wybrać do FPS, a który do dużych paczek modów, i dlaczego modów z jednego nie da się używać na drugim.',
    lead: 'Cztery loadery, jedno pytanie. Krótko: co wybrać i kiedy.',
    card: 'Który loader wybrać i kiedy.',
    short: ['<b>Fabric</b> – więcej FPS, szybko dostępny na nowych wersjach. Dobry pierwszy wybór.', '<b>NeoForge</b> i <b>Forge</b> – duże paczki z maszynami, magią i wymiarami.', 'Mod do jednego loadera <b>nie działa</b> na drugim.', 'Zdecyduj po modach, które chcesz mieć.'],
    next: ['jak-zainstalowac-mody-do-minecrafta', 'najlepsze-mody-na-fps', 'shadery-do-minecrafta'],
  },
  {
    slug: 'shadery-do-minecrafta', group: 'mody', icon: 'palette', updated: '2026-12-23',
    title: 'Shadery do Minecrafta – które wybrać i jak je włączyć',
    description: 'Jak zainstalować shadery w Minecrafcie (Iris i Sodium), które paczki uciągnie słabszy, średni i mocny komputer i co zmniejszyć, gdy gra z shaderami się tnie.',
    lead: 'Ładne światło, cienie i woda. Które paczki uciągnie Twój komputer i jak je włączyć.',
    card: 'Które paczki uciągnie Twój komputer.',
    short: ['Potrzebujesz moda <b>Iris</b> (razem z Sodium) – na Forge zamiast niego jest <b>Oculus</b>.', 'Lekkie: <b>MakeUp – Ultra Fast</b>. Średnie: <b>Complementary</b>, <b>BSL</b>. Ciężkie: <b>Photon</b>, <b>Solas</b>.', 'Tnie się? Zmniejsz profil paczki i odległość cieni.'],
    next: ['jak-zwiekszyc-fps-w-minecrafcie', 'najlepsze-mody-na-fps', 'jak-zainstalowac-mody-do-minecrafta'],
  },
  {
    slug: 'jak-grac-ze-znajomymi-bez-serwera', group: 'granie', icon: 'users', updated: '2026-12-25',
    title: 'Jak grać ze znajomymi w Minecrafta bez serwera?',
    description: 'Pięć sposobów na wspólną grę w Minecrafta: sieć domowa (LAN), otwarcie świata przez internet, darmowy serwer na własnym komputerze, Realms i wynajęty serwer. Co wybrać.',
    lead: 'Pięć sposobów na wspólny świat – od darmowych po płatne – i który wybrać.',
    card: 'Pięć sposobów – od darmowych po płatne.',
    short: ['Ten sam dom i Wi-Fi: <b>Esc → „Udostępnij w LAN”</b>.', 'Przez internet za darmo: mod <b>e4mc</b> – bez serwera i bez portów.', 'Pluginy, stały adres i większa ekipa za darmo: <b>serwer na własnym komputerze</b>.', 'Świat ma działać też wtedy, gdy Cię nie ma: <b>Realms</b> albo wynajęty serwer.'],
    next: ['jak-zainstalowac-mody-do-minecrafta', 'lagi-w-minecrafcie', 'jak-zmienic-skorke-i-peleryne'],
  },
  {
    slug: 'jak-zmienic-skorke-i-peleryne', group: 'granie', icon: 'shirt', updated: '2026-12-23',
    title: 'Jak zmienić skórkę i mieć własną pelerynę w Minecrafcie?',
    description: 'Jak zmienić skórkę w Minecraft Java (plik PNG 64×64, ręce Steve czy Alex), skąd są oficjalne peleryny i jak zrobić własną pelerynę, którą widzą też inni gracze.',
    lead: 'Skórka w minutę, a peleryna – własna. I dlaczego czasem widzisz ją tylko Ty.',
    card: 'Skórka w minutę, a peleryna – własna.',
    short: ['Skórka to plik <b>PNG 64×64</b> – wgrywasz ją w launcherze albo na minecraft.net.', 'Ręce: <b>klasyczne</b> (Steve) albo <b>smukłe</b> (Alex).', 'Oficjalnych peleryn nie da się zrobić samemu – własną daje klient, np. Hammer Client.'],
    next: ['jak-grac-ze-znajomymi-bez-serwera', 'shadery-do-minecrafta', 'jak-zainstalowac-mody-do-minecrafta'],
  },
  {
    slug: 'minecraft-sie-nie-wlacza', group: 'pomoc', icon: 'terminal', updated: '2026-12-23',
    title: 'Minecraft się nie włącza albo wyrzuca do pulpitu',
    description: 'Minecraft się nie uruchamia, crashuje albo wyłącza po chwili? Jak znaleźć przyczynę w raporcie awarii i naprawić: mody, wersja Javy, za mało RAM-u, sterowniki karty graficznej.',
    lead: 'Jak znaleźć winnego w dwie minuty: mod, Java, pamięć czy sterownik.',
    card: 'Mod, Java, pamięć czy sterownik?',
    short: ['Ostatnio doszedł nowy mod? <b>Wyłącz go</b> – to najczęstsza przyczyna.', 'Szukaj powodu w folderze <b>crash-reports</b> i w pliku <b>logs/latest.log</b>.', '„OutOfMemoryError” to za mało RAM-u, a „UnsupportedClassVersionError” – zła Java.'],
    next: ['ile-ram-do-minecrafta', 'jak-zainstalowac-mody-do-minecrafta', 'fabric-czy-forge'],
  },
  {
    slug: 'lagi-w-minecrafcie', group: 'pomoc', icon: 'pulse', updated: '2026-12-23',
    title: 'Lagi w Minecrafcie: FPS, ping czy serwer?',
    description: 'Dlaczego Minecraft laguje? Jak odróżnić niski FPS od wysokiego pingu i lagów serwera (TPS) i co zrobić w każdym z tych trzech przypadków.',
    lead: '„Laguje mi” może znaczyć trzy różne rzeczy. Sprawdź którą – bo każdą naprawia się inaczej.',
    card: 'Trzy różne lagi i jak je odróżnić.',
    short: ['Obraz szarpie, gdy się rozglądasz → <b>FPS</b> (Twój komputer).', 'Bloki wracają, trafienia się spóźniają → <b>ping</b> (Twój internet albo daleki serwer).', 'Moby stoją, a potem przyspieszają u wszystkich → <b>serwer</b>.'],
    next: ['jak-zwiekszyc-fps-w-minecrafcie', 'minecraft-na-laptopie', 'jak-grac-ze-znajomymi-bez-serwera'],
  },
];

const DIR = path.join(__dirname, '..', '..', 'web', 'pages', 'poradniki');
const bySlug = new Map(GUIDES.map((g) => [g.slug, g]));
const guide = (slug) => bySlug.get(slug) ?? null;

const ico = (name) => `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const attr = (text) => String(text).trim().replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** „w domu” → „w&nbsp;domu” in the text between the tags: a one-letter word never ends a line. */
const glue = (html) => html.replace(/(<[^>]*>)|([^<]+)/g, (all, tag, text) => tag ?? text.replace(/(^|[\s(„–>])([aiouwzAIOUWZ]) (?=\S)/g, '$1$2&nbsp;'));

const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const dayText = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

/** The words a person reads in a text – for „N min czytania” (180 words a minute, at least one). */
const minutesOf = (html) => Math.max(1, Math.round(html.replace(/\[\[[^\]]*\]\]/g, ' ').replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length / 180));

const read = (slug) => fs.readFileSync(path.join(DIR, `${slug}.html`), 'utf8');

/** Every cell of a table says which column it is in – a narrow screen shows a row as a small card with these labels. */
function labelled(table) {
  const heads = [...table.matchAll(/<th>([\s\S]*?)<\/th>/g)].map((m) => attr(m[1].replace(/<[^>]*>/g, '')));
  return table.replace(/<tr>([\s\S]*?)<\/tr>/g, (row) => {
    let i = 0;
    return row.replace(/<td>/g, () => `<td data-label="${heads[i++] ?? ''}">`);
  });
}

/** The tokens of a text → HTML. */
function draw(html) {
  return html
    .replace(/\[\[clip ([a-z-]+)\|([^\]]+)\]\]/g, (all, name, what) => `<figure class="shot clip-frame guide-shot"><video class="clip" muted loop playsinline preload="none" width="1280" height="800" data-poster="/assets/launcher/clips/${name}-poster.webp" aria-label="Nagranie z launchera: ${attr(what)}"><source src="/assets/launcher/clips/${name}.webm" type="video/webm"><source src="/assets/launcher/clips/${name}.mp4" type="video/mp4"></video><button class="clip-toggle" type="button" hidden><span class="sr-only">Zatrzymaj nagranie</span></button></figure>`)
    .replace(/\[\[pic ([\w./-]+)\|([^|\]]+)(?:\|([^\]]+))?\]\]/g, (all, file, what, caption) => `<figure class="shot guide-shot"><img src="/assets/launcher/${file}" alt="${attr(what)}" loading="lazy" decoding="async">${caption ? `<figcaption>${caption.trim()}</figcaption>` : ''}</figure>`)
    .replace(/\[\[hammer ([^\]]+)\]\]/g, (all, heading) => `<aside class="guide-box hammer"><p class="guide-box-label"><i class="logo-mark" aria-hidden="true"></i>W Hammer Launcherze</p><h3>${heading.trim()}</h3>`)
    .replace(/\[\[\/hammer\]\]/g, '</aside>')
    .replace(/\[\[tip\]\]/g, `<div class="guide-box tip">${ico('spark')}<div>`)
    .replace(/\[\[warn\]\]/g, `<div class="guide-box warn">${ico('shield')}<div>`)
    .replace(/\[\[\/(?:tip|warn)\]\]/g, '</div></div>')
    .replace(/<table([^>]*)>([\s\S]*?)<\/table>/g, (all, attrs, inner) => `<div class="guide-table"><table${attrs}>${labelled(inner)}</table></div>`);
}

/** A text → its parts, each beginning with an <h2 id="…">: [{ id, title, html }]. */
function partsOf(html) {
  const marks = [...html.matchAll(/<h2 id="([a-z0-9-]+)">([\s\S]*?)<\/h2>/g)];
  return marks.map((m, i) => ({ id: m[1], title: m[2].trim(), html: html.slice(m.index + m[0].length, marks[i + 1]?.index ?? html.length).trim() }));
}

/** One guide as a card (the list, „Czytaj dalej”). */
function card(g, extra = '', picture = '') {
  return `<a class="guide-card${extra}" href="{{base}}/poradniki/${g.slug}">${picture ? `<span class="guide-card-pic" aria-hidden="true"><img src="/assets/launcher/${picture}" alt="" loading="lazy" decoding="async"></span>` : ''}<span class="ti">${ico(g.icon)}</span><span class="guide-card-text"><b>${g.title}</b><span>${g.card}</span></span><span class="guide-card-foot"><span>${minutesOf(read(g.slug))} min czytania</span><span class="go-arrow" aria-hidden="true">${ico('arrow')}</span></span></a>`;
}

/** What goes into <main> on /poradniki, in place of <!--guides-->. */
function listHtml() {
  return glue(
    GROUPS.map((group) => `<section class="guide-group n${GUIDES.filter((g) => g.group === group.id).length}" id="${group.id}" aria-labelledby="grupa-${group.id}">
        <header class="guide-group-head reveal"><span class="ti">${ico(group.icon)}</span><div><h2 id="grupa-${group.id}">${group.name}</h2><p>${group.text}</p></div></header>
        <div class="guide-cards">${GUIDES.filter((g) => g.group === group.id).map((g) => card(g, g.picture ? ' reveal big' : ' reveal', g.picture)).join('')}</div>
      </section>`).join('\n      '),
  );
}

/** Three guides for the start page – what most people look for. */
const TOP = ['jak-zwiekszyc-fps-w-minecrafcie', 'ile-ram-do-minecrafta', 'minecraft-sie-nie-wlacza'];
const topHtml = () => glue(TOP.map((slug) => card(guide(slug), ' reveal')).join(''));

/** The whole <main> of one guide. */
function pageHtml(g) {
  const source = read(g.slug);
  const parts = partsOf(source);
  const group = GROUPS.find((x) => x.id === g.group);
  const toc = parts.map((p) => `<li><a href="#${p.id}">${p.title}</a></li>`).join('');
  return glue(`  <section class="page-top guide-top" aria-labelledby="page-h">
    <div class="page-bg" aria-hidden="true"></div>
    <div class="wrap">
      <nav class="crumbs" aria-label="Gdzie jesteś"><a href="{{base}}/poradniki">Poradniki</a>${ico('chevron')}<a href="{{base}}/poradniki#${group.id}">${group.name}</a></nav>
      <h1 id="page-h">${g.title}</h1>
      <p class="sub">${g.lead}</p>
      <p class="legal-meta"><span>${minutesOf(source)} min czytania</span><span>Sprawdzone <time datetime="${g.updated}">${dayText(g.updated)}</time></span></p>
    </div>
  </section>

  <section class="section first" aria-label="Treść poradnika">
    <div class="wrap guide-grid">
      <aside class="guide-side">
        <nav class="guide-toc" aria-labelledby="toc-h">
          <h2 id="toc-h">Spis treści</h2>
          <ol>${toc}</ol>
        </nav>
        <div class="guide-get">
          <i class="logo-mark" aria-hidden="true"></i>
          <b>Zrób to jednym kliknięciem</b>
          <p>Hammer Launcher sam dobierze mody, RAM i grafikę do Twojego komputera. Za darmo, na Windows 10 i 11.</p>
          <a class="btn primary dl" href="/download" data-download aria-disabled="true">Pobierz na Windows</a>
          <a class="guide-more" href="{{base}}/funkcje">Zobacz, co potrafi${ico('arrow')}</a>
        </div>
      </aside>
      <article class="guide">
        <div class="guide-short reveal"><h2>W skrócie</h2><ul class="checks">${g.short.map((line) => `<li>${ico('check')}<span>${line}</span></li>`).join('')}</ul></div>
${parts.map((p) => `        <section class="guide-part reveal" id="${p.id}" aria-labelledby="h-${p.id}"><h2 id="h-${p.id}">${p.title}</h2>
${draw(p.html)}</section>`).join('\n')}
        <div class="guide-ask reveal"><b>Dalej nie działa?</b><p>Napisz do nas – pomożemy, nawet jeśli nie używasz Hammer Launchera.</p><div class="cta"><a class="btn" href="#" data-discord target="_blank" rel="noopener" hidden>${ico('discord')}Zapytaj na Discordzie</a><a class="btn ghost" href="{{base}}/kontakt">Napisz przez formularz</a></div></div>
      </article>
    </div>
  </section>

  <section class="section" aria-labelledby="next-h">
    <div class="wrap">
      <h2 id="next-h">Czytaj dalej</h2>
      <div class="guide-cards three">${g.next.map((slug) => card(guide(slug), ' reveal')).join('')}</div>
      <p class="guide-all"><a class="btn ghost" href="{{base}}/poradniki">Wszystkie poradniki</a></p>
    </div>
  </section>
`);
}

const plain = (html) => html.replace(/<[^>]*>/g, '');
/** The page as a search engine reads it (schema.org: the article and the path to it) – data, not a script that runs. */
function headHtml(g, origin, base = '') {
  const url = `${origin}${base}/poradniki/${g.slug}`;
  const org = { '@type': 'Organization', name: 'Hammer Launcher', url: `${origin}${base || '/'}`, logo: { '@type': 'ImageObject', url: `${origin}/assets/launcher/logo-app.png` } };
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'TechArticle', headline: g.title, description: g.description, inLanguage: 'pl', datePublished: g.published ?? g.updated, dateModified: g.updated, mainEntityOfPage: url, image: `${origin}/assets/launcher/og.jpg`, author: org, publisher: org, abstract: g.short.map(plain).join(' ') },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Poradniki', item: `${origin}${base}/poradniki` }, { '@type': 'ListItem', position: 2, name: g.title, item: url }] },
    ],
  };
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

module.exports = { GUIDES, GROUPS, DIR, guide, listHtml, topHtml, pageHtml, headHtml, partsOf, minutesOf, glue };
