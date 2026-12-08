# TikTok #8 – „GIVEAWAY: 10× HAMMER+ NA ZAWSZE”: the giveaway and its two goals, as hard-hitting as #4–#7

## Who and why
Same owner, same launcher. Today is **Tuesday 8 December 2026**; Hammer Launcher premiered on 6 December. His words:
„stwórz mi video na tiktoka, giveaway na 100 osób i 80 pobrań … no te ogłoszenie masz po prostu całe i zrób coś
dobrego”. So: **announce the giveaway** – 10× Hammer+ forever – that starts once the community reaches two goals, and
push the referral programme that helps reach them. Same punch as #4 („HAMMER DROP”), #5 („WŁĄCZ HAMMER CLIENT”),
#6 („+1 DZIEŃ ZA ZNAJOMEGO”). Format: TikTok (vertical), with a cover.

## Starting point
Your folder is the scratch copy of the pipeline: `/tmp/claude-0/-home-user-ironfront/74a3d6d2-4947-5fca-a8ba-2e680893065b/scratchpad/film8` (a copy of the repo's `tools/film`).
Read its `README.md` and `briefs/tiktok-4.md`, `tiktok-5.md`, `tiktok-6.md` first – everything there still holds
unless this file says otherwise (format, loudness, safe zones, privacy, honesty, self-review, cover style).
**The container is fresh: no takes, no frames, no node_modules** – only the scripts, `assets/` (fonts, logo, Discord
mark) and `takes/pets/` (see below). Run `npm i` in the folder (three, @fontsource/montserrat). Make new files
(`render/film8.js`, `render/film8.html`, `audio8.py`, new output names); keep the files of #4–#7 intact. `render.js`
may need a `--film=8` entry. Film #6 (`render/film6.js`, `audio6.py`) is the closest relative: the voxel gift that
bursts, snow, confetti, the drawn friends' heads that pop on the beat, counters, the notification card, the end card
– reuse and re-cut what fits instead of starting from scratch.
The repo checkout `/home/user/ironfront` is **read-only** for you (PUBLIC on GitHub – never change, commit or push it).
Copy what you need: fresh copies of `hammer-launcher` and `hammershop-bot` into `work/src8/` (as #6 did in
`work/src6/`) for the recordings. Machine: 4 cores, 15 GB RAM, no GPU; Playwright + Chromium preinstalled
(`require('playwright')`, never install it); ffmpeg, python3 (pip works), node 22.

## The announcement – the owner's text, the source of every fact
> **Hammer+ / Na zawsze / 10 zwycięzców**
> Witajcie Gracze! W celu dalszego rozwoju naszego serwera oraz społeczności chcemy ogłosić specjalny GIVEAWAY, w którym
> do wygrania będzie aż 10× HAMMER+ NA ZAWSZE! 🎁
> 📌 Aby konkurs mógł się odbyć, musimy osiągnąć następujące cele:
> * 👥 Minimum 100 osób na naszym serwerze Discord.
> * 📥 Minimum 80 pobrań Hammer Launchera.
> Po osiągnięciu obu progów oficjalnie rozpoczniemy giveaway i wyłonimy 10 zwycięzców, którzy otrzymają Hammer+ bez
> ograniczeń czasowych.
> 🎯 Dodatkowo – Hammer+ za zaproszenia! Pamiętajcie, że w Hammer Launcherze możecie zdobywać darmowe dni Hammer+ za
> polecanie launchera innym! Jak to działa? 1. Otwórz Hammer Launcher. 2. Przejdź do zakładki Hammer+ → Mój link
> polecający. 3. Skopiuj swój indywidualny link i udostępnij go znajomym. 4. Gdy ktoś zainstaluje Hammer Launcher za
> pomocą Twojego linku i zaloguje się, otrzymasz 1 dzień Hammer+ za darmo! Przykładowo: 1 zaproszona osoba = 1 dzień
> Hammer+ · 5 zaproszonych osób = 5 dni · 10 zaproszonych osób = 10 dni. Nie ma lepszego sposobu na zdobywanie
> darmowego Hammer+! 🔥 Liczymy na Wasze wsparcie. Zapraszajcie znajomych i pomóżcie nam rozwijać społeczność Hammer!

## The facts – the video says only what is true
- **Prize: 10× Hammer+ NA ZAWSZE, 10 zwycięzców** (one each). Hammer+ „na zawsze” is a real option of the bot's
  giveaways (Hammer+ length 0 = forever). Hammer+ is the paid extra of the free launcher and gives **no advantage in the
  game**.
- **The giveaway is not running yet.** It starts once BOTH goals are reached: **100 osób na Discordzie** AND **80
  pobrań Hammer Launchera**. Show the goals as goals – **no current numbers, no progress bar that looks filled, no
  invented counts** (the real numbers change by the hour and are not in this video). Locks that open, a gate, a
  checklist with two empty boxes, „CEL: 100” / „CEL: 80” – all fine.
- **Referral (verified in the code):** the launcher's **Hammer+** page has the card **„Zaproś znajomego”** – „+1 dzień
  Hammer+ za każdego znajomego, który pobierze launcher z Twojego linku i się w nim zaloguje.” / „Dni się sumują – 10
  znajomych to 10 dni Hammer+ za darmo.” – with the button **„Mój link polecający”**, which opens the website's page
  (hammerclient.com/launcher/polecaj) where the personal link is copied (`hammerclient.com/r/<kod>`). The friend
  downloads the launcher from that link and signs in → **+1 dzień Hammer+** for the one who invited. Each friend helps
  the goals too (a download, and a new person for the community). Do not say „bez limitu” for referral days; „dni się
  sumują” is the true way. No other rewards, no money.
- What Hammer+ gives (the launcher's own list, `hammer-launcher/src/renderer/views/plus.js` → `PERKS`): moving launcher
  themes and own colour, own backgrounds, world backups („powrót do wczoraj”), a 200-skin library and outfits, Hammer+
  capes and **moving capes, wings, halo, hats**, **a pet by your side** (Lisek walks on the ground; Smoczek, Duszek,
  Pszczółka, Młotek fly by the head), **emotes in the game**, the 💎 Hammer+ role on Discord, the Hammer+ badge in Tab,
  the cloud. Cosmetics are seen by players with Hammer Client on premium servers.

## Footage you can use (all real)
- **`takes/pets/`** – real Minecraft + Hammer Client recordings made in this session, 1366×768 (30 fps; `raw-emotki`
  20 fps): `raw-fox.mp4` / `raw-fox26.mp4` (Lisek follows the player: trots, hops onto blocks, swims, sits),
  `raw-dragon26.mp4` (Smoczek flying by the head), `raw-emotki.mp4` (emotes), `zwierzaki-realistyczne.mp4` (an edited
  1280×720 cut with captions burnt in – take only clean moments, or skip it). Landscape: use them in the 3D-tilted
  floating windows, or as a cropped full-bleed background where the picture allows. **Check every frame you use for
  anything personal or versioned** (chat lines, a nick, the F3 screen, a version string, a command) – crop, blur or
  skip. They are Hammer+ cosmetics: the word „Hammer+” is on those shots.
- **The launcher** – record fresh with `rec-launcher.js` / `rec-launcher6.js` (from `work/src8/hammer-launcher`, the mock
  of `scripts/preview.js`; read how #6 did it): the **Hammer+ page with the „Zaproś znajomego” card** and a click on
  „Mój link polecający” (the real „this is where it is” moment of the referral beat), `skorka` (the 3D skin preview
  with capes / wings / halo / hats – and the pet picker if the page has it now), `motywy` (moving themes). The site's
  quick clips `hammershop-bot/web/public/assets/launcher/clips/*.mp4` are 1280×800 – fine as a fallback.
- **The website's /polecaj page** – `rec-site6.js` (from `work/src8/hammershop-bot`, faked answers, link
  `https://hammerclient.com/r/TWOJKOD`, every number 0, signed-in name and footer hidden): the „Kopiuj” click + toast.
  The launcher's button opens `/launcher/polecaj` – use whichever path the bot serves for that page now.
- Nothing personal or versioned in any picture: launcher crops below the title bar and right of the sidebar, the game
  version in the instance picker blurred, no codes readable, no usernames, no e-mails, no hardware names.
- Friends / community members are drawn generic voxel heads (as in #6) – nobody real.

## The video (improve the concept where you see something stronger – keep it a trailer that hits)
**18–25 s.** Polish, teen-gamer tone, correct diacritics (ą ć ę ł ń ó ś ź ż, „…”, –), works with the sound off. The core
message – **GIVEAWAY: 10× HAMMER+ NA ZAWSZE** – is readable by second 2 at the latest and again on the end card; the
condition **100 OSÓB NA DISCORDZIE + 80 POBRAŃ** is unmistakable by the middle.

1. **Hook, 0–1.5 s.** Stop the scroll: e.g. the voxel gift (or a treasure chest) – the 3D hammer smashes it, it bursts
   into sparks and confetti and „10× HAMMER+” slams out, then „NA ZAWSZE” with an ∞. Headline e.g. „GIVEAWAY!” or
   „HAMMER+ NA ZAWSZE?”. Or something stronger.
2. **The prize, ~1.5–6 s:** „10 ZWYCIĘZCÓW” – ten trophies / gifts / crowns pop on the beat 1…10; „BEZ LIMITU CZASU”;
   a fast montage of what Hammer+ is – the pet (Lisek, Smoczek), emotes, capes / wings / halo (skorka), moving themes
   (motywy), short word hits for the rest – „Hammer+” visible.
3. **The goals, ~6–12 s:** „ALE NAJPIERW…” → two locks / gates: „👥 100 OSÓB NA DISCORDZIE” and „📥 80 POBRAŃ
   LAUNCHERA”; „OBA CELE = START GIVEAWAYA”. Build-up. No current counts.
4. **How you help, ~12–17 s:** „ZAPRASZAJ ZNAJOMYCH” – the real launcher shot: Hammer+ → „Zaproś znajomego” → „Mój link
   polecający” (cursor click), the website's „Kopiuj” + toast; drawn friends pop in; „+1 DZIEŃ HAMMER+ ZA KAŻDĄ OSOBĘ”,
   „1 = 1 · 5 = 5 · 10 = 10 DNI” / „DNI SIĘ SUMUJĄ”; each friend also brings the goals closer (say it in words, not with
   a fake counter). Into the big hit.
5. **End card, at least 4 s, calm enough to read:** big „GIVEAWAY · 10× HAMMER+ NA ZAWSZE”, the two goals as a short
   checklist („100 osób na Discordzie · 80 pobrań launchera”), „Dołącz do naszego Discorda 👉 link w bio” with the
   Discord mark (as in #4–#6), **hammerclient.com**, a small line „Zapraszaj znajomych: Hammer+ → Mój link polecający”.
   Something keeps moving; the last half second loops back into the hook.

The launcher, the client and the Discord are in their Christmas look right now: a light winter touch (snow, the gift)
is welcome – it must not turn into a Christmas card.

**Music:** compose a new track in code, clearly different from #4/#7 (drum & bass, 171.43 BPM), #5 (phonk, 128.57) and
#6 (hardstyle, 150) – e.g. **jersey club at 144 BPM** (BEAT = 25 frames at 60 fps: bouncing kick pattern, chopped synth
stabs, your own FX – no samples, no voices), or festival big-room / future bass with a proper drop for the reveal.
Optional sleigh-bell or glockenspiel layer as a December wink. Every cut and hit on the grid; the grid constants of
`film8.js` and `audio8.py` must match. About −14 LUFS, true peak ≤ −1 dBTP, no clipping (`audio-check.py`).

## Deliverables (in your folder)
- `hammer-launcher-tiktok-8.mp4` – 1080×1920, 60 fps (30 acceptable), H.264 High + AAC, `+faststart`
- `hammer-launcher-tiktok-8-okladka.jpg` – the cover style the owner likes (full-bleed picture, huge outlined Montserrat
  900 headline in white + yellow, tilted orange sticker, hammer + name near the bottom of the 3:4 crop): e.g. headline
  „10× HAMMER+ NA ZAWSZE”, sticker „GIVEAWAY”
- `hammer-launcher-tiktok-8-telefon.jpg`, `hammer-launcher-tiktok-8-okladka-kontrola.jpg` (as in #4–#6)
- the Polish post caption: a hook in the first line, the prize, the two goals, the referral (+1 dzień Hammer+ za
  znajomego, Hammer+ → Mój link polecający), „Discord – link w bio”, hammerclient.com, 4–6 hashtags (#minecraft
  #hammerlauncher #giveaway …) – in `caption-8.txt`
- update the folder's `README.md` with a short „TikTok #8” section (new files, what you recorded, the render commands)

## Working rules
- Get the hook, the goals beat and the end card working early, then the rest. Watch your own output (contact sheets
  every ~0.25 s, the phone sheet, the cover check) and fix what is cramped, cut off, unreadable, off the beat or dull.
  Listen with numbers: loudness, true peak, no clipping.
- Do not upload or publish anything anywhere; the one who asked for this film reviews it and uploads the draft.
- Final message = the same kind of report as #4–#6: concept in two lines, shot list with timings, what is real footage
  and what is motion graphics, what did not work, file paths (absolute), the caption.
