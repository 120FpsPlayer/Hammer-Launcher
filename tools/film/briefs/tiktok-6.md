# TikTok #6 – „+1 DZIEŃ HAMMER+ ZA ZNAJOMEGO”: the referral programme, as hard-hitting as #4 and #5

## Who and why
Same owner, same launcher. Today is **Friday 4 December 2026**; Hammer Launcher's official start is still **Sunday
6 December** (Mikołajki in Poland). His words for this one: „nowy filmik na tiktoka, zrób że od dziś za każde
zaproszenie = 1 dzień Hammer+, i coś zrób crazy i dowalonego jak zawsze”. So: **announce the referral programme**,
starting today, with the same punch as #4 („HAMMER DROP”, drum & bass) and #5 („WŁĄCZ HAMMER CLIENT”, phonk).
Format: TikTok (vertical), with a cover.

## Starting point
Your whole pipeline is here: the scratch folder – read `README.md` first (it covers #4 and #5:
`render/engine.js` with the 3D voxel hammer, glass, floating windows, kinetic type, sparks, the finishing shader;
`render.js --film=…`; `audio.py` / `audio5.py`; `rec-launcher.js`; `build.sh`, `review.sh`, `phone-sheet.py`,
`cover-check.py`, `audio-check.py`; the takes in `takes/` – real launcher recordings `takes/launcher/{graj,opt,mody,
skorka,motywy}` and real game clips `takes/clips/…`). Reuse everything; keep #4's and #5's files intact (new
`render/film6.js` + `film6.html`, a new audio script, new output names). Everything in `briefs/tiktok-4.md` still holds
unless this file says otherwise: 1080×1920, 60 fps, H.264 High + AAC, about −14 LUFS, true peak ≤ −1 dBTP; TikTok
safe zones (text inside x 130–950, y 230–1230; below y 780 nothing wider than x 130–810); privacy (no hardware names,
usernames, paths, e-mails, tool or model names anywhere, metadata included); the repo checkout is
**read-only** (PUBLIC on GitHub – never change, commit or push it; copy what you need); never create, replace or work
around signing keys; self-review with contact sheets, the phone sheet and the cover check.

## The facts – the video must say only what is true
From the code (`hammershop-bot/src/web/referrals.js`, `src/features/referrals.js`, `web/pages/polecaj.html`):
- **„Zaproś znajomego”**: on the launcher's website, page **hammerclient.com/polecaj**, you sign in with Discord and get
  your **personal link** (`hammerclient.com/r/<kod>`).
- A friend **downloads Hammer Launcher from your link and signs in in it with their Minecraft account** → you get
  **1 day of Hammer+ for free – for every such friend**. The site's own words: „Dni się sumują: 10 znajomych to 10 dni.”
- The reward code comes as a **message from the bot on Discord**; the launcher picks it up by itself (or „Hammer+ →
  Mam kod”). With Hammer+ already running, the day is added onto it.
- Conditions (small print / caption, not the headline): the friend is new to the site, their Discord account is at
  least 30 days old, each friend and each Minecraft account counts once, a real (bought) Minecraft account is needed.
- Do **not** say „bez limitu” (codes are capped at 10 years) – „dni się sumują” is the true way to say it. Do not
  promise anything the programme does not do (no money, no ranks for inviting, no other rewards).
- **„Od dziś”** is the owner's word – use it. The launcher itself is **free**; Hammer+ is the paid extra, it gives
  **no advantage in the game**.
- What Hammer+ gives (same list as the website and the Discord card): animated launcher themes (e.g. Nether, End), own
  colours and backgrounds; own background of the in-game menu; **animated capes** (płomień, iskry, fale…) and **extras
  on the character: wings, halo, hats** – visible to players with Hammer Client; the **Hammer+ badge** before the nick
  in Tab; the **💎 Hammer+ role** on the Discord; **world backups** (yesterday's version back in one click); **cloud**
  (launcher settings on every computer); a library of 200 skins and skin sets.

## Footage you can use (all real)
- `takes/launcher/skorka` – the launcher's 3D skin preview with Hammer+ cosmetics (capes, wings, halo, hats): the
  best shot for „what you get”. `takes/launcher/motywy` – the animated themes. Both show Hammer+ things, so the word
  „Hammer+” is on those shots.
- **The launcher's own „Zaproś znajomego” card** (Hammer+ page – `hammer-launcher/src/renderer/views/plus.js`,
  `referralCard`; the preview mock in `scripts/preview.js` has `api.referral`): record it with your `rec-launcher.js`
  approach if it adds a real „this is where it is” moment.
- **The website's /polecaj page** (`hammershop-bot/web/pages/polecaj.html`, served by the bot's web server – see how
  `hammershop-bot/test/status.test.js` starts `createWebServer` locally): you may record it in Chromium with its API
  answers faked through Playwright routing (signed in, link `https://hammerclient.com/r/TWOJKOD` or similar – no real
  user, no real code). Any numbers you show there (invited / earned days) are an example: either keep them at zero
  and animate the idea in motion graphics, or label the shot „przykład”.
- Game clips in `takes/clips/` (canyon, cherry, village, sunset, freelook, zoom…) for energy between the launcher shots.
  The rules of #4/#5 stay: no FPS numbers on screen, Hammer+ is never switched on in the game (cosmetics are shown only
  through the launcher's preview), no version numbers, no usernames.
- No real people's skins or names as „friends”: friends are drawn icons / generic voxel heads in motion graphics.

## The video (improve the concept where you see something stronger – keep it a trailer that hits)
**18–24 s.** Polish, teenage-gamer tone, correct diacritics, works with the sound off. The core equation – **ZAPROŚ
ZNAJOMEGO = +1 DZIEŃ HAMMER+** – is readable on screen by second 3 at the latest and again on the end card.

1. **Hook, 0–1.5 s.** Stop the scroll. One idea: a voxel gift box (December, Mikołajki in two days) – the 3D hammer
   smashes it, it bursts into sparks, snow and confetti, and „+1 DZIEŃ HAMMER+” slams out of it. Headline e.g.
   „HAMMER+ ZA DARMO?” → „OD DZIŚ.” Or something stronger.
2. **How it works, ~1.5–7 s – three beats, three hits:** „1. WYŚLIJ LINK” → „2. ZNAJOMY POBIERA I SIĘ LOGUJE” →
   „3. +1 DZIEŃ HAMMER+ DLA CIEBIE” – real launcher / website shots in 3D-tilted floating windows where they help,
   kinetic type, a cursor that copies the link, the bot's reward as a stylised notification (your own design – do not
   imitate Discord's interface; never show a readable code).
3. **The multiplier, ~7–11 s:** friend icons pop in on the beat, a counter slams +1 +1 +1 … into **„10 ZNAJOMYCH =
   10 DNI”** / „DNI SIĘ SUMUJĄ”. Speed up into a build.
4. **What you get, ~11–16 s:** a fast montage of real Hammer+ footage – PELERYNY · SKRZYDŁA · AUREOLE (skorka) ·
   RUCHOME MOTYWY (motywy) – plus short word hits for the rest (KOPIE ŚWIATÓW · CHMURA · ZNACZEK W TAB) if they fit.
   „Hammer+” visible on these shots. Into the second, bigger hammer hit.
5. **End card, at least 4 s, calm enough to read:** big „ZAPROŚ ZNAJOMYCH”, the link **hammerclient.com/polecaj**,
   „Dołącz do naszego Discorda 👉 link na naszej stronie w bio” with the Discord mark (as in #4/#5), a small line
   „Start launchera: 6 grudnia” and a small line with the main condition („Znajomy pobiera launcher z Twojego linku
   i loguje się w nim”). Something keeps moving; the last half second loops back into the hook.

A light winter touch is welcome (the launcher, the client and the Discord are in their Christmas look right now:
snow, a gift) – it must not turn into a Christmas card; it is still a hard trailer.

**Music:** compose a new track in code, clearly different from #4 (drum & bass, 171.43 BPM) and #5 (Brazilian phonk,
128.57 BPM) – e.g. **jersey club** (~140 BPM, the bouncing kick pattern, chopped synth stabs, your own FX – no
samples, no voices) or **hardstyle** (~150 BPM, distorted kick, reverse bass), with an optional synthesised
sleigh-bell layer as a December wink. Every cut and hit lands on the grid; the grid constants in the film and the
audio script must match.

## Deliverables (in the scratch folder)
- `hammer-launcher-tiktok-6.mp4`
- `hammer-launcher-tiktok-6-okladka.jpg` – the cover style the owner likes (full-bleed picture, huge outlined
  Montserrat 900 headline in white + yellow, tilted orange sticker, hammer + name near the bottom of the 3:4 crop):
  e.g. headline „+1 DZIEŃ ZA ZNAJOMEGO” or „HAMMER+ ZA DARMO?”, sticker „OD DZIŚ”
- `hammer-launcher-tiktok-6-telefon.jpg`, `hammer-launcher-tiktok-6-okladka-kontrola.jpg` (as in #4/#5)
- the Polish post caption (od dziś, +1 dzień Hammer+ za każdego znajomego, the main condition, hammerclient.com/polecaj
  / link w bio, start 6 grudnia) + 6–8 hashtags
- update `README.md` with a short „TikTok #6” section (new files, anything new you recorded)

## Working rules
- Get the hook, one „how it works” shot and the end card working early, then the rest. Watch your own output
  (contact sheets every ~0.25 s, the phone sheet, the cover check) and fix what is cramped, cut off, unreadable, off
  the beat or dull. Listen with numbers: loudness, true peak, no clipping.
- Reuse the takes; re-record only what the film really needs. Do not delete earlier films' files or takes.
- Final message = the same kind of report as #4/#5: concept in two lines, shot list with timings, what is real footage
  and what is motion graphics, what did not work, file paths (absolute), caption and hashtags.
