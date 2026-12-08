# TikTok #9 – „TWÓJ SERWER. WSZĘDZIE.”: partnerships – a partner's server in the launcher, on Discord and on the website

## Who and why
Same owner, same launcher. Today is **Tuesday 8 December 2026**; Hammer Launcher premiered on 6 December. His words:
„zrób mi tiktoka, teraz o tym, że robimy partnerstwa, że jak widać twój serwer w launcherze i na dc i na stronie, coś
dobrego zrób”. So: **announce that Hammer Launcher takes partner servers** and show, with real footage, the three places
a partner's server appears – **the launcher („Polecane serwery”), our Discord (its own channel + card) and the website
(hammerclient.com/partnerzy)** – then tell server owners how to apply. The audience: people who run a Minecraft or
Discord server (often teens), and players. Same punch as #4 („HAMMER DROP”), #5 („WŁĄCZ HAMMER CLIENT”), #6 („+1 DZIEŃ
ZA ZNAJOMEGO”), #8 (giveaway). Format: TikTok (vertical), with a cover.

## Starting point
Your folder is the scratch copy of the pipeline: `/tmp/claude-0/-home-user-ironfront/74a3d6d2-4947-5fca-a8ba-2e680893065b/scratchpad/film9` (a copy of the repo's `tools/film`, with `node_modules`).
Read its `README.md` and the briefs `tiktok-4.md`, `tiktok-6.md`, `tiktok-8.md` first – everything there still holds
unless this file says otherwise (format, loudness, safe zones, privacy, honesty, self-review, cover style).
**The container is fresh: no takes, no frames** – only the scripts, `assets/` (fonts, logo, the Discord mark) and
`node_modules`. Make new files (`render/film9.js`, `render/film9.html`, `audio9.py`, `rec-launcher9.js`, `rec-site9.js`,
new output names); keep the files of #4–#8 intact. `render.js` needs a `--film=9` entry. Film #8 (`render/film8.js`,
`audio8.py`, `rec-launcher8.js`, `rec-site8.js`) is the newest relative: copy its helpers (hammer, glass, windows,
stickers, finishing, end card, the Discord mark) instead of starting from scratch.
The repo checkout `/home/user/ironfront` is **read-only** for you (PUBLIC on GitHub – never change, commit or push it).
Copy what you need: fresh copies of `hammer-launcher` and `hammershop-bot` into `work/src9/` for the recordings (as #8
did in `work/src8/`; `npm ci` there if a recording needs the bot's modules – or symlink the repo's `node_modules`).
Machine: 4 cores, 15 GB RAM, no GPU; Playwright + Chromium preinstalled (`require('playwright')`, never install it);
ffmpeg, python3 (numpy, scipy, Pillow, pyloudnorm), node 22, Noto Color Emoji is installed.

## The facts – verified in the code; the video says only what is true
How a partnership works (`hammershop-bot/src/features/partners.js`, `featured.js`, `partnerrole.js`,
`src/builder/content.launcher.js` → `partnerships`, `src/web/pages.js` → `partnerCards`):
- A partnership is **Discord, Minecraft or both** („Discord + Minecraft”). The team adds it in the admin panel.
- **Launcher:** a partner's Minecraft server goes on the launcher's **„Polecane serwery”** list with the tag
  **„partner”**: on the **Graj** (home) screen a strip „Polecane serwery” (up to three servers, each with **„Graj”**),
  and on the **Serwery** page a card „Polecane serwery · wybiera Hammer Launcher” with a tile per server – name, short
  description, tags, the address, **„Dodaj”** (adds it to the instance's server list) and **„Graj”** (picks an instance
  and joins the server – one click). **No partner logo in the launcher** (the owner's wish – the tile has the generic
  server icon); the launcher pings the server and shows online / players – see privacy below.
  Code: `hammer-launcher/src/renderer/views/invite.js` (`featuredCard`, `featuredStrip`), `views/home.js`, `views/servers.js`.
- **Discord (our server):** the partner gets **its own read-only channel** in the category **🤝 PARTNERSTWA**, named in
  the server's style (`🤝┃` + small caps, see `channelName` in partners.js and `src/builder/style.js`), with a **card**:
  `# 🤝 <name>`, the description, `🎮 Serwer Minecraft: <address>`, „Ten serwer Minecraft znajdziesz też w Hammer
  Launcherze, w „Polecanych serwerach”.”, „Discord + Minecraft · partner Hammer Launcher od <date>” and the button
  **„Dołącz do serwera”**. New partnerships are **announced on #📢 ogłoszenia**. The people behind the partner server
  get the role **🤝 Partner** (listed on its own, above 💎 Hammer+; no extra permissions).
- **Website:** **hammerclient.com/partnerzy** – page „Współpraca / Partnerzy” („Serwery Discord i Minecraft, z którymi
  współpracujemy…”), one card per partner: logo (or the first letter when there is none), name, kind („Discord +
  Minecraft”), description, **„Dołącz na Discorda”**, „Adres serwera” with **„Kopiuj IP”** (the button turns into
  „Skopiowano!”). Under the cards: „Prowadzisz serwer i chcesz zostać naszym partnerem? Napisz do nas – w formularzu
  wybierz temat „Współpraca”.” The site's nav has „Partnerzy”.
- **How to become a partner** (the #współpraca text on Discord): 1. write to us – a ticket **🤝 Partnerstwo** on our
  Discord (#tickets), or the contact form on hammerclient.com (topic **„Współpraca”**); 2. tell us about your server:
  the Discord link or the Minecraft address and how many players you have; 3. we reply – when we agree, your server
  appears on our Discord and in the launcher (and on the website), and you get the role 🤝 Partner.
- **Do not claim** what the code does not say: no „za darmo” / prices, no conditions or requirements, no reach numbers
  („tysiące graczy”), no promised player counts, no „gwarantujemy”, no list of real partners, no number of partners.
  „Robimy partnerstwa”, „Twój serwer w launcherze, na Discordzie i na stronie”, „napisz do nas” are all true.

## The example partner – a placeholder, nobody real
Show ONE example partner whose name says it is the viewer's own: **„Twój Serwer”** – kind both, address
**`mc.twojserwer.pl`**, description e.g. „Tu będzie opis Twojego serwera: tryby, eventy, społeczność. Gracze Hammer
Launchera wejdą jednym kliknięciem.” (short – the launcher tile shows it on one line; the website shows it whole), tags
`partner`, `survival`, `eventy`. **No Minecraft version and no loader** (mc / loader null – no version chips anywhere).
Invite: a placeholder (`https://discord.gg/twojserwer`), never readable on screen. No other servers on the lists (the
mock's own examples – Hammer SMP, Skyblock, … – go away: `window.__featured = [the example]` in the launcher, the web
server's `hooks.partners.publicList` returns only the example). Make it unmistakable in the film that this is how
**your** server will look („TAK BĘDZIE WYGLĄDAŁ TWÓJ SERWER”, „TWÓJ SERWER” sticker, an arrow …).

## Footage you can use (record it all fresh – real UI, fake backend)
- **The launcher** – `rec-launcher9.js` from `rec-launcher8.js` (clock 8 Dec 2026 18:30, `work/src9/hammer-launcher`,
  the mock of `scripts/preview.js`, `page.clock.pauseAt(…)` after `clock.install`, `tutorialDone: true` so the
  Samouczek tour does not open). Takes, for example:
  `graj9` – the Graj screen with the „Polecane serwery” strip (Twój Serwer + „Graj”; the pointer goes to it and clicks
  „Graj” – the real instance question follows); `serwery9` – the Serwery page scrolled to „Polecane serwery · wybiera
  Hammer Launcher”, the pointer moves over the tile (tag „partner”, the address) and clicks „Graj” or „Dodaj” (the
  button turns into „Na liście” – a nice real moment). `marks.json` with the click frames. Check what the mock's
  `api.server.ping` answers and what the „Graj” flow shows.
- **The website** – `rec-site9.js` from `rec-site8.js` (`work/src9/hammershop-bot`, own empty data folder
  `work/site9-data`, no network, dummy token): `/partnerzy` at 1280×800 ×2 on the virtual clock (as #8) with
  `hooks.partners.publicList` answering the example partner – the page header, the card, the pointer clicks
  „Kopiuj IP” → „Skopiowano!”; maybe a slow scroll to the „Prowadzisz serwer…” line. A second short take at phone
  width (390 px) is welcome if it looks better in the vertical film. The footer (it carries the contact address) and
  any signed-in name stay hidden.
- **Discord – drawn, there is no way to film it here.** Draw it in the film's own style (a dark glass window like the
  floating windows of #4–#8, **not a pixel copy of Discord's app**): the Discord mark (`assets/img/discord.svg` /
  `discord-path.json`, as in #4–#8), a narrow channel list with the category „🤝 PARTNERSTWA”, `#współpraca` and the
  partner's channel (its real style name – compute it with the bot's `channelName` / `style.channelName`), and the
  card with **exactly the bot's text** for the example (see `card()` in partners.js; **no member-count line** – the
  example has no real Discord). Then the announcement in #📢 ogłoszenia and the role chip „🤝 Partner” can pop in as
  word hits. Say in the README that the Discord part is drawn from the bot's real card text.
- Also available: the website's quick launcher clips `hammershop-bot/web/public/assets/launcher/clips/*.mp4`
  (1280×800, graj / mody / motywy / skorka / optymalizacja) and `klient.jpg` (Hammer Client's menu) as short b-roll for
  „gracze Hammer Launchera” – optional.

## Privacy and honesty (as #4–#8)
- Launcher crops below the title bar (a developer's handle) and right of the sidebar (account, launcher version); the
  instance picker's game version and the „Nowy Minecraft …” banner blurred or left out (`masked()`).
- **No numbers that are not real:** the featured tile's „N graczy” (from the mock's ping) must not be readable – blur
  it or make the mock's ping not answer for that address; no member counts on the website or Discord card, no partner
  counts, no download counts.
- No e-mail addresses, no real invite codes, no usernames, nothing versioned.

## The video (improve the concept where you see something stronger – keep it a trailer that hits)
**18–25 s.** Polish, teen-gamer tone, correct diacritics (ą ć ę ł ń ó ś ź ż, „…”, –), works with the sound off. The
core message – **MASZ SERWER? → TWÓJ SERWER W LAUNCHERZE, NA DISCORDZIE I NA STRONIE** – is readable by second 2 and
again on the end card.

1. **Hook, 0–1.5 s.** Stop the scroll: e.g. „MASZ SERWER?” on glass – the 3D hammer smashes it – „WRZUCIMY GO
   WSZĘDZIE.” / „ROBIMY PARTNERSTWA 🤝”; or a voxel handshake (two generic blocky arms, nobody's character) clapping
   together with sparks. Or something stronger.
2. **1 · LAUNCHER, ~1.5–7 s:** the real „Polecane serwery” – Twój Serwer with the tag „partner”, the click on „Graj” /
   „Dodaj”; words: „POLECANE SERWERY W HAMMER LAUNCHERZE”, „GRACZE WCHODZĄ JEDNYM KLIKNIĘCIEM”.
3. **2 · DISCORD, ~7–12 s:** the drawn channel and card under 🤝 PARTNERSTWA, „Dołącz do serwera”; hits: „WŁASNY KANAŁ”,
   „OGŁOSZENIE NA #📢”, „RANGA 🤝 PARTNER”.
4. **3 · STRONA, ~12–16 s:** the real hammerclient.com/partnerzy card, „Kopiuj IP” → „Skopiowano!”; „HAMMERCLIENT.COM/PARTNERZY”.
5. **Recap + build-up → big hit, ~16–19 s:** the three places lock together (LAUNCHER · DISCORD · STRONA, three ticks or
   three windows snapping into a row) → „TWÓJ SERWER. WSZĘDZIE.”
6. **End card, at least 4 s, calm enough to read:** „ZOSTAŃ PARTNEREM 🤝”, „Napisz do nas: ticket 🤝 Partnerstwo na
   Discordzie 👉 link w bio” with the Discord mark (as in #4–#8), „albo hammerclient.com → Kontakt → Współpraca”,
   **hammerclient.com**. Something keeps moving; the last half second loops back into the hook.

The launcher, the client and the Discord are in their Christmas look right now: a light winter touch is welcome – it
must not turn into a Christmas card.

**Music:** compose a new track in code, clearly different from #4/#7 (drum & bass, 171.43 BPM), #5 (phonk, 128.57),
#6 (hardstyle, 150) and #8 (jersey club, 144) – e.g. **bass house / UK-garage-flavoured house at 133.33 BPM** (BEAT =
27 frames at 60 fps: swung shuffled hats, a growling bass that wobbles on the off-beats, organ-like stabs, a riser and
a proper drop on the recap) or **hybrid trap at 138.46 BPM** (BEAT = 26 frames, half-time, big brass-like stabs,
808s). Your own FX – no samples, no voices: whooshes on the transitions, clicks on the clicks, a deep hit on the title,
a „lock” clank on each of the three places. Every cut and hit on the grid; the grid constants of `film9.js` and
`audio9.py` must match. About −14 LUFS, true peak ≤ −1 dBTP after the AAC (see #8's limiter note), no clipping
(`audio-check.py`).

## Deliverables (in your folder)
- `hammer-launcher-tiktok-9.mp4` – 1080×1920, 60 fps (30 acceptable), H.264 High + AAC, `+faststart`
- `hammer-launcher-tiktok-9-okladka.jpg` – the cover style the owner likes (full-bleed picture, huge outlined
  Montserrat 900 headline in white + yellow, tilted orange sticker, hammer + name near the bottom of the 3:4 crop):
  e.g. headline „TWÓJ SERWER W LAUNCHERZE”, sticker „PARTNERSTWA”
- `hammer-launcher-tiktok-9-telefon.jpg`, `hammer-launcher-tiktok-9-okladka-kontrola.jpg` (as in #4–#8)
- the Polish post caption: a hook in the first line, the three places, how to apply (ticket 🤝 Partnerstwo on Discord –
  link w bio, or hammerclient.com → Kontakt → Współpraca), hammerclient.com, 4–6 hashtags (#minecraft #hammerlauncher
  #serwerminecraft #partnerstwo …) – in `caption-9.txt`
- update the folder's `README.md` with a short „TikTok #9” section (new files, what you recorded, what is drawn, the
  render commands)

## Working rules
- Get the hook, the launcher beat and the end card working early, then the rest. Watch your own output (contact sheets
  every ~0.25 s, the phone sheet, the cover check) and fix what is cramped, cut off, unreadable, off the beat or dull.
  Listen with numbers: loudness, true peak, no clipping.
- Do not upload or publish anything anywhere; the one who asked for this film reviews it and uploads the draft.
- Final message = the same kind of report as #4–#8: concept in two lines, shot list with timings, what is real footage
  and what is drawn, what did not work, file paths (absolute), the caption.
