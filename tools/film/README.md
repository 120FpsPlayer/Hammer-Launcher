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
