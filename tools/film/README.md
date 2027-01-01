# Film pipeline – Hammer Launcher TikTok #4 „HAMMER DROP”, #5 „WŁĄCZ HAMMER CLIENT” and #6 „+1 DZIEŃ ZA ZNAJOMEGO”

The first part describes #4; everything #5 adds is in the section „TikTok #5”, everything #6 adds in „TikTok #6” at
the end. The films build from this folder side by side: each has its own timeline, soundtrack, takes and output
folders and changes nothing of the others.

The scripts live here (tools/film/ in the repo); a film is made in a COPY of this folder outside the repo or in place – work/, takes/ and the outputs are git-ignored and never committed. Copies of `hammer-launcher` and
`hammer-client` are in `work/src/` (builds and `npm ci` happen there, never in the repo).

```
briefs/tiktok-4.md        the brief
render/film.js            THE FILM: timeline (13 bars of 84 frames, 171.43 BPM), every shot, texts, cuts, the cover
render/engine.js          drawing engine: 3D voxel hammer, glass shards, floating windows (three.js), kinetic type,
                          sparks / embers / speed lines (2D canvas), finishing shader (shake, zoom, split, blur, bloom)
render/film.html          the page the frames are rendered in
render.js                 renders frames with headless Chromium (4 in parallel)        → work/frames/
audio.py                  the whole soundtrack, synthesised in code                    → work/audio/track.wav
audio-check.py            loudness, true peak, level and balance per bar, spectrum picture
build.sh                  frames + sound → the mp4
review.sh, sheet.py       contact sheets of the whole film, one frame every 0.25 s     → work/review/
phone-sheet.py            frames with the TikTok interface drawn on top (safe-area check)
cover-check.py            cover JPG + the grid / phone check sheet
rec-launcher.js           records the launcher interface frame by frame                → takes/launcher/<clip>/
mc.js, mc-start.sh        installs / starts real Minecraft + Hammer Client through the launcher's own services
mcdrive.py, mc-takes.py   drives the game (keys, mouse, commands) and films the slow-motion takes → takes/raw/
mc-panel-take.py          the real-time take of Hammer Client's menu and module panel
mcx.sh                    shell helpers for scouting by hand (source mcx.sh; mc_cmd "time set 1000"; mc_shot x.png)
mc-hud-config.py          Hammer Client's HUD placed inside TikTok's safe area, no FPS counter
mc-convert.sh             slow-motion takes → 60 fps frames                            → takes/clips/<name>/
world-server.sh, worldmap.py, flightplan.py   the film world: generated once, height maps, flight paths
takes/                    raw recordings (raw/), game clips as frames (clips/), launcher clips (launcher/)
```

## One-time setup (a fresh machine)
```
apt-get install -y openjdk-25-jdk-headless xdotool x11-utils     # Loom needs Java 25 to build the mod
pip install numpy scipy Pillow nbtlib python-xlib pyloudnorm
npm i                                                            # three, @fontsource/montserrat (fonts → assets/fonts)
cp -r ../../hammer-client ../../hammer-launcher work/src/      # from tools/film/
(cd work/src/hammer-launcher && ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci)
work/build-mod.sh 1.21.1          # ./gradlew dist for one game version; Maven Central answers 429 at times – it retries
OPTIMIZED=1 node mc.js prepare    # downloads the game, Fabric, the launcher's performance mods, Hammer Client → work/mc
```
Playwright with Chromium is preinstalled (`require('playwright')`); never install it.

## The launcher (real interface, fake backend)
`node rec-launcher.js [graj opt mody skorka motywy]` – runs `work/src/hammer-launcher/src/renderer` in Chromium with
the mock of `scripts/preview.js`, patched like the website's recorder: the real version number, no „wystartował”
news, no member counts, no FPS test results; on Optymalizacja the row with processor / graphics card names is
scrolled away and the one „2–3×” figure is blurred. Recording is in **virtual time**: Playwright's clock drives
timers / requestAnimationFrame and every CSS animation is stepped by hand, 1/60 s per screenshot → 60 fps, sharp,
2560×1600 (the skin page 3840×3300). `marks.json` next to the frames says at which frame each click happened.

## The game (real Minecraft 1.21.1 + Hammer Client, software OpenGL)
1. World, once: `./world-server.sh` (Mojang server jar, seed 6122026) → `locate`, `forceload` to pre-generate →
   copy `work/server/world` to `<instance>/saves/Film`, set `allowCommands` (nbtlib). `worldmap.py` reads the height
   maps from the region files, `flightplan.py` simulates the flying physics to get a yaw schedule for a path.
2. `python3 mc-hud-config.py <instance>/config/hammerclient.json`, then `./mc-start.sh Film` (Xvfb :77, 720×1280
   window; `mc-start.sh ""` = main menu). `options.txt`: `mouseSensitivity:0.0`, `fov:1.0`, `pauseOnLostFocus:false`.
   The launcher's Dynamic FPS mod is moved to `work/mods-off/` (it stops rendering in an unfocused window).
3. Slow motion: `DISPLAY=:77 python3 mc-takes.py canyon cherry village sunset` – `/tick rate 1` (the world runs 20×
   slower), the screen is recorded at 15 fps and `./mc-convert.sh <name>` averages every 5 frames into one →
   smooth 60 fps with natural motion blur. Mouse turns are replayed 20× slower. **The smooth picture comes from
   this trick, not from the machine – the film therefore shows no FPS numbers at all.**
4. Real time: `DISPLAY=:77 python3 mc-panel-take.py` in the main menu (≈45 fps there) – Hammer Client's menu and
   module panel; the mouse path is logged and the film draws the cursor.
Cosmetics in the game need a signed Hammer+ code (the key is not here and must not be replaced): they are shown in
the launcher's own 3D preview („Skórka”), with the word „Hammer+” on the shot.

## Render and mix
```
python3 audio.py && python3 audio-check.py      # track.wav, about -14 LUFS, true peak below -1 dBTP
node render.js                                  # all 1092 frames (≈3 min); --frames=0,21,672 or --every=15 for stills
./review.sh                                     # look at work/review/sheet-*.jpg
./build.sh                                      # hammer-launcher-tiktok-4.mp4
node render.js --cover && python3 cover-check.py
python3 phone-sheet.py hammer-launcher-tiktok-4-telefon.jpg work/frames/f00048.jpg …
```
A new film = a new `render/film.js` (shots are small functions of the frame number) and a new arrangement in
`audio.py`; the grid constants (BEAT = 21 frames, hits, cuts) must match in both. Click sounds: `work/clicks.json`.
Safe area: text inside x 130–950, y 230–1230; below y 780 nothing wider than x 130–810.

# TikTok #5 – „WŁĄCZ HAMMER CLIENT” (Hammer Client's modules, filmed in the game)

```
briefs/tiktok-5.md        the brief
render/film5.js           THE FILM #5: 12 bars of 112 frames (BEAT = 28 frames, 128.57 BPM) = 1344 frames = 22.4 s;
                          every shot, the 3D switch of the hook, the HUD fly-in, texts, cuts, the cover
render/film5.html         its page; render/engine.js is shared with #4 and unchanged
render.js --film=5        renders #5: frames → work/frames5/, stills → work/stills5/, cover → work/cover5.png
audio5.py                 the soundtrack of #5 (Brazilian-phonk style; imports the building blocks of audio.py)
                          → work/audio/track5.wav;  work/audio5-stems.py prints the level of every stem per band
mc.js --clock=0.04        starts the game with its whole clock slowed 25× (libfaketime), see below
mc5.py                    the driver of the slow-clock takes: keys, mouse, commands, screen recording, mouse log
mc5-takes.py              the takes: cave zoom hook freelook waypoints daytime editor (one function each)
mc5-panel-take.py         the module panel take (1920×1080 window)
mc-convert5.sh            slow-clock recordings → 60 fps frames (average of 5 grabs; PICK=1 = one sharp grab)
mc-hud-config5.py         nine HUD profiles in one config (Domyślny, Czysty, Zwiad, Ciemno, Jasno, four times of day)
mc-waypoints5.py          the four waypoints of the „WAYPOINTY” shot
strip.py, scout.sh        strips of take frames / scouting screenshots → work/probe/
```
`build.sh`, `review.sh`, `cover-check.py` and `audio-check.py` take the film's files as arguments; without arguments
they still build #4.

## How a module shot is recorded (the slow clock)
The machine renders the game in software, far too slowly for 60 fps – and `/tick rate` (used for #4) slows only the
world, not the mod's own animations (zoom easing, the panel's switches, the HUD editor). So for #5 the **whole
game process** runs on a slowed clock: `apt-get install -y faketime`, and `mc.js --clock=0.04` starts Java with
`LD_PRELOAD=libfaketime` and `FAKETIME="+0 x0.04"` (25× slower). World, mod animations, menus – everything is in
the same slow motion and stays in sync.
1. Config (only while the game is stopped): `python3 mc-hud-config5.py <instance>/config/hammerclient.json` and
   `python3 mc-waypoints5.py <instance>/config/hammerclient/waypoints.json` (the mod reads both at start).
   No FPS counter, FPS graph, RAM, TPS or ping module in any profile; Hammer+ is never switched on.
2. `./mc-start.sh Film 1080 1920 0.04` (world, window width, height, clock; about two minutes to load;
   `pkill -f "Xvfb :77"` first when the window size changes – the panel take needs `1920 1080`).
3. `DISPLAY=:77 python3 mc5-takes.py <take> …` – a take is a small script in **game seconds**: `mc.play(until,
   yaw_rate, pitch_rate, events=[(t, action), …])` holds keys, turns the mouse and fires events at exact game
   times; `mc5.py` stretches everything by 25. Profiles are switched in the mod's own panel (`mc.profile(i)`),
   the field of view in the game's options (`fov()`), the HUD with the mod's own key (`set_hud()` looks at the
   screen first). The screen is grabbed at 12 fps real time = 300 grabs per game second, lossless.
   X key auto-repeat is switched off (a long hold must stay one key press), the chat is cleared before each take.
4. `./mc-convert5.sh <take>` – every five grabs are averaged into one frame → 60 fps with natural motion blur →
   `takes/clips/<take>/0001.jpg …`. For the panel take `PICK=1 ./mc-convert5.sh panel5` (scrolling text must
   stay sharp). `python3 strip.py <take> <first> <step> <count>` makes a strip to find the frame numbers.
5. The mouse pointer is not in the recordings (`-draw_mouse 0`): `takes/raw/<take>-mouse.json` logs it in game
   seconds and the film draws the pointer and the click rings itself (editor and panel shots).
Stop the game with Esc (it saves), then `kill -9` the Java process – a normal exit takes minutes on the slow clock.
**As in #4: the smooth picture comes from this trick, so the film shows no FPS numbers.**

Takes used by the film: `hook` (HUD hidden with the mod's key → H → run, jump, elytra, rocket), `zoom`, `freelook`
(profile „Czysty”, field of view 70°), `waypoints` (70°), `editor`, `panel5`, `cave-dark` / `cave-bright`,
`time-noon` / `time-sunrise` / `time-night`. `freelook-hud` (the same flight with the whole HUD) is the cover's
picture. Not used: `time-sunset` (looks like noon).

## What is real and what is drawn in #5
Every game picture is a recording of the real game with the real mod. Drawn on top: headlines, captions, key caps,
the hammer, the big switch, sparks, the frames of the two floating windows, the mouse pointer. In the hook the HUD
modules that fly in are cut-outs of the recording itself (the same take, a second later) and land exactly where
they really are; from frame 84 on it is the untouched recording. The counter in the „55 MODUŁÓW” shot is the
panel's own line „Włączone: N z 55”, enlarged and brightened.

## Render and mix #5
```
python3 audio5.py && python3 audio-check.py work/audio/track5.wav 1.866667
node render.js --film=5                         # all 1344 frames (≈3 min); --frames=… / --every=15 → work/stills5
./review.sh work/frames5 1344 work/review5      # look at work/review5/sheet-*.jpg
./build.sh hammer-launcher-tiktok-5 work/frames5 work/audio/track5.wav "Hammer Client – start 6 grudnia"
node render.js --film=5 --cover && python3 cover-check.py hammer-launcher-tiktok-5 work/cover5.png
python3 phone-sheet.py hammer-launcher-tiktok-5-telefon.jpg work/frames5/f00010.jpg …
```
The grid constants of `render/film5.js` and `audio5.py` (BEAT = 28 frames, the hit at frame 28, the landings on the
16ths, the title hit at 896) must match.


# TikTok #6 – „+1 DZIEŃ HAMMER+ ZA ZNAJOMEGO” (the referral programme)
Brief: `briefs/tiktok-6.md`. 13 bars of 96 frames (150 BPM, hardstyle) = 1248 frames = 20.8 s. No new game footage:
the „how it works” beats are real recordings of the website's /polecaj page and of the launcher, the rest is motion
graphics plus the launcher takes of #4 (`skorka`, `motywy`).

```
render/film6.js, film6.html   THE FILM: timeline, shots, the voxel gift (an InstancedMesh that bursts), the drawn
                              friends (generic 8×8 voxel heads, nobody real), snow, confetti, the notification card
audio6.py                     the soundtrack (hardstyle in G minor, sleigh bells, glockenspiel)  → work/audio/track6.wav
rec-launcher6.js              launcher takes for #6 (a copy of rec-launcher.js, see below)    → takes/launcher/zaloguj, plus6, stills6
rec-site6.js                  the website's /polecaj page, frame by frame                   → takes/launcher/polecaj
work/src6/hammer-launcher,    fresh copies of the repo's launcher and bot (the repo is only read); the website runs
work/src6/hammershop-bot      in-process from the copy with its own empty data folder work/site6-data, no network
work/lsheet.py                landscape contact sheets for the launcher / website takes
```

## The new recordings
* `node rec-site6.js` – starts the bot's web server from `work/src6/hammershop-bot` on a free local port (dummy
  Discord token, `fetch` stubbed out, mail off) and records `/polecaj` at 1280×800 ×2 on the virtual clock (as
  rec-launcher.js). Playwright answers the three visitor calls itself: `/api/shop/session` (signed in, empty name),
  `/api/shop/store`, `/api/shop/referrals` (the example link `https://hammerclient.com/r/TWOJKOD`, every number 0).
  The signed-in name (`#who`) and the footer (it carries the contact address) are hidden. The pointer moves to
  „Kopiuj” and clicks at take frame 28; the page's own toast „Link skopiowany – wyślij go znajomemu.” follows.
  `--stills` → `work/probe/s6-polecaj*.png`.
* `node rec-launcher6.js <clip>` – the launcher from `work/src6/hammer-launcher` with the mock backend of
  rec-launcher.js, clock 4 Dec 2026 18:30. Changes: the version tag is hidden; Hammer+ (when on) ends on
  5 Dec 2026 18:30 – one day, as one friend gives; the referral status asks nothing; `zaloguj` starts with no account
  (the banner „Zaloguj się kontem Microsoft”, click at take frame 24, signed in about frame 30); `plus6` is the
  Hammer+ page with the „Zaproś znajomego” card, Hammer+ comes on at take frame 52 (frame 52 is the page
  re-rendering, empty – the film jumps over it). `node rec-launcher6.js --stills` → `work/probe/l6-*.png`; two of them
  were copied to `takes/launcher/stills6/` (`l6-plus-off.png`, `l6-plus-on-karta.png`: the perk rows of the Hammer+
  page used in the „what you get” word hits).
* Nothing personal or versioned in the picture: launcher crops start below the title bar (it carries a developer's
  handle) and right of the sidebar (account, launcher version); the game version in the instance picker
  („Minecraft 1.x · Fabric”) is blurred in the frame itself (`masked()` in film6.js). No code is ever readable: the
  notification card shows blurred bars.

## What is real and what is drawn in #6
Real: the /polecaj page and its „Kopiuj” click + toast (step 1), the launcher's sign-in banner and the click on
„Zaloguj się” (step 2), the launcher's Hammer+ page going from „Zaproś znajomego” to „Hammer+ jest aktywny ·
Aktywny do 5 grudnia 2026” (step 3), the skins / capes / wings / halo (#4's `skorka`), the moving themes (#4's
`motywy`), the perk rows „Kopie światów…”, „Chmura”, „Znaczek Hammer+ w grze”. Drawn: the gift, the hammer, the
friends' heads, the link chip, the download bar, the notification card (our own design, not any app's interface),
counters, headlines, captions, stickers, the end card.

## Render and mix #6
```
python3 audio6.py && python3 audio-check.py work/audio/track6.wav 1.6     # pictures: spectrum6.png, wave6.png
node render.js --film=6                         # all 1248 frames (≈11 min); --frames=… / --every=15 → work/stills6
./review.sh work/frames6 1248 work/review6      # look at work/review6/sheet-*.jpg
./build.sh hammer-launcher-tiktok-6 work/frames6 work/audio/track6.wav "Hammer+ za znajomego – od dziś"
node render.js --film=6 --cover && python3 cover-check.py hammer-launcher-tiktok-6 work/cover6.png
python3 phone-sheet.py hammer-launcher-tiktok-6-telefon.jpg work/frames6/f00080.jpg …
```
The grid constants of `render/film6.js` and `audio6.py` (BEAT = 24 frames, the gift bursts at frame 24, the
friends pop at `POPS`, the drop at 576, the big hit at 864, the loop from 1218) must match.



# TikTok #7 – „KONIEC NUDY” (the launcher promo of #4/#5 again, harder)
14 bars of 84 frames (171.43 BPM, the grid of #4) = 1176 frames = 19.6 s. No game footage: the launcher takes of
`rec-launcher.js` (`graj opt mody skorka motywy`, recorded fresh), Hammer Client's own menu (the website's
`klient.jpg`, copied to `takes/launcher/stills7/`), the hammer, the glass, kinetic type.
```
render/film7.js, film7.html   THE FILM: glass „NUDNY LAUNCHER?” → the hammer breaks it (frame 21) → „KONIEC NUDY.”,
                              montage bars 1–6, the recap bar 7 (a word every half beat), build-up bar 8, title hit
                              bar 9 (frame 756), end card bars 10–13, the loop from frame 1146
audio7.py                     #4's drum & bass blocks re-arranged for this grid, in G minor → work/audio/track7.wav
                              (click times: work/clicks7.json = [1.5167, 4.4, 6.31, 7.0, 7.35, 7.7, 8.05])
```
Privacy: every launcher picture is cropped below the title bar and right of the sidebar (`UICROP`); the instance's
game version and the „Nowy Minecraft …” banner are blurred (`masked()`); klient.jpg without the name and version line.
```
python3 audio7.py && python3 audio-check.py work/audio/track7.wav 1.4
node render.js --film=7                         # ≈4.5 min; --frames=… → work/stills7
./review.sh work/frames7 1176 work/review7
./build.sh hammer-launcher-tiktok-7 work/frames7 work/audio/track7.wav "Hammer Launcher – koniec nudy"
node render.js --film=7 --cover && python3 cover-check.py hammer-launcher-tiktok-7 work/cover7.png
python3 phone-sheet.py hammer-launcher-tiktok-7-telefon.jpg work/frames7/f00060.jpg …
```

# TikTok #8 – „GIVEAWAY: 10× HAMMER+ NA ZAWSZE” (the giveaway and its two goals)
Brief: `briefs/tiktok-8.md`. 14 bars of 100 frames (144 BPM, jersey club) = 1400 frames = 23.3 s. The hammer smashes
the gift („10× HAMMER+ NA ZAWSZE ∞”), ten crowns pop („10 ZWYCIĘZCÓW”), a montage of real Hammer+ footage (Lisek,
Smoczek, the emote wheel, capes and wings, moving themes), the tape stops into „ALE NAJPIERW…”: chains snap round the
gift and two voxel padlocks slam on – „CEL 1: 100 OSÓB NA DISCORDZIE”, „CEL 2: 80 POBRAŃ HAMMER LAUNCHERA”, the
checklist with two empty boxes, „OBA CELE = START GIVEAWAYA!”; the drop „ZAPRASZAJ ZNAJOMYCH” (real launcher +
website), „+1 DZIEŃ HAMMER+ ZA KAŻDĄ OSOBĘ” (1 / 5 / 10 friends), the big hit and the end card, the loop.
The goals are only goals: no current numbers, nothing filled, no counts.

```
render/film8.js, film8.html   THE FILM. The helpers it shares with #6 (gift, snow, confetti, heads, stickers, windows,
                              link chip, finishing) are copied in, so film6.js stays as it is; new: the padlocks and
                              chains (one InstancedMesh in the gift's units), the drawn ∞ (Montserrat has no glyph), the
                              pixel crowns, the checklist, the Discord / download marks, a drawn „→”
audio8.py                     the soundtrack (jersey club in D minor: bouncing kick X...X...X..X..X., claps, a spring
                              squeak, chopped „vowel” supersaw stabs – formant filters, no voices –, a clipped 808,
                              sleigh bells and glockenspiel; padlock clanks, a tape stop)    → work/audio/track8.wav
rec-launcher8.js              launcher takes for #8 (a copy of rec-launcher6.js)  → takes/launcher/plus8, skorka8, motywy8
rec-site8.js                  the website's /polecaj page (a copy of rec-site6.js) → takes/launcher/polecaj8
work/src8/hammer-launcher,    fresh copies of the repo's launcher and bot (the repo is only read), data in
work/src8/hammershop-bot      work/site8-data
takes/pets8/<clip>/00000.jpg  frames of the real game clips in takes/pets (Minecraft + Hammer Client, 1366×768):
                              for n in raw-fox raw-fox26 raw-dragon26 raw-emotki; do d=takes/pets8/${n#raw-};
                              mkdir -p $d; ffmpeg -v error -y -i takes/pets/$n.mp4 -q:v 2 -start_number 0 $d/%05d.jpg; done
work/psheet.py                numbered contact sheets of those frames (to pick moments and crops)
```

## The recordings of #8
* Both recorders now also call `page.clock.pauseAt(…)` right after `clock.install`: without it the page's own
  timers ran on in real time between the slow screenshots and the website's toast (5 s) was gone before it was filmed.
* `node rec-launcher8.js <clip>` (clock 8 Dec 2026 18:30, Hammer+ off, referral status asks nothing, opening a link
  does nothing): `plus8` – the Hammer+ page, the pointer goes to „Mój link polecający” on the „Zaproś znajomego” card
  and clicks at take frame 36 (90 frames); `skorka8` (3840×3300) – flame cape 18, angel wings 43, halo 68, Lisek 95,
  Smoczek 142; `motywy8` – themes nether 25, ocean 50, cherry 75, end 100, deep dark 125. `--stills` → `work/probe/l8-*.png`.
* `node rec-site8.js` – `/launcher/polecaj` (the path the launcher's button opens; it lands on /polecaj), link
  `https://hammerclient.com/r/TWOJKOD`, every number 0, the signed-in name and the footer hidden; „Kopiuj” at take
  frame 28, the page's toast „Link skopiowany – wyślij go znajomemu.” from frame ≈30 (101 frames).
* The game clips: Lisek `fox26` 330–355 (trots beside the player), Smoczek `dragon26` 152–177, the emote wheel
  `emotki` 38–62 („Taniec” picked) and the dance 92–104. No HUD in the pet clips; the emote crop
  `[383, 72, 600, 610]` leaves out the HUD (top left), the minimap (top right) and the hotbar.
* Privacy: launcher crops below the title bar (it carries a developer's handle) and right of the sidebar (account,
  version); in `motywy8` the instance's game version is blurred (`masked()`) and the „Nowy Minecraft …” banner is
  left out; the skin preview crop leaves out the account chip.

## What is real and what is drawn in #8
Real: Lisek and Smoczek following the player, the emote wheel and the dance (Minecraft + Hammer Client), the
launcher's skin preview with the flame cape and the angel wings, the moving themes, the launcher's Hammer+ page with
the „Zaproś znajomego” card and the click on „Mój link polecający”, the website's /polecaj card with the „Kopiuj”
click and its toast. Drawn: the gift, the hammer, the chains and padlocks, the crowns, the ∞, the friends' heads
(generic voxel heads, nobody real), the link chip, the checklist, headlines, captions, stickers, the end card.

## Render and mix #8
```
python3 audio8.py && python3 audio-check.py work/audio/track8.wav 1.666667   # limiter at -2.6 dB: the AAC of the film stays below -1 dBTP
node render.js --film=8                         # all 1400 frames (≈5 min); --frames=… / --every=15 → work/stills8
./review.sh work/frames8 1400 work/review8      # look at work/review8/sheet-*.jpg
./build.sh hammer-launcher-tiktok-8 work/frames8 work/audio/track8.wav "Giveaway – 10× Hammer+ na zawsze"
node render.js --film=8 --cover && python3 cover-check.py hammer-launcher-tiktok-8 work/cover8.png
python3 phone-sheet.py hammer-launcher-tiktok-8-telefon.jpg work/frames8/f00070.jpg …
```
The grid constants of `render/film8.js` and `audio8.py` must match: BEAT = 25 frames, the gift bursts at 25, „NA
ZAWSZE” 50 and the ∞ 62, the crowns at `POPS` (16ths of bar 1), the bars `S` (pets 200, more 300, „ALE NAJPIERW…”
400, goals 500 / 600, checklist 700, drop 800, website 900, days 1000, end 1100, loop 1370), the padlocks 450 / 475,
the clicks 850 / 925, the friends `FRIENDS`, the day groups `DAYS`, „DNI SIĘ SUMUJĄ” 1062.

# TikTok #9 – „TWÓJ SERWER. WSZĘDZIE.” (partnerships: one server, three places)
Brief: `briefs/tiktok-9.md`. 13 bars of 108 frames (133.33 BPM, bass house) = 1404 frames = 23.4 s. „MASZ SERWER?”
over a blurred launcher, the hammer smashes the glass: „ROBIMY PARTNERSTWA 🤝 / TWÓJ SERWER / W LAUNCHERZE · NA
DISCORDZIE · I NA STRONIE”. Then the three places one by one: ① the launcher (the Graj screen's „Polecane serwery”
strip, the click on „Graj” and the real invitation; the Serwery page's tile with the name and description framed, the
click on „Dodaj” → „Na liście”), ② Discord (the partner's own channel appears under 〔 🤝 PARTNERSTWA 〕, the card
builds up, the announcement on #📢┃ᴏɢᴌᴏꜱᴢᴇɴɪᴀ, the role 🤝 Partner), ③ the website (hammerclient.com/partnerzy on a
desktop, then on a phone with the click on „Kopiuj IP”). The drop locks the three together („JEDNO PARTNERSTWO / TRZY
MIEJSCA”), the big hit and the end card „ZOSTAŃ PARTNEREM 🤝 / TWÓJ SERWER. WSZĘDZIE.” with how to apply (ticket
„🤝 Partnerstwo” on Discord – link w bio, or hammerclient.com → Kontakt → Współpraca), the loop.
The partner is only the placeholder „Twój Serwer” (mc.twojserwer.pl): no real partners, no counts, no prices or
conditions; the placeholder invite is never readable.

```
render/film9.js, film9.html   THE FILM. Helpers copied from film8.js (stickers, windows, step badges, rings, Discord
                              mark …); new: the drawn Discord window (two canvases taking turns, one more for the
                              recap), the hand-drawn arrow, the role pill, the URL pill, the orange frame drawn into
                              the Serwery take round the tile's name and description (it moves with the footage)
audio9.py                     the soundtrack (bass house in F minor: four-on-the-floor kick with a pump, claps, swung
                              hats and shakers, a „yoy” growl bass, organ stabs a few cents apart per side,
                              glockenspiel; glass smash, real clicks, lock clanks, snare-roll builds) → work/audio/track9.wav
rec-launcher9.js              launcher takes for #9 (a copy of rec-launcher8.js) → takes/launcher/graj9, serwery9
rec-site9.js                  the website's /partnerzy page (a copy of rec-site8.js) → takes/launcher/partnerzy9, partnerzy9m
assets/img9/                  banner-announcements.png (the bot's real „OGŁOSZENIA” banner, from
                              hammershop-bot/assets/banners-launcher) and avatar.png (the launcher's logo, 256 px)
work/src9/hammer-launcher,    fresh copies of the repo's launcher and bot (the repo is only read), data in
work/src9/hammershop-bot      work/site9-data
```

## The recordings of #9
* `node rec-launcher9.js [graj9 serwery9]` (clock 8 Dec 2026 18:30, paused between pictures; ONE featured server – the
  example partner, tags partner / survival / eventy, no version, no loader, no picture; the mock's ping never answers
  that address, so no invented player count): `graj9` (2560×2600, the window 1300 px tall) – the pointer goes to the
  strip and clicks „Graj” at take frame 43, the real „Zaproszenie na serwer” follows (126 frames); `serwery9` – the
  Serwery page at „Polecane serwery”, the pointer goes over the tile and clicks „Dodaj” at take frame 69, the button
  turns into „Na liście” and the toast comes (162 frames). `--stills` → `work/probe/l9-*.png`.
* `node rec-site9.js` – `/partnerzy` from the copied bot with its own empty data folder, no network: desktop
  `partnerzy9` (2560×1600) and phone `partnerzy9m` (390×844 at 3× → 1170×2532), „Kopiuj IP” at take frame 37 in both,
  the page's „Skopiowano!” and its toast (120 frames each). The visitor is not signed in; the footer is never filmed.
* Privacy: launcher crops below the title bar (a developer's handle) and right of the sidebar (account, version); the
  Serwery crop starts below the server list (the mock's servers show versions and invented player counts); the hook's
  picture behind the glass is blurred 11 px; the announcement's footer leaves out the author.

## What is real and what is drawn in #9
Real: the launcher's Graj screen with the „Polecane serwery” strip, the click on „Graj” and its invitation; the
Serwery page's tile with the click on „Dodaj” and „Na liście”; the website's /partnerzy page on a desktop and a phone
with the click on „Kopiuj IP” and its toast. Drawn: the Discord part – a dark glass window in the film's own style
(not a copy of Discord's app), written from the bot's real texts: the channel names (`style.channelName`, the small
caps), the categories, the partner card (`partners.js` card(): „# 🤝 Twój Serwer”, the description, „🎮 Serwer
Minecraft”, „Ten serwer Minecraft znajdziesz też w Hammer Launcherze…”, the button „Dołącz do serwera”), the
announcement (`partners.js` + `announce.js`, with the real banner), the read-only line and the role „🤝 Partner”. Also
drawn: the hammer, the glass, headlines, stickers, arrows, the frame round the tile's text, the pills, the end card.

## Render and mix #9
```
python3 audio9.py && python3 audio-check.py work/audio/track9.wav 1.8          # limiter at -2.6 dB (AAC overshoot)
node render.js --film=9                         # all 1404 frames (≈6 min); --frames=… / --every=15 → work/stills9
./review.sh work/frames9 1404 work/review9      # look at work/review9/sheet-*.jpg
CRF=19 ./build.sh hammer-launcher-tiktok-9 work/frames9 work/audio/track9.wav "Twój serwer. Wszędzie."   # ≈31 MB
node render.js --film=9 --cover && python3 cover-check.py hammer-launcher-tiktok-9 work/cover9.png
python3 phone-sheet.py hammer-launcher-tiktok-9-telefon.jpg work/frames9/f00060.jpg …
```
The grid constants of `render/film9.js` and `audio9.py` must match: BEAT = 27 frames, BAR = 108, the glass breaks at
27, the hook's rows `ROWS` 34 / 41 / 47, the bars `S` (launcher 108, serwery 270, discord 432, announce 648, site 756,
phone 810, recap 972, build 1053, end 1080, loop 1374), the clicks 216 / 351 / 864, the new channel 459, the card
`CARD`, the button 594, the announcement `ANN`, the role 702, the URL 783, the locks 972 / 999 / 1026, the end lines
1107 / 1134 / 1161.
The two big hits (the glass at 27, the end card at 1080) flash warm orange-white (`hitGlow()` + a warm `flashColor`),
about Y 160 at their brightest – no pure white frame on a phone. The placeholder description says nothing about
clicks: „Tu będzie opis Twojego serwera: tryby, eventy, społeczność i to, czym się wyróżnia.” (the same text in
film9.js, rec-launcher9.js and rec-site9.js); the launcher's „Graj” on a partner opens the invitation (pick an instance,
„Dodaj serwer”), so the film says „GRACZE DODAJĄ GO / W DWA KLIKNIĘCIA”.

# TikTok #10 – „MAPA ŚWIATA POD M” (Hammer Client: world map, minimap, waypoints, chunk borders)
Brief: `briefs/tiktok-10.md` (+ `briefs/tiktok-10-13-common.md`). 13 bars of 104 frames (138.46 BPM, epic trap in
halftime) = 1352 frames = 22.53 s. Frame 0 is the cover: the real world map of the film's world, „ZGUBIŁEŚ / BAZĘ?” on
an emerald ribbon, a dotted ink route from „TY” (the forest) to „DOM”, the key M („MAPA”), a compass rose and the gold
frame of an old map. From frame 1 the camera dives into the forest on the map, the headline flies apart and the key M
slides to the corner; the cut lands in the real forest („GDZIE JA / JESTEM…?”), M goes down on beat 3 (frame 78) and
the forest falls into the real map of that very forest, close up; the drop (104) pulls back over everything explored
(„MAPA ŚWIATA / POD M”), the ink route draws itself from TY to DOM. One feature per bar: dragging the map (home pulled to
the middle, three notches in – „WSZYSTKO, CO / WIDZIAŁEŚ / ZOSTAJE NA MAPIE”, „osobno dla każdego serwera”), a right
click on the village → a new point („PPM = WAYPOINT”), the list under B („Diamenty”, a colour, „Dodaj tutaj”, „Wyślij
na czat”), a friend's coordinates clicked in the chat („KOORDY / OD ZIOMKA?”, „KLIK = WAYPOINT”), the minimap on the
way home lifted out of its corner („MINIMAPA / ZE STRZAŁKĄ”, „waypointy też w świecie”), the chunk borders at home
(„GRANICE / CHUNKÓW”, „ładniejsze niż F3+G”, „siatka co 2 bloki · Twoje kolory”), death and the „Śmierć” point
(„ZGINĄŁEŚ?” → „PUNKT „ŚMIERĆ” / WSKAŻE DROGĘ”). The recap pins four atlas cards on the board, a word per beat (MAPA ·
MINIMAPA · WAYPOINTY · CHUNKI), the title „HAMMER CLIENT / W HAMMER LAUNCHERZE” with the hammer as a small seal, the end
card (hammerclient.com on parchment, „Mapa · minimapa · waypointy · chunki”, „Hammer Client w Hammer Launcherze”,
„M i wracasz do bazy”) and the loop back into the cover.
The look is new: deep emerald / teal and parchment gold – topographic contour lines, paper texture, ink, the compass
rose, paper tags, gold dust (no orange embers, no glass, the hammer only as a seal).

```
render/film10.js, film10.html  THE FILM. New helpers: the parchment texture and the contour sheet (made once in the
                               page), stage() (emerald + contours + gold dust), veil(), mapFrame() (the gold double
                               rule), compass(), inkPath() + route() (the dotted travel route with a glowing nib),
                               placeMark()/tag() (gold ring + paper tag), keycap() / mouseIcon() in the film's colours,
                               gtype()/gslam()/typed() (Montserrat 900, emerald outline, gold fill), plate(), ribbon(),
                               lens() (a part of a take shown big in a gold frame), card() (the recap's atlas cards),
                               mapView() / mapScreen() (the map drawn from the real stills, see below)
render/timeline10.json         the film's moments in frames – read by BOTH film10.js and audio10.py (+ the clip maps)
audio10.py                     the soundtrack (epic trap in D minor: taiko and big toms, a sliding 808, Karplus–Strong
                               pizzicato strings, a low string pad, brass stabs on the hits, a horn melody in the
                               montage, trap hats with triplet / 32nd rolls, risers; the map's sounds: a page turning
                               when the map opens, a pin knocked in per waypoint, a pen scratching along the route,
                               key presses, typing) → work/audio/track10.wav
mc10.py                        the game driver (a copy of mc5.py on display :91; GRAB_FPS and the clock per session)
mc10-takes.py                  the slow-clock takes: lost, chat, mini, chunks, death (and the first tries of the rest)
mc10-map.py                    the world-map takes at the NORMAL clock: the stills, drag, list (B), ppm
mc10-start.sh, mc10-stop.sh    start / stop film 10's own game (Xvfb :91, work/mc, singleplayer „Survival z ziomkami”)
mc10-config.py                 Hammer Client's settings for the takes (only the map modules on) + the two first waypoints
run10.js                       a copy of live/run.js with film 10's own game folder (work/mc) and a placeholder nick
gen10.sh, scout10.py           the world: Mojang's server generates seed 6122026 around x 704–1471, z -368–1551
                               (port 25601); scout10.py draws its top view to pick the places
explore10.py, explore10b.py    exploration flights (spectator, normal clock) so the world map is full and honest
film10-session.sh, film10-session2.sh, film10-session3.sh, film10-map.sh
                               the filming sessions (each inside `flock -o <SCRATCH>/mc.lock`)
mc-convert10.sh                mc-convert5.sh under nice: raw grabs → takes/clips/<take>/%04d.jpg at 60 fps
sheet10.py                     a quick contact sheet of any frames (for looking at takes)
```

## The world and the recordings of #10
* The world: seed 6122026 (film #4's), generated by Mojang's server (`gen10.sh`, peaceful, chunks force-loaded in
  blocks) and copied as a singleplayer save „Survival z ziomkami” (creative allowed, clear weather, no daylight cycle,
  keepInventory, no mob spawning). Places (blocks): home „Dom” 1046 / 545 on the cherry-grove island (the world
  spawn), the forest „TY” 1200 / 150, the village 1084 / 812, „Kopalnia” 1000 / 340, a second village 1430 / 272.
* The map is filled the honest way: `explore10.py` / `explore10b.py` (three passes) fly the real game (spectator,
  normal clock) over the land and wait at each stop while Hammer Client's world map reads the chunks the game loaded (it
  reads only those – nothing is generated for the map). The stops look at the sky (almost nothing to draw, so the game
  runs faster) and wait > 20 s: a chunk read while its map tile is still loading from disk is skipped for 20 s
  (`WorldMap.RESCAN_MS`), so a fast flight leaves holes. The map remembers its tiles on disk (`worldmap_remember`, on
  by default); `work/worldmap-backup` is the filled map, put back before the map session.
* **Two clocks.** The game renders in software, so moving pictures of the world are taken with the slowed clock of #5
  (×0.04, 12 grabs per real second, 5 averaged per film frame): `flock -o <SCRATCH>/mc.lock ./film10-session.sh lost
  chat`, `./film10-session2.sh` (mini, chunks, death) and `./film10-session3.sh` (chunks again, from higher up:
  spectator at 1048.5 121 552.5, yaw −45, pitch 34 – `CHUNKS_AT`; the borders go off again after the take).
  mc10-config.py puts the waypoints back to „Dom” and „Kopalnia” at each start, so no map point of an earlier take
  shows up in the world. The world map can NOT be filmed that way: with the slowed
  clock every chunk in the client's range reads as „nothing” right after a teleport and is not read again for 20 game
  seconds (= 8 real minutes) – the map shows a black disc around the player. So `./film10-map.sh` runs the game at its
  normal clock (`mc10-map.py`: the view up at the sky, every motion at half speed – `MC(slow=2)` – grabbed at 30 fps =
  60 frames per film second; the map's own animations play twice as fast in the film): three last hole stops, the
  stills `map-open` (2 px per block, as M opens it), `map-in3` / `map-in6` (three / six wheel notches in), `map-min`
  (the widest, 1.70457 px per block) and `cover-0` (the widest, dragged so the middle between the forest and home is
  in the centre), then the takes `drag`, `list`, `ppm`.
* Hammer Client's own screens use one UI unit per real pixel in a 1080×1920 window (`Ui.uiScale`: min(1920/480,
  1080/800) = 1.35 → 1), whatever the GUI scale (2, for the game's own chat and death screen): the map's rectangle is
  x 12–1068, y 50–1890, its centre (540, 970); the waypoint list is a 540 × 420 panel at (270, 750).
* `./mc-convert10.sh lost chat mini chunks death` (slow takes, averaged) and `N=1 ./mc-convert10.sh drag list ppm`
  (normal-clock takes, every grab) → 60 fps clips. At the normal clock the game draws only ≈ 12 pictures a second
  while the map is dragged, so the `drag` clip was blended once more (`tmix=frames=3:weights='1 2 1'`) – a smooth
  drag instead of a stutter; list and ppm are mostly still UI and stay as grabbed. The death take's two seconds of
  „Wczytywanie terenu…” after „Odrodzenie” are cut out (`deathMap` jumps clip 47 → 53) under a short white flash,
  and the pointer is drawn only on the death screen (in the game itself the mouse turns the view). The pointer is never in the picture – the film draws it from
  `takes/raw/<take>-mouse.json` (log time = clip frame / 60 − lead / slow).
* The friend in the chat is a made-up nick „Ziomek”; his line is put into the chat with `/tellraw` in the exact format
  Hammer Client itself sends („[Waypoint] Wioska: 1430, 70, 272”), the click on it is the real thing. The player's nick
  is the placeholder „HammerGracz”. The chunk-border key has no default – J was set for the take; the film shows no key.
* A map point's default name was „Punkt z mapy %d” in Hammer Client 2.7.0 (`Lang.t` fills only `%s`, the lang files
  said `%d`; fixed on the branch in 39795db, so 2.7.1 names it „Punkt z mapy 3”). The take was filmed before the fix and
  keeps it out of sight: the list is filmed before the right click, the map's note at the top is outside the ppm framing
  and the point's own 7.5-px label is under the film's paper tag „WIOSKA”.

## What is real and what is drawn in #10
Real (recorded from the game with Hammer Client 2.7.1 – the map features are the same as in the published 2.7.0): the
forest, the world map with its markers, its drag and zoom; the map stills (the close-up after M and the drop's pull-back
are drawn from five real stills of real zoom levels, each scaled between its neighbours, the finer ones over the wider
ones; the title bar and footer are the real ones); the waypoint list, the chat link and its tip, the minimap and the
markers in the world, the chunk borders and their note, the death screen and the „Śmierć” point. Drawn: the parchment,
contours, compass, gold frame, the ink route and its TY / DOM / WIOSKA tags, rings, keys, the mouse, the pointer, the
lenses that show a part of a take big (the chat, the minimap – their pictures are the takes' own pixels; the minimap
is lifted from its corner to the middle and put back, the corner is filled dark while it is away), the gold rings that
follow the real „Dom” and „Śmierć” markers in the world, the recap cards, headlines and the end card. The chunk
borders' cyan colours are set in the take's settings (the default is gold) – the plate says „Twoje kolory”; the grid
every 2 blocks is the module's own (`ChunkBorders.STEP`).

## Render and mix #10
```
python3 audio10.py && python3 audio-check.py work/audio/track10.wav 1.733333
nice -n 15 node render.js --film=10 --workers=3  # all 1352 frames → work/frames10; --frames=… / --every=… → work/stills10
./review.sh work/frames10 1352 work/review10     # look at work/review10/sheet-*.jpg
CRF=19 ./build.sh hammer-launcher-tiktok-10 work/frames10 work/audio/track10.wav "Mapa świata pod M"   # 46 MB (CRF 17: 66 MB)
node render.js --film=10 --cover && python3 cover-check.py hammer-launcher-tiktok-10 work/cover10.png   # = frame 0
python3 phone-sheet.py out/telefon10.jpg work/frames10/f00000.jpg …   # out/: 0 180 360 470 590 700 810 1280
```
The grid constants of `render/film10.js` and `audio10.py` come from `render/timeline10.json`: BEAT = 26 frames, BAR =
104; the dive 0–20, M 78, the drop 104 (+ „POD M” 117), the route 130–190, the montage bars drag 208, ppm 312, list
416, chat 520, mini 624, chunks 728, death 832, the recap words 936 / 962 / 988 / 1014, the title 1040 / 1053, the end
card 1144 (lines 1170 / 1196 / 1222), the loop 1322; `words`, `pins`, `clicks`, `keys`, `typing`, `blips` are the
sounds that follow the picture; `*Map` are the clip-frame maps of the takes.

# TikTok #11 – „SMUGA ZA TOBĄ” (the Hammer+ trails and the glint colour)
Brief: `briefs/tiktok-11.md` (+ `briefs/tiktok-10-13-common.md`). 14 bars of 92 frames (156.52 BPM, future bass) =
1288 frames = 21.47 s. Frame 0 is the cover: a sprint at sunset with the rainbow trail, „👑 HAMMER+ / SMUGA / ZA TOBĄ”.
On the hit (frame 23) the headline flies apart and the trail switches on every 8th – Iskierki, Ogień, Serduszka,
Śnieżynki, Tęcza – in the same run (the same start, the same camera, recorded once per trail). Bars 1–5: one trail per
bar in its own place (sunflower plains, badlands, cherry grove, a frozen lake, ice spikes), the camera swinging from
the side round to the front. Bar 6: „NAWET GDY STOISZ” – the glow at the feet. Bar 7: „KOLOR POŁYSKU” – netherite
armour and a sword on an armour stand, the glint cyan → pink → gold on the beats. Bar 8: „W LAUNCHERZE” – the real
launcher, Skórka → Smuga, its five clicks on the beats. Bar 9: the build – „INNI GRACZE / HAMMER CLIENT / TEŻ JĄ
WIDZĄ” with the launcher's own note after the click. Bars 10–11: the drop (a cut on every beat, then the switch run
on the 8ths, „WYBIERZ SWOJĄ”). Bars 12–13: the voxel hammer hits the end card („👑 HAMMER+ · SMUGA ZA TOBĄ · 5 smug +
kolor połysku · HAMMER LAUNCHER · hammerclient.com”); the last half second winds back into frame 0.
Every cosmetic shot carries the „👑 HAMMER+” chip; no prices, counts, FPS numbers or versions in the picture.

```
render/film11.js, film11.html   THE FILM. Helpers from film9.js (stickers, typeRow, floating windows, rings, rays,
                                the end card's hammer); new: the violet grade (soft-light + drifting light leaks), the
                                lens glint on the sun, twinkling 4-point stars, rainbow type letter by letter, the
                                Hammer+ chip, the glint swatches
audio11.py                      the soundtrack (future bass / hyperpop in D major: sidechained supersaw chords, vocal-
                                like formant chops without words, 16th plucks, 808 sub, glitch stutters cut from the
                                music itself, a wobbling drop, a sparkle on every trail switch) → work/audio/track11.wav
mc11.py                         the game driver (XTest keys / mouse, chat commands, /tick rate, the 15 fps lossless grab)
takes11.py                      the takes of one trail: run-, beauty-, idle-, glint-<trail> (see below)
session11.sh, batch11.sh        one game session under the shared lock (flock -o) / all trails in a row, each followed
                                (outside the lock) by mc-convert11.sh and deleting the raw grabs
xvfb11.sh                       the virtual screen :92 (1080×1920) – started OUTSIDE the lock
cfg11.py, world11.py, gen11.sh  options.txt + hammerclient.json (no HUD, Freelook as a toggle, glint colour, FOV),
                                the world Film11 (seed 11122026, generated by a vanilla server on port 25602)
flat11.py, scout11.py, probe11.py  finding the runways (heightmaps from the region files) and checking them in the game
run11.js, run-plus11.js         live/run.js and live/run-plus.js with this folder's paths (Hammer+ reported active,
                                the trail from TRAIL=…; the game instances in work/live, or LIVE_DIR=…)
rec-launcher11.js               the launcher take smuga11 (a copy of rec-launcher8.js + a per-frame `before` hook)
mc-convert11.sh                 averages 5 grabs into one 60 fps frame (motion blur) → takes/clips/<take>/
```

## The recordings of #11
* Minecraft 1.21.8 + Hammer Client 2.7.1 (the instance of `live/`), started through the launcher's own services with
  Hammer+ reported active and `TRAIL=<sparkle|flame|hearts|snow|rainbow>` – the trail is read when the game starts, so
  every trail is its own session: `./xvfb11.sh; ./batch11.sh rainbow sparkle flame hearts snow` (glint colours per
  session: rainbow 5cff7a, sparkle ffc83a, flame ff6a2a, hearts ff4fc8, snow 38d8ff).
* Slow motion with the game's own `/tick rate 1` (the world, the player and every particle 20× slower; the client
  follows in singleplayer), the screen grabbed at 15 fps = 300 grabs per game second; 5 grabs → one 60 fps frame. The
  glint runs on the real clock: `glintSpeed` is 1/20 of normal in options.txt. Mouse turns (Freelook) are slowed too.
* Takes (game seconds): `run-<trail>` 3.2 s sprint east on the meadow (420 101 372) at time 12300, Freelook camera
  160° round / 15° down, drifting 3°/s; `beauty-<trail>` 3.4 s in the trail's place, the camera swinging 100° → 175°;
  `idle-<trail>` 2.4 s standing on the frozen lake (−890 62 −1634), the camera circling – the film uses idle-flame
  and idle-rainbow, re-taken with `IDLE_DIST=4 IDLE_PITCH=36 KINDS=idle ./batch11.sh flame rainbow` (at the default
  2.2 / 34° the feet sit at y≈1700, under TikTok's caption; 58° looked straight down on a giant head);
  `glint-<trail>` 2.6 s first person (F1) in front of an armour stand with netherite armour and a netherite sword
  (`enchantment_glint_override`), the sunset behind it.
* Launcher: `node rec-launcher11.js smuga11` (1280×900 at 2×, Hammer+ on, clock 12 Dec 2026 18:30): Skórka →
  Dodatki, the Smuga column; clicks on Iskierki, Ogień, Serduszka, Śnieżynki, Tęcza at take frames 12, 35, 58, 81,
  104 (one beat apart) → the film adds 724 (clicks on frames 736 … 828). Crops below the title bar (a developer's
  handle) and right of the sidebar (the account).

## Choices in film11.js (what the review changed)
* Starting frames per clip: `RUN0` 50 (the sprint at full speed); `BEAUTY0` sparkle 60, flame 55, hearts 66, snow 50,
  rainbow 60. Glow bar (`IDLE`): idle-flame for the first two beats, then idle-rainbow, both from clip frame 20,
  zoomed 1.28 → 1.32 anchored at the feet (`cx 0.5, cy 0.743`) so the feet stand at y≈1400 with the HAMMER+ chip
  beside them; the words sit above the head (NAWET y 350, GDY STOISZ y 505, „blask przy stopach” y 600).
* Glint bar (`GLINT`): glint-snow from 80 (cyan), glint-hearts from 84 (pink), glint-sparkle from 100 (gold), each
  clip starting on its own hit (644 / 690 / 713).
* Drop (`DROP_SHOTS`, one per beat): beauty-rainbow 160, beauty-flame 150, beauty-hearts 160, run-snow 120, then the
  switch run on the 8ths.
* Grade: the ice shots were too electric blue – `LOOK` gives beauty-snow `brightness(1.04) contrast(1.14)
  saturate(0.9)` and beauty-rainbow `brightness(1.02) contrast(1.06) saturate(1.22)`, and the violet grade is 0.45
  (not 0.8) on those two.
* The launcher note: the clip changes the note on its frames 116–125 (a stray dropdown shows), so the toast holds clip
  frames ≥ 126.
* Phone safe area: every slam word ≤ 760 px wide; the cover headline (👑 HAMMER+ y 410, SMUGA y 626 / 214 px, ZA TOBĄ
  y 742 / 170 px) stays inside y 480–780 and x 130–950, clear of the side buttons; below y 780 the launcher window, the
  toast and the end card's HAMMER LAUNCHER row stay inside x 130–810. The loop's dark dip starts at 0.2, a whip in the
  footage colours instead of a black flash.

## What is real and what is drawn in #11
Real: every game picture (Minecraft + Hammer Client, the trails and the glint as the game draws them), the launcher
(its own renderer with the mock backend) and its note „Smuga ciągnie się za Tobą, gdy idziesz – zobaczysz ją w widoku
z tyłu (F5), a inni gracze Hammer Client też ją widzą.”. Drawn: type, stickers, the Hammer+ chip, rings, glows, light
leaks, the lens glint, twinkles, the colour swatches, the voxel hammer, the colour grade. The game pictures are a
little brighter and more saturated (canvas filter) – nothing is painted into them.

## Render and mix #11
```
python3 audio11.py && python3 audio-check.py work/audio/track11.wav 1.533333
node render.js --film=11 --workers=4          # → work/frames11 (1288 frames)
node render.js --film=11 --cover              # → work/cover11.png (= frame 0)
CRF=21 ./build.sh hammer-launcher-tiktok-11 work/frames11 work/audio/track11.wav "Hammer Launcher – smuga za Tobą"
./review.sh work/frames11 1288 work/review11
python3 cover-check.py hammer-launcher-tiktok-11 work/cover11.png
python3 phone-sheet.py out/telefon11.jpg work/frames11/f00{000,330,610,700,800,900}.jpg work/frames11/f01{080,200}.jpg
```
CRF 21: at 19 the film was 46.8 MB, at 21 it is 33.1 MB (limit 40 MB). Every render, encode and mix ran under
`nice -n 15`. Result: 21.47 s, 1080×1920 60 fps, −14.1 LUFS, true peak −1.6 dBTP, cover = frame 0 (coverMs 0).
Grid constants (film11.js = audio11.py): BEAT 23, BAR 92, HOOK_HIT 23, SWITCH 23/35/46/58/69, trails bars 1–5
(92 … 551), glow 552, glint 644 (colours 644/690/713), launcher 736 (clicks 736/759/782/805/828), build 828, drop 920,
end card 1104 (lines 1127/1150/1173), loop 1258.

# TikTok #12 – „PRZENIEŚ SWOJE PACZKI” (import from the CurseForge App, Prism Launcher and MultiMC)

A short vertical trailer about the launcher's import (Instancje → „Z innego launchera”, `src/main/importer.js`,
`views/importer.js`), the desktop shortcut of an instance (`src/main/shortcuts.js`) and the `.mrpack` import – real
launcher footage, voxel crates and portal doors in 3D, our own midtempo bass / breakbeat. 1080×1920, 60 fps,
1496 frames = **24.93 s**, 11 bars of 105.88 BPM. **Frame 0 is the cover** (`coverMs: 0`) and the last half second
winds back into it, so the loop has no seam.

## Files (#12)
| file | what it is |
| --- | --- |
| `render/film12.js`, `render/film12.html` | the timeline: every shot as a function of the frame number, the 3D crates / doors, the cover (= frame 0) |
| `rec-launcher12.js` | records the launcher frame by frame (three clips: `import12`, `folder12`, `skrot12`) |
| `audio12.py` | the soundtrack, synthesised in code (imports `audio.py`, `audio5.py`, `audio6.py`, which are not changed) |
| `render.js` | `--film=12` → 1496 frames (entry `12: 1496` in `TOTAL`) |
| `takes/launcher/{import12,folder12,skrot12}/` | the recorded clips (2880×1800 JPEG + `marks.json`), git-ignored |

## How the launcher footage was recorded (#12)
`node rec-launcher12.js` opens a fresh copy of the launcher (`work/src12/hammer-launcher`, without `node_modules`)
in Chromium with the launcher's own renderer and the mock backend of `scripts/preview.js`, in a 1440×900 window drawn
at 2× (wider than 1400 px, so the page head shows the words „Z innego launchera” and „Importuj .mrpack”). Virtual
time: Playwright's clock drives timers and `requestAnimationFrame`, CSS animations are stepped by hand, one picture
per 1/60 s; the cursor and its click rings are drawn on top. The mock's importer data had a real modpack's name and a
near-real one, and its instance list a real third-party modpack – the recorder replaces them with invented instances:
„Technika i magia” (CurseForge, Forge 1.20.1), „Wielka przygoda” (CurseForge, NeoForge 1.21.1), „Survival z ekipą”
(Prism, Fabric 1.21.1), „Moja paczka” (Prism, Fabric 1.21.4), „Skyblock na luzie” (MultiMC, Fabric 1.21.1), plus
„Hammer” and „PvP z kumplami” on the list. `scan`, `pick` and `install` are mocked (a short wait, a progress bar of
48 steps), `platform` is `win32` so the card's menu shows „Skrót na pulpicie”, the version line under the account is
hidden. Every crop in the film starts right of the sidebar (account, launcher version) and below the title bar (a
developer's handle): `UICROP = [470, 80, 2410, 1720]` in take pixels.

- `import12` (346 frames): Instancje → „Z innego launchera” (click at take frame 32) → the found list → „Survival z
  ekipą” (109) → the chips „Launcher skopiuje” and the „Dodaj Hammer Client” switch → „Importuj” (178) → the new card
  with its copy bar → done (302) and the launcher's toast.
- `folder12` (131 frames): the same window → „Wybierz folder…” (32) → the MultiMC instance appears, already picked.
- `skrot12` (177 frames): the card's „…” (29) → „Skrót na pulpicie” (84) → the toast „Gotowe – skrót jest na pulpicie.
  Dwuklik uruchomi launcher i od razu tę grę.”

## Real and drawn (#12)
- **Real** (the launcher's renderer): the Instancje page, the import window, the list of found instances, the chips of
  what is copied, the copy bar on the card, both toasts, „Wybierz folder…”, the card menu, the „Importuj .mrpack”
  button. The orange / blue frames round elements are drawn into the take's pixels, so they move with the footage.
- **Drawn**: the blueprint stage, the three portal doors, the voxel crates with shipping labels (one per thing the
  importer copies: `mods/`, `saves/`, `options.txt`, `shaderpacks/`, `servers.dat`, `config/`, `resourcepacks/`), the
  „ORYGINAŁ / KOPIA” scene, the stamp, and the **desktop** after the shortcut – in the film's own style (a plain
  screen, grey placeholder icons, the Hammer icon with the `.lnk` name „Survival z ekipą – Hammer Launcher”), no
  system's interface and no system logo. The launchers' names appear only as plain text, no logos.
- Claims checked in the code: CurseForge and Prism are found in their usual folders, MultiMC is portable so its folder
  is picked by hand; the copy keeps the same Minecraft version and loader; the original is only read; copied:
  mods, config, saves, resourcepacks, shaderpacks, options.txt, servers.dat; the shortcut starts the launcher and that
  instance's game. No speed, size, count or FPS claims; „w kilka kliknięć”, never „jednym kliknięciem”.

## The grid (frames) – the same numbers in `render/film12.js` and `audio12.py` (#12)
`BEAT = 34` (105.88 BPM), `BAR = 136`, eighth = 17, sixteenth = 8.5, `TOTAL = 1496` (11 bars).

| frame | bar | what happens |
| --- | --- | --- |
| 0 | 0 | the cover: PRZENIEŚ SWOJE PACZKI, the label „CURSEFORGE · PRISM · MULTIMC”, three portal doors, crates streaming out, the hero crate „MODY” |
| 34 | 0 | HIT – the hero crate bursts into voxels; MASZ MODY W: |
| 51 · 68 · 85 | 0 | CURSEFORGE · PRISM LAUNCHER · MULTIMC (the doors flare) |
| 102 | 0 | PRZENIEŚ JE DO + HAMMER LAUNCHER |
| 136 / 170 / 204 | 1 | scratch cut → the launcher; click „Z innego launchera”; SAM JE ZNAJDZIE |
| 272 / 289–391 | 2 | click „Survival z ekipą”; LAUNCHER SKOPIUJE: the seven chips light up on the eighths |
| 408 / 442 / 510 | 3 | click „Importuj”; KOPIUJE W TLE (conveyor clicks under the bar); GOTOWE |
| 544 / 578 / 612 / 629 | 4 | scratch cut → LAUNCHER ROBI KOPIĘ (a scan over the original); the hologram copy flies over; ORYGINAŁ ZOSTAJE; the stamp NIETKNIĘTY |
| 680 / 714 / 748 | 5 | MULTIMC?; click „Wybierz folder…” – WSKAŻ FOLDER; ZNALAZŁ! |
| 816 / 833 / 884 | 6 | SKRÓT NA PULPICIE; click „…”; click „Skrót na pulpicie” and the toast |
| 918 / 935 / 952 | 6–7 | the drawn desktop; the icon lands; DWUKLIK – I GRA STARTUJE |
| 1020 / 1054 | 7 | scratch cut → MASZ .MRPACK? – the real button; TEŻ ZAIMPORTUJESZ |
| 1088 / 1105 / 1156 | 8 | the doors again: W KILKA KLIKNIĘĆ; BEZ PRZEPISYWANIA MODÓW; the build (riser, snare roll, faster conveyor) |
| 1224 | 9 | THE BIG HIT – the headline lands where the cover has it |
| 1258 / 1292 / 1326 | 9 | the label; „Instancje → Z innego launchera”; hammerclient.com |
| 1466–1495 | 10 | the information fades, the hero crate comes out of the middle door into its cover pose → frame 0 |

The loop: the blueprint sheet drifts `540 / TOTAL` px a frame and the floor lines `9000 / TOTAL`, the crate stream
has a period of one bar, and the end card runs the doors, embers and portals on the clock of frame 0 (`f − TOTAL`).

## Render and mix (#12)
```
node rec-launcher12.js                       # the three clips → takes/launcher/… (about 2 min)
nice -n 15 node render.js --film=12          # 1496 frames → work/frames12 (4 browsers, ~1 s a frame each)
node render.js --film=12 --cover             # work/cover12.png = frame 0
nice -n 15 python3 audio12.py                # work/audio/track12.wav, -14 LUFS, ceiling -2.6 dBTP before AAC
python3 audio-check.py work/audio/track12.wav 2.266667
CRF=19 ./build.sh hammer-launcher-tiktok-12 work/frames12 work/audio/track12.wav "Przenieś swoje paczki"
./review.sh work/frames12 1496 work/review12
python3 cover-check.py hammer-launcher-tiktok-12 work/cover12.png
```
On a machine without a display, run `render.js` with `DISPLAY` unset (with a dead `DISPLAY` Chromium cannot make a
WebGL context).

## Sound (`audio12.py`) (#12)
Midtempo bass / breakbeat in G minor: a chopped two-step break (kick on 0 · 6 · 10, a fat snare on 2 and 4, ghost
snares), a reese bass that wobbles on the eighths (bars: G G E♭ D G B♭ E♭ D G G E♭), a dark pad, a tuned steel-bar
motif, and sound design in the same grid: wooden crate thuds and a splinter burst on the hits, ratchet clicks of a
conveyor under the copy bar and the build, a vinyl scratch made in code (a play head moving back and forth over a
synthesised stab) on the cuts at 136, 544 and 1020, real clicks on the launcher's clicks, whooshes on the whips, the
stamp's knock, the big hit at 1224, and the last half second winding back into the hook.

# TikTok #13 – „ZNAJOMY WSZEDŁ DO GRY” (friends: the note above a full-screen game, joining a friend's world)
Brief: `briefs/tiktok-13.md` (+ `briefs/tiktok-10-13-common.md`). 11 bars of 108 frames (133.33 BPM, UK garage /
2-step) = 1188 frames = 19.8 s. Frame 0 is the cover: our own drawn arena game in full screen, the crosshair on a
target, the launcher's real note in the corner and „ZNAJOMY WSZEDŁ DO GRY” – the chime rings on frame 0. The camera
dives into the note („HAMMER DA CI ZNAĆ 🔔 / NAWET NAD GRĄ NA PEŁNYM EKRANIE”, „np. gdy grasz w inną grę”), then the
other game in first person („GRASZ W INNĄ GRĘ… / …A ZIOMEK WŁAŚNIE ODPALA MINECRAFTA”), targets tagged on the beats.
A whip turns the game into a monitor („GRASZ DALEJ…”); the note slides in bottom right with its real chime („DZYŃ! 🔔”,
„NOTKA NAD GRĄ / NA PEŁNYM EKRANIE”, „NIE ZABIERA MYSZKI”, „CICHY DŹWIĘK”). Esc pauses the game („CHCESZ DO NIEGO?”),
the pointer clicks the note ①. The launcher's real invitation opens („ZAPROSZENIE / DO JEGO ŚWIATA”, „BEZ SERWERA” on
the e4mc line), „Dodaj serwer” ②, „Graj” ③ → a drawn island with two generic voxel heads („I GRACIE RAZEM 🤝”, „w
świecie „Wyspa” Ziomka”, the sticker „3 KLIKNIĘCIA”). Then the real Znajomi page („ZAKŁADKA ZNAJOMI”, „WIDZISZ, KTO
GRA / I GDZIE 👀”, the pointer on „Dołącz”), Prywatność („TY DECYDUJESZ, / CO WIDAĆ 🔒” – „Pokazuj serwer…” off and
on, „wyłączone: znajomi widzą tylko „W grze””, „🔔 powiadomienia też wyłączysz”). Recap cards „🔔 NOTKA NAD GRĄ / 👀
KTO GRA I GDZIE / ▶️ DOŁĄCZASZ DO ŚWIATA”, the build „EKIPA WCHODZI…”, the big hit and the end card „NIE PRZEGAPISZ, /
GDY EKIPA / WCHODZI!” with the note, Hammer Launcher, hammerclient.com and „POBIERZ ZA DARMO”; the last half second
winds back into the cover (a seamless loop).
The note above the game is new in launcher **1.0.6** – post the film after 1.0.6 is published.

```
render/film13.js, film13.html  THE FILM. Helpers from film8.js / film9.js (stickers, windows, step badges, rings,
                               pointer, arrows, pills); new: the arena game – its own three.js scene (sky shader, stars,
                               a neon floor grid, voxel walls and crates, a gate, 7 targets with shard bursts) drawn by
                               two renderers (1080×1920 for full screen, 1920×1080 for the monitor) with a HUD without
                               numbers and a pause screen; the monitor; the note as a 3D plane (premultiplied alpha);
                               the island with the two heads; the key cap; the recap cards
audio13.py                     the soundtrack (UK garage / 2-step in C# minor: broken kick, snare + clap on 2 and 4,
                               shuffled hats and woody rims, a sliding sine sub with a mid layer for phone speakers,
                               minor-9 organ stabs, an e-piano pad, formant „vocal” chops without a voice; zaps and
                               bursts on the targets, key clacks, a low-pass „pause” on Esc; the launcher's real chime
                               and click) → work/audio/track13.wav
rec-note13.js                  the launcher's real note (src/renderer/note.html + note.css + js/note.js, the URL that
                               overlaynote.js noteUrl() builds, the texts of friendnotice.js friendNote()) → takes/note13
rec-launcher13.js              launcher takes for #13 (a copy of rec-launcher9.js) → takes/launcher/zaproszenie13,
                               znajomi13
assets/img13/notify.ogg        the launcher's chime (from hammer-launcher/assets/audio), decoded to work/audio/notify.wav;
                               the click is work/audio/uiclick.wav (the launcher's click.ogg)
work/src13/hammer-launcher     a fresh copy of the repo's launcher (1.0.6 – the repo is only read)
```

## The recordings of #13
* `node rec-note13.js` – the note window (392×108, transparent) drawn at 3× → 330 PNGs of 1176×324 with alpha, clock
  12 Dec 2026 18:30, `sound=0` (the mix plays the real chime). The texts are the launcher's own for a friend who opened
  a world for friends: „Ziomek_Buduje gra teraz” / „Gra w świecie „Wyspa”. Kliknij, żeby dołączyć.” Take frame 0 =
  film frame 216 (the slide-in); frame 60 (`NOTE_REST`) is the settled note used on the cover and the end card.
* `node rec-launcher13.js [zaproszenie13 znajomi13]` (window 1000×1200 at 2× → 2000×2400 JPEGs, clock 12 Dec 2026
  18:30, paused between pictures; the seasonal Christmas theme is on, so the launcher's accent is red; made-up friends:
  Ziomek_Buduje – a world „Wyspa” opened for friends, KumpelZKlasy – in a game with the server hidden, SasiadZBloku –
  in the launcher, Kuzyn_Lisek – offline, an invitation from Ekipa_Nocna; no skins, the launcher draws letters):
  `zaproszenie13` – `friends:open` with the friend (what a click on the note sends), the real „Zaproszenie na serwer”,
  „Dodaj serwer” at take frame 87, „Graj” at 141 (180 frames; take frame 0 = film frame 399); `znajomi13` – Znajomi
  with the four statuses, the pointer on „Dołącz”, Prywatność – „Pokazuj serwer, na którym grasz” off at take frame
  135 and on at 162 (220 frames; take frame 0 = film frame 648). `marks.json` beside each take holds the clicks and the
  boxes the film frames. `--stills` → `work/probe/l13-*.png`.
* Privacy: the film crops below the title bar (a developer's handle) and right of the sidebar (account, version) –
  `PAGE_CROP`; blurred in the takes: the version tag, the world's e4mc address and game version in the invitation, the
  instance versions, the client card's line and the notification row's description on Znajomi (it names another game
  as an example). The mock's third-party server address is replaced; no real nicks, skins or servers.

## What is real and what is drawn in #13
Real: the note above the game (the launcher's own page, its slide-in, shine, ping and time bar, its texts, its place –
bottom right of the work area, 18 px margin – and its chime); the invitation with „Dodaj serwer” and „Graj” and their
clicks; the Znajomi page with the statuses, „Dołącz” and the privacy switch; the launcher's click sound. Drawn: the
other game – our own neon voxel arena (no real game, brand or HUD: a crosshair, a beam, a hit mark, a health bar and a
compass without numbers, „PAUZA” and a made-up menu), the monitor and its bezel, the pointer in the game, the island
with two generic voxel heads, headlines, stickers, pills, the key cap, the recap cards and the end card.
Checked in the code: the note is not focusable and never takes the game's mouse (`overlaynote.js`), the settings say
„Okienko w rogu ekranu z cichym dźwiękiem… także nad grą na pełnym ekranie… bez zabierania jej myszki… Launcher musi
działać w tle”; a click on the note opens Znajomi with the invitation (`friends:open`); e4mc „bez serwera i bez
ustawiania routera”; „Graj” in the invitation starts the game and joins; privacy off → „widzą tylko „W grze””. Joining
takes the note (or „Dołącz”), „Dodaj serwer” and „Graj”, so the film says „3 KLIKNIĘCIA”, never „jednym kliknięciem”.

## Render and mix #13
```
python3 audio13.py && python3 audio-check.py work/audio/track13.wav 1.8        # limiter at -2.6 dB (AAC overshoot)
node render.js --film=13                        # all 1188 frames (≈6 min); --frames=… / --every=15 → work/stills13
./review.sh work/frames13 1188 work/review13    # look at work/review13/sheet-*.jpg
./build.sh hammer-launcher-tiktok-13 work/frames13 work/audio/track13.wav "Znajomy wszedł do gry"
node render.js --film=13 --cover && python3 cover-check.py hammer-launcher-tiktok-13 work/cover13.png
python3 phone-sheet.py out/telefon13.jpg work/frames13/f00000.jpg …
```
Run render.js without a `DISPLAY` of a closed X server (Chromium then fails to make a WebGL context).
The grid constants of `render/film13.js` and `audio13.py` must match: BEAT = 27 frames, BAR = 108, TOTAL = 1188, the
headline punch 27, the dive 54, the sticker 61, the game 108 with the targets 108 / 135 / 162 / 243, the monitor 189,
the note 216, Esc 324, the click on the note 378, the invitation 405 (take offset 399), „Dodaj serwer” 486, „Graj”
540, together 567 (heads 581 / 588), Znajomi 648, the statuses 675 / 682 / 689 / 695, privacy 756, off 783, on 810,
notifications 837, the recap 864 / 891 / 918, the build 945, the end card 972 with its lines 999 / 1026 / 1053, the
loop 1158. The chime (the real `notify.ogg`) rings at 0, 216 and 974; the real click at 486, 540, 783 and 810.
The flashes on the hits (27, 108, 216 and the end card at 972, the strongest) are mint (`#c8ffd8` / `#d0ffe0`) – no
pure white frame on a phone.

# TikTok #14 – „ZMIEŃ NIEBO” (Hammer Client: the module „Niebo” – 24 own skies – and „Efekty na niebie”)
Brief: `briefs/tiktok-14.md` (+ `briefs/tiktok-14-15-common.md`). 12 bars of 116 frames (124.14 BPM, melodic techno /
synthwave) = 1392 frames = 23.2 s. Frame 0 is the cover: the black hole over the stone peak with a player on it, seen
from behind, „ZMIEŃ / NIEBO” and the plate „24 NIEBA W MINECRAFCIE”. The headline whips away and the game's own sky is
there („ZWYKŁE NIEBO? 🥱”, a thin little tune as if from a small speaker), a riser, eight frames of silence, and on beat
3 the black hole opens in the same picture („ZMIEŃ JE!”, the tag „08/24 CZARNA DZIURA 👑 HAMMER+”). Bar 1: the same
camera move goes on and the sky switches on every beat – Piekielny ogień, Mgławica, Toksyczne, Neon („24 NIEBA”,
„klikasz i masz inne”). Bars 2–3: the six free skies, each in its own place („6 ZA DARMO”, „dla każdego, bez Hammer+”:
Błękit, Zachód słońca, Gwiaździsta noc, Galaktyka, Zorza polarna, Piekielny ogień). Bars 4–5: eight Hammer+ skies, one
per beat („JESZCZE 18” + the chip: Kosmos, Zaćmienie, Mgławica, Krwawy księżyc, Obca planeta, Ametyst, Neon, Retro),
then the second riser and silence. Bar 6, the slow bar: „CZARNA / DZIURA” from behind the player on the peak. Bar 7:
„EFEKTY NA NIEBIE” („nad zwykłym niebem gry”): „TĘCZA PO DESZCZU” (ZA DARMO, two beats), „DESZCZ METEORÓW” and „ZORZA
NOCĄ” (👑 HAMMER+, a beat each). Bar 8: „WYBIERASZ W GRZE” – the real page „Niebo” of the panel as a floating window,
three real clicks on the beats, the key cap „PRAWY SHIFT” and „→ Świat → Niebo”. Bar 9: eight more skies on the 8ths
(Złota godzina, Świt, Pastele, Lodowe, Burza, Głębia oceanu, Tęcza, Wiśniowe) under „WIDZISZ JE / TYLKO TY” – the
module's own words. Bars 10–11: the end card („ZMIEŃ NIEBO”, „HAMMER CLIENT / W HAMMER LAUNCHERZE”, hammerclient.com,
„POBIERZ ZA DARMO”, the voxel hammer); the last half second winds back into frame 0 (a seamless loop). All 24 skies are
in the film, each with its number of 24 and its name from the game; every Hammer+ sky and effect carries the „👑 HAMMER+”
chip, the free ones „ZA DARMO”. No prices, counts beyond 24 / 6 / 18, FPS numbers, versions or nicks in the picture.

```
render/film14.js, film14.html  THE FILM. Own helpers: orbits() (thin tilted orbit lines with a travelling body), dust()
                               (three depths of drifting dust), twinkles() / glint() (four-point stars), nameBlock()
                               + skyTag() (NN/24, the name in the sky's own colours on one or two lines, „ZA DARMO” or
                               the Hammer+ chip), grade() (the land takes a little of the sky's colour, soft-light),
                               skyDress(), headline() (the cover's words – frame 0 and the loop), keyCap(), pointer(),
                               the floating panel window (engine makeWindow), the end card with the engine's hammer
audio14.py                     the soundtrack (melodic techno / synthwave in A minor, Am Am F G | Am Em F G | Am F/G Am
                               Am: a rolling 16th analog bass that jumps octaves under an opening filter, shimmering
                               pads, a gated-reverb snare, a plucked lead with ping-pong echoes, bells on the slow bar
                               and the end card; a riser, eight frames of real silence and a deep sub hit with a
                               reversed cymbal before each black hole; glassy twinkles on every sky switch, clicks on
                               the panel's clicks, a reversed cymbal into the loop) → work/audio/track14.wav
mc14.py                        the game driver on display :95 (XTest keys / mouse, server commands through the
                               console, the 15 fps lossless grab; `play()` with yaw / pitch rates for camera moves)
skies14.py                     picking a sky in the real panel (Right Shift → tab „Świat” → the gear of „Niebo” → the
                               tile); panel_open() wants the orange „Edytuj HUD” button AND the panel's dark body,
                               pause_open() knows the game's pause menu, close() presses Esc only while one of them
                               is really on the screen
takes14.py                     the takes: session A (the hook group + the night / space skies + the hero), session B
                               (the day skies), session C (the effects, the sunset, the eclipse, the panel), session
                               D (the night effects again without the game's clouds, the panel once more)
blur14.py                      blurs the second sentence of the panel's note line in every frame of the panel take
                               (it names a shader mod – no other names in a film); the first sentence stays
session14.sh                   one game session under the shared lock: the world server (server14.sh, port 25605),
                               the settings (cfg14.py), Minecraft 1.21.11 + Hammer Client through the launcher's own
                               services with Hammer+ reported active (run-plus14.js, `--clock=0.05`), the takes, stop
xvfb14.sh                      the virtual screen :95 (1080×1920) – started OUTSIDE the lock
cfg14.py                       options.txt + hammerclient.json for a session (which sky / effects are on at start, FOV
                               70, render distance 14, no HUD modules, panel animations off for the picking,
                               `clouds=false` for the night effects)
server14.sh, gen14.sh, loc14.sh  Mojang's 1.21.11 server with seed 14122026 (offline mode, port 25605), pre-generating
                               x 0…1200, z −900…300, `locate` helpers
scout14.py, horizon14.py, vantage14.py  the height map from the region files, the skyline seen from a point, the search
                               for vantage points with a low skyline towards a direction
ctl14.py, ctl.sh               a kept-open session for trying things by hand (the probes)
mc-convert14.sh, convq14.sh    5 grabs averaged into one 60 fps frame → takes/clips/<take>/; the queue that converts a
                               finished take and deletes its raw grab while the session goes on
run14.js, run-plus14.js        live/run.js and live/run-plus.js with this film's display, port and instance
```

## The recordings of #14
* Minecraft 1.21.11 + Hammer Client 2.8.1 (the instance of `live/`), software OpenGL, on our own server world (seed
  14122026). The skies are drawn with the real time (`SkyRenderer` reads `System.nanoTime()`), so the WHOLE game runs on
  a 20× slower clock (libfaketime, `CLOCK=0.05`) and the screen is grabbed 15 times a real second = 300 grabs per game
  second; five grabs make one film frame (60 fps with natural motion blur). The game draws about 12 frames a real
  second at 1080×1920 and render distance 14. A take's frame for its game time t: 3.6 + 60 t (the grab starts 1.2 real
  seconds early).
* A sky is never set in a file while the game runs (`hammerclient.json` is read at the start only): every sky of the
  film was picked in the real panel by `skies14.pick()`, exactly as a player does it.
* Places (found with scout14.py / vantage14.py on the height map): **ST2** (600.5, 250, −420.5), the stone spires – the
  hook group and Piekielny ogień; **SAD** (980.5, 134, −279.5), a snowy saddle – most skies; **E1** (720.5, 177, −259.5)
  looking east – Świt; **W2** (900.5, 151, −499.5) looking west – Zachód słońca; the summit (607.5, 255, −391.5) – the
  player in creative, third person (`camera_distance` 14), the camera behind them: the cover, the slow bar, the end card.
  Spectator flights at half the usual speed (`wheel(-5)`), a slow turn and tilt in every take; night skies at time
  12700, day skies at 6000. The body of every sky is in the picture: the camera looks where `Skies` draws it (black
  hole yaw 20° / 32° up, galaxy core −40° / 26°, eclipse −30° / 42°, retro sun 0° / 7°, …).
* The hook group (`hook-off`, `hook-sky_blackhole`, `-hellfire`, `-nebula`, `-toxic`, `-neon`): ONE camera move
  (yaw 26° − 3.2°/s, pitch −7° − 1.3°/s from film frame 12, no flight), recorded once per sky from its own second of
  the move (`HOOK_T0` in film14.js: 0, 0.55, 1.55, 2.05, 2.5, 3.0 s) – so the land runs on through the switches and only
  the sky changes. `hook-off` is the game's own sky: the module „Niebo” is off in session A's settings.
* `sky-<id>` – one take per sky (0.8–1.6 game seconds, flying forward); `hero` – 3.7 s behind the player (yaw −3.6°/s);
  `panel3` – the page „Niebo” with three clicks one beat apart (Zachód słońca, Kosmos, Zorza polarna – the sky behind
  the panel changes in the take's frames 35, 64 and 93; the fourth column would sit under the app's buttons on a
  phone); `fx-rainbow` (time 9000: rain, then clear – the arc fades in over eight seconds, opposite the afternoon sun),
  `fx-meteors2` (5 s at time 18000 with „Deszcz meteorów”; the film uses frames 174–202: one streak leaves to the
  right, the next one crosses the middle) and `fx-aurora2` („Zorza polarna nocą”: „Zawsze”) – all three with „Niebo”
  switched OFF: the effects are filmed over the game's own sky. The two night takes were shot with the game's own
  clouds off (`clouds=false`): behind the dark cloud layer the meteors and the aurora were murky.
* The film crops the panel to the page „Niebo” (`PANEL_CROP`) – the sidebar with the client's version is not in the
  picture – and `blur14.py` blurs the note's sentence about a shader mod. No HUD, chat or nick anywhere (F1, a
  third-person view of one's own player has no name tag).
* Two things that cost a session: (1) the first panel check looked only for orange pixels where the „Edytuj HUD”
  button is – the sunset sky is orange there too, so one Esc too many opened the game's pause menu and the next takes
  recorded it; the check now also wants the panel's dark body and knows the pause menu. (2) The game's loading overlay
  fades on the slowed clock (20–30 real seconds after joining): the first take of a session waits for it (`sleep(30)`).

## What is real and what is drawn in #14
Real: every sky, the land under it, the camera moves, the player on the peak, the black hole, the rainbow after the
rain, the meteors and the aurora over the game's own sky, the panel's page „Niebo” with its tiles, its highlight and
the three clicks. Drawn: the type, the tags, the chips, the orbit lines, glints and dust, rings of light on the
switches, the soft colour grade of the land, the pointer over the window, the key cap, the end card and its hammer.
Checked in the code: 24 skies and the first six free (`Skies.IDS`, `Skies.FREE = 6`, `SkyModule`: `sky.premiumFrom =
Skies.FREE`); the names are the game's own (`pl_pl.json` `hammerclient.option.sky_*`) and the numbers NN/24 are the
order of `Skies.IDS` = the order of the tiles; „Widzisz je tylko Ty” is the module's description; „Efekty na niebie”
(`World.SkyEffects`): „Tęcza po deszczu” is a free switch, the meteor shower (`meteors.premiumFrom = METEORS_SHOWER`)
and the aurora (`aurora.premiumFrom = AURORA_COLD`) are Hammer+ („Deszcz meteorów i zorza z Hammer+”); the effects are
drawn over the game's own sky and the day skies (`Skies.effects` only when `!sky || Skies.cloudy(sky)`), so the film
shows them over the game's own sky and says „nad zwykłym niebem gry”, never „over every sky”; the sky is set in the
game (panel under Right Shift → tab „Świat” → Niebo), never in the launcher – the film says „WYBIERASZ W GRZE”. One
click on a tile switches the sky (seen live), so „klikasz i masz inne”; the film does not say „jednym kliknięciem z
gry”, because the way there is Right Shift, the tab and the gear.

## Render and mix #14
```
python3 audio14.py && python3 audio-check.py work/audio/track14.wav 1.933333
node render.js --film=14                        # all 1392 frames (≈4 min, 3 workers); --frames=… / --every=15 → work/stills14
./review.sh work/frames14 1392 work/review14    # look at work/review14/sheet-*.jpg
CRF=19 ./build.sh hammer-launcher-tiktok-14 work/frames14 work/audio/track14.wav "Zmień niebo"   # 33.7 MB (CRF 18: 42 MB)
node render.js --film=14 --cover && python3 cover-check.py hammer-launcher-tiktok-14 work/cover14.png
python3 phone-sheet.py out/telefon14.jpg work/frames14/f00000.jpg …
python3 blur14.py panel3                        # once, after a new panel take
```
The track: −14.0 LUFS integrated, LRA 2.0 LU, true peak −2.4 dBFS (the file with AAC: −14.1 LUFS, −2.7 dBFS).
Run render.js without a `DISPLAY` of a closed X server (Chromium then fails to make a WebGL context).
The grid constants of `render/film14.js` and `audio14.py` must match: BEAT = 29 frames, BAR = 116, TOTAL = 1392; the
cover lets go at 12, the black hole 58 (silence 50–57), the switch run 116 / 145 / 174 / 203, the free six 232 / 290 /
319 / 348 / 406 / 435, the Hammer+ eight 464 … 667 (a beat each), the slow bar 696 (silence 688–695), the effects 812 /
870 / 899, the panel 928 with its clicks 957 / 986 / 1015 (`PANEL_OFF`: the take's first click = film frame 957), the
eighths 1044 + 14.5 k, the end card 1160 with its lines 1189 / 1218 / 1247, the loop 1362.
On a tall phone the app's buttons start at y ≈ 780 on the right: the words of the slow bar end above them („DZIURA” at
y 786) and the yawning face of the hook sits left of them (x 644). Only the cover's „NIEBO” reaches under the first
button – the cover is built for the 3:4 tile of the profile grid and stays 0.2 s in the film.
The flashes on the hits (58, 696 and the end card at 1160) are warm gold (`#ffd9a0`) – no pure white frame on a phone.
The cover is frame 0 of the film (`coverMs: 0`); `renderCover()` renders that frame.

# TikTok #15 – „GITARA W MINECRAFCIE?!” (Hammer Client's emotes with props and effects, the emote wheel)
Brief: `briefs/tiktok-15.md` (+ `briefs/tiktok-14-15-common.md`). 16 bars of 84 frames (BEAT = 21 frames, 171.43 BPM,
pop-punk made in code) = 1344 frames = 22.4 s. Frame 0 is the cover: the character mid-strum with the guitar, notes in
the air, the comic headline „GITARA / W MINECRAFCIE?!” with „EMOTKI · HAMMER CLIENT” in a yellow burst. On the hit
(frame 21) the headline flies off: „TAK. / Z PRAWDZIWĄ GITARĄ.” Bars 1–4, one emote a bar with its exact name big and
its effect small: GITARA („lecą z niej nuty”), BOKS („w rękawicach”, a punch on every beat, „ŁUP!”), RADOŚĆ („iskry i
konfetti”), TANIEC („nuty i światła”, at night, drawn spotlights). Bars 5–6, half a bar each: PŁACZ, ROBOT, KURCZAK,
HMM…. Bar 7: a run on the 8ths – Dab, Floss, Zombie, Salut, T-pose, Pajacyki, Kopniak, Beka. Bars 8–9: „KOŁO EMOTEK” –
the real wheel in a comic panel: H on frame 672, the next page (E) on 714, the pointer goes to „Gitara” on 756, the
click on 798 → „I GRASZ!”. Bar 10: the three free ones in speech bubbles on beats 1–3 („TAK!”, „NIE!”, „NIE WIEM…”,
each with „ZA DARMO”), beat 4 and bar 11: „3 EMOTKI ZA DARMO” over the three panels (their names on the panels' top
edges), on beat 3 „RESZTA 👑 HAMMER+” and four Hammer+ emotes playing in small panels. Bar 12: the build – „INNI GRACZE / HAMMER CLIENT / TEŻ JE WIDZĄ”. Bars
13–15: the end card („ZAGRAJ TO! · EMOTKI W HAMMER CLIENT · HAMMER LAUNCHER · hammerclient.com · POBIERZ ZA DARMO”, the
guitar take in a panel); the last half second (from frame 1314) winds back into frame 0.
Every Hammer+ emote on screen carries the „👑 HAMMER+” chip; the three free ones never do. No prices, counts of players,
FPS numbers or versions in the picture. All text stays in y 230–1230 (below y 780 inside x 130–810); under that only
pictures.

```
render/film15.js, film15.html   THE FILM. New, all drawn on the 2D canvas: comic lettering (`comic`: Montserrat 900
                                leaning forward, every letter a little off the line, ink outline, hard block shadow,
                                the font's own kerning), bursts (`burst`), halftone dots (`halftone`), narration boxes
                                (`box`), speech bubbles (`bubble`), comic panels with a gutter and a hard shadow
                                (`panel`), focus lines on the hits (`actionLines`), the sun-ray poster background
                                (`sunburst`), stage spotlights (`spotlights`, screen blend), the gold Hammer+ chip,
                                a key cap, the mouse pointer. Finishing: the engine's shader (whip cuts, zoom punches,
                                a warm yellow flash – never white)
render/timeline15.json          per clip: the first frame used (`from`), the row the 1080×1920 picture is cut from
                                (`y0`), the crops of the small panels (`tri`, `thumb`, `panel`), the pointer's path
audio15.py                      the soundtrack (pop-punk / garage rock in E, E5 | B5 | C#5 | A5: two Karplus–Strong
                                rhythm guitars hard left / right through a waveshaper and a cabinet-like filter, a
                                lead guitar in octaves, a picked bass, a live-sounding kit, claps in the breakdown;
                                glove thuds, a party popper, a robot blip, a chicken-like squeak from a filtered saw,
                                key and wheel clicks) → work/audio/track15.wav
mc15.py                         the game driver (XTest keys / mouse, chat commands, the 12 fps grab; `wheel_open`,
                                `camera` = Hammer Client's Freelook from the front of the player)
takes15.py                      the emote takes (table `TAKES`: emote, seconds, camera distance, yaw, pitch, drift,
                                time of day); wheel15.py – the take of the emote wheel
session15.sh, chain15e.sh       one game session under the shared lock (flock -o) / the sessions in a row
post15.sh, convert15.py         raw grab → takes/clips/<take>/0001.jpg … (N grabs averaged per frame, N may be a
                                fraction), then the raw grab is deleted
xvfb15.sh                       the virtual screen :96 (1080×2400 for the emotes, 1920×1080 for the wheel) – started
                                outside the lock
cfg15.py, world15.py            options.txt + hammerclient.json (no HUD, Freelook as a toggle, emotes on, FOV 50,
                                sensitivity 0) and the save Film15: a copy of Film11 with the data pack film15
datapack15/stage.mcfunction     the little wooden stage (planks, a truss with banners and lanterns, „speakers”)
run15.js, run-plus15.js         live/run.js and live/run-plus.js with this folder's paths (Hammer+ reported active,
                                no cosmetics; `--clock=0.04` = the slowed clock)
scout15.py                      the first look at normal speed (places, distances, the wheel)
```

## How the footage of #15 was recorded
* Minecraft 1.21.8 + Hammer Client (the instance of `live/`), started through the launcher's own services with Hammer+
  reported active (the 21 Hammer+ emotes play), singleplayer world Film15. In a world of one's own nothing is sent
  (`Game.alone`), so the emotes play without any website stand-in – no mock and no server were needed.
* **Which clock:** the emote pose and the prop follow the real clock (`Emotes.poseOf`, `CosmeticsLayer`), the effects
  are spawned once per game tick from the emote's time (`FabricPlatform.trails` → `EmoteEffects.tick`). `/tick rate`
  would slow the particles but not the pose, so the **whole game clock is slowed** (libfaketime ×0.04, as in #5 / #10):
  pose, prop and particles stay in step. The screen is grabbed at 12 fps = 300 grabs per game second.
* **Retiming to the beat:** `convert15.py` averages N grabs per film frame, N may be a fraction. N = 5 is real speed.
  „Gitara” strums 3.4 times a second → N = 4.2017 (0.84× speed): one strum = 21 frames = one beat. „Boks” lands 2.6
  punches a second → N = 5.494 (1.1×): one punch per beat, the clip starts on a punch (`skip=73.2`). All others N = 5.
* The window is 1080×2400 (taller than the film): the player's eyes are always in its middle, and the film cuts its
  1080×1920 picture from the row `y0` (timeline15.json) – head under the words, hands and prop above y ≈ 1400.
* A take (`takes15.py`): F1, creative mode, the stage built by the data pack (then `clear @s` and
  `kill @e[type=item]` – the banners of the stage before drop as items when it is rebuilt), the time of day, the camera
  distance (`attribute … camera_distance`), Freelook to the front (yaw + = toward the player's left hand, pitch − = from
  below), the emote picked on the real wheel (H, E for the page, the slice's number key), then the grab runs while the
  camera drifts. „Gitara” turns the body to the player's left: the guitar's face shows from yaw ≈ +26 … +56 (from −24 it
  is edge-on, hidden by the arm). Takes at night („Taniec”, „Zombie”) are filmed last: the dance's coloured dust hangs
  in the air for a moment, so „Zombie” (no effect of its own) starts at clip frame 50, when the air is clear.
* The wheel (`wheel15.py`, 1920×1080 so Hammer Client's interface is at scale 2, the slowed clock): H at 0.3 s, E at
  1.0 s, the pointer glides to slice 6 of page 2 („Gitara”) at 1.7 s, the click at 2.4 s – 42 film frames apart. The
  grab has no pointer; the film draws one along the take's own mouse path.

## What is real and what is drawn in #15
* Real: every game picture – the character, the emote moves, the guitar and the gloves, the notes, sparks, confetti,
  tears, letters, the emote wheel with its pages and figures, the stage (built in the game with commands).
* Drawn in film15.js: all lettering, bursts, bubbles, boxes, dots, panels and their frames, the key cap, the mouse
  pointer, the spotlight beams over the night shots, the sun-ray backgrounds, the end card; the colour look of the game
  picture (a little brighter, more contrast and saturation, a warm wash) and the finishing shader.
* The sound words („ŁUP!”, „HURRA!”, „BUUU…”, „BIP-BOP”, „KO-KO!”) are comic lettering, not the game's.

## The grid (frames) – the same numbers in `render/film15.js` and `audio15.py`
```
BEAT 21 · BAR 84 · TOTAL 1344 · HOOK_HIT 21
S: hook 0 · guitar 84 · boxing 168 · cheer 252 · dance 336 · cry 420 · robot 462 · chicken 504 · think 546 ·
   run 588 (a cut every 10.5 frames) · wheel 672 · free 840 (861, 882; the three panels 903) · plus 924 (966) ·
   build 1008 (1029, 1050) · end 1092 · loop 1314
WHEEL: key 672 · page 714 · hover 756 · pick 798          END_LINES: 1113, 1134, 1155, 1176
```

## Render and mix #15
```
python3 audio15.py                                   # → work/audio/track15.wav
python3 audio-check.py work/audio/track15.wav 1.4    # LUFS, peak, per-bar levels
node render.js --film=15                             # DISPLAY unset; → work/frames15 (1344 JPEGs)
node render.js --film=15 --cover                     # → work/cover15.png (= frame 0)
CRF=20.7 ./build.sh hammer-launcher-tiktok-15 work/frames15 work/audio/track15.wav "Hammer Client – emotki"   # CRF 18 = 54 MB
./review.sh work/frames15 1344 work/review15
python3 cover-check.py hammer-launcher-tiktok-15 work/cover15.png
python3 phone-sheet.py telefon15.jpg work/frames15/f00000.jpg …
```

## The finished film (13 December)
```
out/hammer-launcher-tiktok-15.mp4   1080×1920, 60 fps, 1344 frames = 22.4 s, H.264 High + AAC 256 kb/s, +faststart, 36.4 MB
out/cover15.jpg                     frame 0 (quality 92) – send the draft with coverMs: 0
out/okladka-kontrola15.jpg          the cover in the profile grid (3:4) and under the phone's interface
out/telefon15.jpg                   8 key frames under the phone's interface (frames 0, 60, 215, 300, 780, 975, 1065, 1250)
out/review15-1.jpg … -4.jpg         contact sheets, a frame every 0.25 s
out/caption15.txt                   the caption
```
* Sound in the mp4 (after AAC): −14.1 LUFS integrated, LRA 3.3 LU, true peak −4.1 dBTP, no clipped samples.
* Clips used (takes/clips, 1080×2400, the wheel 1080×1080): guitar-a (hook, loop, end card; yaw 26 → 44), guitar-b (bar
  1 and after the wheel's click; a shorter take of 114 frames – enough for both), boxing, cheer, dance (also the build),
  cry, robot, chicken, think, dab, floss, zombie, salute, tpose, jacks, kick, laugh, nod, headshake, shrug, wheel.
* What the footage did not give: the feathers of „Kurczak” (`white_ash`) are too small to see at this distance – the
  film says „macha skrzydełkami” and shows the move only. The letters of „Hmm…” and the tears of „Płacz” are real but
  small; the notes over „Taniec” pass partly behind the title (the coloured dust is what reads).
* Nothing was uploaded or published; the repository was not touched.

# TikTok #16 – „WEJŚCIE Z EFEKTEM” (Hammer Client: the twelve entrances, the camera, the titles)
Brief: `briefs/tiktok-16-17.md`. 15 bars of 100 frames (BEAT = 25 frames, 144 BPM, half-time dubstep made in code) = 1500
frames = 25.0 s. Frame 0 is the cover (the lightning over the player on the hub, „WEJŚCIE / Z EFEKTEM”). Bar 0: „TAK WCHODZI
KAŻDY” – the empty hub, the player pops up; eight frames of silence. Bar 1: „A TY TAK!”, the lightning in the same place.
Bars 2–6: ten entrances, half a bar each, with number, name and „👑 HAMMER+” / „W SKLEPIE”. Bar 7: „CYFROWY BŁĄD”, then the
camera takes off; the strike of its way back is the second drop (frame 900). Bar 10: eight titles on the 8ths. Bar 11: three
players enter at once. Bar 12: the launcher's real page with two real clicks. Bars 13–14: the end card, back into frame 0.

# TikTok #17 – „KAŻDY KILL = EFEKT” (Hammer Client: the free „Efekty” modules and „Klimaty”)
16 bars of 88 frames (BEAT = 22 frames, 163.6 BPM, chiptune made in code) = 1408 frames = 23.5 s. Bar 0: the game's own kill in
grey; bars 1–4: the eight kill effects, two beats each; bar 5: the combo; bar 6: the hit effects; bar 7: the sword trails;
bar 8: Energia, Krąg skoku, Siatka; bars 9–11: one place, ten moods, a beat each; bar 12: free and only a look, over the
client's real panel; bars 13–15: the end card. Everything was filmed without Hammer+.

```
render/film16.js, film17.js     THE FILMS (one page each: film16.html, film17.html); render/pixelfont.js – #17's own letters
render/timeline16.json, 17      per take: the clip frame a shot starts from, the frame an effect goes off („boom”), crops
audio16.py, audio17.py          the soundtracks → work/audio/track16.wav, track17.wav
gen_pack16.py → datapack16/     the two places, built with commands: film:hub (a spawn above the clouds: gold rings, pillars
                                with fire, a gate the setting sun stands in) and film:arena0 … 8 (a dark arcade floor and a
                                pixel wall with the picture of each kill effect)
takes16.py, takes17.py          the takes (tables at the top); scout17.py – the first look, the panel's pictures
mc16.py                         the game driver (display :97, 1080×2040; the film uses 1080×1920 of it – no hotbar)
remote16/ + build_remote.sh     FilmRemote: a small client mod for filming only – a line in config/film.txt does what a click in
                                the panel does (switch a module, pick an option or a mood, „Wypróbuj”), so no panel is on
                                screen during a take. Never shipped, never in a build of the client
prep16.sh                       once before the first session: the game, the packet list for the stand-in players, a throw-away
                                certificate for the stand-in website (this machine only – never committed)
look.py, st.py, bots.py, mock16/ the player's look; the stand-in website and the stand-in players of the live tests
session16.sh, server16.sh, xvfb16.sh, convq16.sh   one session (server, stand-in website, game, takes) and the queue that turns
                                a finished take into 60 fps frames and deletes the raw grab
rec-launcher16.js               the launcher's page „Styl” in virtual time, two real clicks
```

## How #16 and #17 were recorded
* Minecraft 1.21.11 + Hammer Client 3.0.3 through the launcher's own services, software OpenGL. The game **and the world
  server** run on a 20× slower clock (libfaketime): with a server on the real clock a dying mob would be gone after one
  frame. 15 grabs a real second = 300 a game second, five averaged into one film frame.
* The player's file of the launcher is read again on command (`look` in FilmRemote), so an outfit changes in a second.
* `CLOCK=0.05 ./session16.sh takes16.py all` (≈ 20 minutes), `PLUS=0 CLOCK=0.05 ./session16.sh takes17.py kills hits trails more
  moods`; `./convq16.sh` runs beside it (`touch work/convq.stop` ends it).
* A kill is filmed from creative flight (on the ground the game's own sweep covers the effect), with a pause after it so the
  white puff of the last mob is gone; everything else is filmed standing (`land()` in takes17.py). The game's corner notice about
  unsigned chat and the hotbar stay outside the cut (`y0`, zoom ≥ 1.06); the panel is cut so its version line is not in it.
* The lightning and the shock wave are over in a third of a second: their clips play at half speed after the flash (`speed` in
  timeline17.json).
* In the camera's flight two or three frames at each end show the inside of the player's own wings: the film shows the view from
  the eyes there.
* Real: every game picture, the launcher's page, the client's panel. Drawn: the letters, plates, arcs, sparks, mosaic,
  pointer, the end cards, the join line in #16's hook („NowyGracz dołączył do gry” is our type, not the game's chat).

## Render and mix #16 / #17
```
python3 audio16.py && python3 audio-check.py work/audio/track16.wav 1.6666667      # #17: audio17.py, 1.4666667
env -u DISPLAY node render.js --film=16                                            # → work/frames16; --cover → work/cover16.png
CRF=20 ./build.sh hammer-launcher-tiktok-16 work/frames16 work/audio/track16.wav "Wejście z efektem"
./review.sh work/frames16 1500 work/review16 && python3 cover-check.py hammer-launcher-tiktok-16 work/cover16.png
```

# TikTok #21 – „JAK TY TO MASZ?!” (a montage of the owner's own recordings)
Brief: `briefs/tiktok-21.md`. 13 bars of 96 frames (BEAT = 24 frames, 150 BPM, club music made in code) = 1248 frames = 20.8 s.
```
cut21.sh <folder>        a.mp4, b.mp4, c.mp4 (his recordings) → takes/clips/*21 – upright crops without the HUD's corners, 30 → 60 fps by motion
                         interpolation; the two panel takes stay whole (the version line is painted over)
takes/still21/           space.png, desert.png – his two pictures of the photo mode (1920×1080 with the cinema bars)
render/film21.js         the film: `velo()` = a velocity edit (every beat starts fast and brakes), `still()` = a wide photo on an upright picture (its
                         sky and ground go on, blurred), `coverArt()` = the cover
audio21.py               → work/audio/track21.wav; audio-check.py … 1.6
env -u DISPLAY node render.js --film=21 && CRF=19 ./build.sh hammer-launcher-tiktok-21 work/frames21 work/audio/track21.wav "Jak ty to masz?!"
```
Never committed: the recordings, the pictures, the frames, the film.

# TikTok #18 – #20 – the talking films (Hammer Bot, a block world of our own)
Brief: `briefs/tiktok-18-20.md`.
```
render/voxel.js          the world: textures drawn in code, `plain()` (grass, village, clouds), `mood()` day / sunset / red / night, `Player` with
                         joints and a face (`look(eyes, talk)`), `thing()` pixel props, `board()` signs, `burst()` flying cubes
render/talk.js           captions word by word, the comment card with its stamp, plates, cuts;  render/cast.js  the cast, the camera, the end card
gen_timelines.py         the scripts of #19 / #20 → render/timeline19.json, timeline20.json (#18's is written by hand)
audiotalk.py             the voices;  audio18.py → track18.wav;  audio19.py 19|20 → track19.wav, track20.wav
rec-launcher20.js        the launcher's „Mój serwer” → takes/launcher20/*.png + places.json
env -u DISPLAY node render.js --film=18 --workers=3 && CRF=19 ./build.sh hammer-launcher-tiktok-18 work/frames18 work/audio/track18.wav "Odpowiadam hejterom"
```
An instanced mesh of three.js is measured once: a burst that starts with nothing in it was never drawn (`frustumCulled = false`).

# TikTok #22 „LINK W BIO” (a story in 3D, with a voice) and #23 „SEZON 1 – KUŹNIA FENIKSA”
Brief: `briefs/tiktok-22-23.md`. #22: 150 BPM, 2424 frames = 40.4 s; #23: 128.6 BPM (BEAT = 28), 1456 frames = 24.3 s.
```
story/room.py            the room and the boy in Blender (pip „bpy” 5.x in its own venv, Cycles): `Room`, `Boy` (joints, a face, `reach()` = a hand that
                         goes to a place), `Cam`;  story/shots.py = the ten shots, 30 pictures a second:
                         python shots.py <shot> --draft | --scale=.62 --spp=20 --out=../takes/clips/3d-<shot>
story/voice.py lines.py  the boy's lines: Supertonic 3 (Polish, its own ready voice no. 5 – nobody is imitated) through sherpa-onnx in a venv of its own;
                         every line is read several times, Whisper writes down what it hears, the liveliest take that was heard right wins
story/speak.py           → work/story/voice/<id>.wav (6 % higher) + mouth.json (how far the mouth is open on every picture – shots.py talk())
story/ui.js site.js screens.py   the boring clips, this repository's own website as pictures, what the monitor shows
rec-launcher22.js        the launcher's real pages in an upright window (1040×1849) → takes/clips/l-<take>/ ; --wide = Graj for the monitor; --fast = to look
                         `--side spread` = the Szafa in a lying window (1600×900 at 2×), where the whole width of the wings is seen; film22 `spread()` cuts it out
                         The room's pictures have their own light: `GLOW` in film22 keeps the engine's bloom low there, else faces burn out
cfg22.py takes22.py      the game: CFGPY=cfg22.py CLOCK=0.05 ./session16.sh takes22.py <take> … (./convq16.sh beside it); SCOUT=1 CLOCK=1 … = one picture
                         of every place, to look first. New orders of the remote: forge, mods, menu, esc, servers, hudedit, ping, emote, spray
render/film22.js film23.js, audio22.py audio23.py
env -u DISPLAY node render.js --film=22 && CRF=20 ./build.sh hammer-launcher-tiktok-22 work/frames22 work/audio/track22.wav "Link w bio"
```
Learned: an upright window (1080×2040) shows the player and the sky best – the camera behind him at pitch −4, the sky's own object at its yaw (`SKY`);
a chunk that is not there yet hides the player too, so wait 45 s after a far teleport on the slowed clock; creative clicks break blocks (`block_drops
false`, `kill @e[type=item]`); the game's notice about chat stands in the corner for five game seconds (`quiet`).
Never committed: models, voices, frames, takes, films.

# TikToks #24 – #29 (1 January: three from the game, three stories in 3D)
Brief and the captions: `briefs/tiktok-24-29.md`. All 150 BPM (BEAT = 24). Frames: #24 – #26 1440, #27 1440, #28 1080, #29 1344.
```
render/kit24.js          what the six share: footage (game / shot / pic), letters (title, forged), captions of a voice, the key, the end card, the loop
render/film24.js … 29    the timelines; #27 – #29 read render/timeline<n>.json (the cuts and the start of every line – audio24.py reads the same file)
audio24.py <n>           the six soundtracks: a small `Song` (buses, duck, drums / bass / chords / tune, voice()) and t24() … t29()
takes24.py               the game: CFGPY=cfg22.py CLOCK=0.05 ./session16.sh takes24.py emotes crews duel death | boats horses wingsuits rods run
                         (SCOUT=1 CLOCK=1 … = one picture of each; `field` builds the riding track once; new orders of the remote: crew, replay)
rec-montage25.js         the launcher's „Montaż” on the clip of the duel, one picture per state
story/shots24.py         the 3D shots w_… (#27), p_… (#28), k_… (#29); story/wear.py hangs the mod's own cosmetics on the boy; story/r24.sh renders
story/lines24.py         the lines (boy: voice 5, mum: voice 3), then speak.py
```
Learned: 10 samples with the denoiser are enough at 670×1190 (11 – 15 s a picture on two threads, two at once); the `BEVEL` node of the block
materials doubles the time – taken out; what is far gets its haze in the material (`haze`), else islands look cut out; glowing textures go pink in AgX –
keep their emission under .1; stop Blender (`pkill -STOP -f shots24.py`) while the game is recorded; in a crew emote the website's answer takes the
others' emotes away – `mock16/quiet` keeps it silent. A bot that died stays dead on the server until its
playerdata is deleted (`foe()`), and its clothes come some seconds after it joins (`rival()`); whoever died at the end of a session gets up in `quiet`.
A replay is taken with `replay from <seconds before the blow>`; a session that is stopped leaves its grabbing ffmpeg behind (`pkill -f x11grab`).
`./make24.sh <n> "<title>"` = pictures, cover and film in one go; `render.js --draft` shows a story with the rough 3D pictures. On a tall phone only
x 100 – 980 is seen and the buttons begin at y 800: the end card's address stands above them. Words below y 1230 lie under TikTok's caption: what is said stands at the top in
close-ups (never over the mouth) and at y 1130 else. Covers of the stories are single pictures in full size without the blur of movement
(`shots24.py <shot> --scale=1 --spp=48 --from=N --to=N --still`, kept in `work/story/covers/<shot>.jpg`, `poster()` in kit24.js). Measure the true
peak after the AAC encoder, not before it (#28 grew by 2 dB).
